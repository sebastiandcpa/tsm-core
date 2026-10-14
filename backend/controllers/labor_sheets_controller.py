"""Authenticated intake and manual review of photographed labor sheets."""
from functools import wraps
from io import BytesIO

from flask import jsonify, request, send_file
from flask_login import current_user
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError

from db_config import db
from models.labor_sheets import LaborSheet, LaborSheetRevision
from services import labor_sheets as sheets
from services.production_labor_service import ProductionLaborError


def register_sheet_routes(bp, api_error, permission_required):
    def errors(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            try:
                sheets.require_schema()
                return function(*args, **kwargs)
            except ProductionLaborError as exc:
                db.session.rollback()
                status = 404 if exc.code == 'NOT_FOUND' else 409 if exc.code in {'SCHEMA_REQUIRED', 'SHEET_VERSION_CONFLICT'} else 400
                return api_error(exc.code, str(exc), status)
            except (IntegrityError, StaleDataError):
                db.session.rollback()
                return api_error('SHEET_VERSION_CONFLICT', 'La hoja cambió o ya fue recibida. Recarga la bandeja antes de repetir.', 409)
        return wrapped

    @bp.get('/production/labor/sheets')
    @permission_required('production.labor.view')
    @errors
    def list_labor_sheets():
        day = sheets.selected_date(request.args.get('fecha'))
        try:
            offset = int(request.args.get('offset', '0'))
            if offset < 0:
                raise ValueError
        except ValueError:
            raise ProductionLaborError('La posición de la bandeja debe ser un entero positivo.') from None
        query = LaborSheet.query.filter_by(fecha_trabajo=day)
        total = query.count()
        rows = query.order_by(LaborSheet.id.desc()).offset(offset).limit(50).all()
        return jsonify({'data': {'hojas': [sheets.serialize(row) for row in rows], 'total': total,
            'next_offset': offset + len(rows) if offset + len(rows) < total else None}})

    @bp.post('/production/labor/sheets')
    @permission_required('production.labor.manage')
    @errors
    def receive_labor_sheet():
        file = request.files.get('file')
        if file is None:
            raise ProductionLaborError('Selecciona la fotografía de la hoja.')
        sheet, created = sheets.receive(file.filename, file.read(sheets.MAX_BYTES + 1),
            request.form.get('fecha_trabajo'), actor_id=current_user.id)
        db.session.commit()
        return jsonify({'data': sheets.serialize(sheet), 'duplicada': not created}), 201 if created else 200

    @bp.patch('/production/labor/sheets/<int:sheet_id>')
    @permission_required('production.labor.manage')
    @errors
    def review_labor_sheet(sheet_id):
        sheet = sheets.edit(sheet_id, request.get_json(silent=True), actor_id=current_user.id)
        db.session.commit()
        return jsonify({'data': sheets.serialize(sheet)})

    @bp.get('/production/labor/sheets/<int:sheet_id>/original')
    @permission_required('production.labor.view')
    @errors
    def original_labor_sheet(sheet_id):
        sheet = db.session.get(LaborSheet, sheet_id)
        if sheet is None:
            raise ProductionLaborError('La hoja no existe.', code='NOT_FOUND')
        response = send_file(BytesIO(sheet.original), mimetype=sheet.mime_type,
            download_name=sheet.nombre, max_age=0)
        response.headers['Cache-Control'] = 'private, no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response

    @bp.get('/production/labor/sheets/<int:sheet_id>/revisions')
    @permission_required('production.labor.view')
    @errors
    def labor_sheet_revisions(sheet_id):
        if db.session.get(LaborSheet, sheet_id) is None:
            raise ProductionLaborError('La hoja no existe.', code='NOT_FOUND')
        from services.photo_dates import to_utc_iso
        rows = LaborSheetRevision.query.filter_by(hoja_id=sheet_id).order_by(LaborSheetRevision.version).all()
        return jsonify({'data': [{'version': row.version, 'actor_id': row.actor_id,
            'motivo': row.motivo, 'antes': row.antes, 'despues': row.despues,
            'fecha_creacion': to_utc_iso(row.fecha_creacion)} for row in rows]})
