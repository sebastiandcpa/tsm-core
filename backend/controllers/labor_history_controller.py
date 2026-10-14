"""Permission guarded Excel intake and historical review."""
from functools import wraps
from io import BytesIO
from flask import jsonify, request, send_file
from flask_login import current_user
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError
from db_config import db
from models.labor_history import LaborHistoryFile, LaborHistoryBatch
from services import labor_history as history
from services.labor_history_excel import MAX_BYTES, READ_ERRORS
from services.production_labor_service import ProductionLaborError


def register_history_routes(bp, api_error, permission_required):
    def guarded(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            try:
                history.require_schema()
                return function(*args, **kwargs)
            except ProductionLaborError as error:
                db.session.rollback()
                return api_error(error.code, str(error), 404 if error.code == 'NOT_FOUND' else 409 if error.code in {'SCHEMA_REQUIRED', 'HISTORY_CONFLICT'} else 400)
            except (IntegrityError, StaleDataError):
                db.session.rollback()
                return api_error('HISTORY_CONFLICT', 'La carga cambió o ya existe. Recarga su revisión antes de repetir.', 409)
            except READ_ERRORS:
                db.session.rollback()
                return api_error('INVALID_EXCEL', 'No se pudo leer el Excel. Guarda una copia .xlsx o .xlsm sin contraseña e inténtalo nuevamente.', 400)
        return permission_required('production.labor.view')(permission_required('production.labor_cost.view')(wrapped))

    @bp.get('/production/labor/history/files')
    @guarded
    def history_files():
        rows = LaborHistoryFile.query.order_by(LaborHistoryFile.id.desc()).limit(50).all()
        return jsonify({'data': [history.file_payload(r, details=False) for r in rows]})

    @bp.post('/production/labor/history/files')
    @permission_required('production.labor.manage')
    @guarded
    def history_upload():
        file = request.files.get('file')
        if file is None:
            raise ProductionLaborError('Selecciona tu archivo Excel.')
        row, created = history.receive(file.filename, file.read(MAX_BYTES + 1), current_user.id)
        db.session.commit()
        return jsonify({'data': history.file_payload(row), 'duplicado': not created}), 201 if created else 200

    @bp.get('/production/labor/history/files/<int:file_id>')
    @guarded
    def history_file(file_id):
        return jsonify({'data': history.file_payload(history.find(LaborHistoryFile, file_id))})

    @bp.get('/production/labor/history/files/<int:file_id>/original')
    @guarded
    def history_original(file_id):
        file = history.find(LaborHistoryFile, file_id)
        response = send_file(BytesIO(file.original), download_name=file.nombre, as_attachment=True, max_age=0,
            mimetype='application/vnd.ms-excel.sheet.macroEnabled.12' if file.nombre.lower().endswith('.xlsm') else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        response.headers['Cache-Control'] = 'private, no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response

    @bp.post('/production/labor/history/files/<int:file_id>/preview')
    @permission_required('production.labor.manage')
    @guarded
    def history_preview(file_id):
        batch = history.preview(file_id, request.get_json(silent=True), current_user.id)
        db.session.commit()
        return jsonify({'data': history.batch_payload(batch)})

    @bp.get('/production/labor/history/batches/<int:batch_id>')
    @guarded
    def history_batch(batch_id):
        try:
            offset = int(request.args.get('offset', 0))
            if offset < 0:
                raise ValueError
        except ValueError:
            raise ProductionLaborError('La posición de la revisión no es válida.') from None
        return jsonify({'data': history.batch_payload(history.find(LaborHistoryBatch, batch_id), offset=offset, pending=request.args.get('pending') == '1')})

    @bp.post('/production/labor/history/batches/<int:batch_id>/confirm')
    @permission_required('production.labor.manage')
    @guarded
    def history_confirm(batch_id):
        batch = history.confirm(batch_id, request.get_json(silent=True), current_user.id)
        db.session.commit()
        return jsonify({'data': history.batch_payload(batch)})
