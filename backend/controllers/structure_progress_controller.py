"""Frontera JSON del avance por lote de estructuras.

Adaptadores finos: permiso, servicio, commit y respuesta con el estado
releído. Las reglas viven en ``services.structure_progress_service``.
"""

from flask import current_app, jsonify, request
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

from db_config import db
from services import structure_progress_service as batches
from services.structure_progress_service import StructureProgressError


def register_structure_progress_routes(bp, api_error, permission_required):
    def failure(exc):
        payload = {'code': exc.code, 'message': str(exc)}
        if exc.details:
            payload['details'] = exc.details
        return jsonify({'error': payload}), exc.status

    def body():
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else {}

    def invalidate_dashboard():
        from controllers.mes_controller import invalidate_dashboard_cache
        invalidate_dashboard_cache()

    @bp.get('/orders/<int:order_id>/structure-progress')
    @permission_required('production.order.view')
    def get_structure_progress(order_id):
        try:
            return jsonify({'data': batches.structure_progress(order_id)})
        except StructureProgressError as exc:
            return failure(exc)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('structure_progress_failed', extra={'ot_id': order_id})
            return api_error('STRUCTURE_PROGRESS_UNAVAILABLE', 'No se pudo cargar el avance por estructuras.', 500)

    @bp.post('/orders/<int:order_id>/structure-progress/batches')
    @permission_required('production.edit')
    def register_structure_batch(order_id):
        """Registra un lote. ``?dry_run=1`` sólo calcula la vista previa."""
        dry_run = request.args.get('dry_run') in {'1', 'true'}
        try:
            result = batches.register_batch(order_id, body(), actor=current_user, dry_run=dry_run)
            if dry_run:
                db.session.rollback()
                return jsonify({'data': result})
            db.session.commit()
        except StructureProgressError as exc:
            db.session.rollback()
            return failure(exc)
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'BATCH_CONFLICT',
                'Otro registro concurrente tocó las mismas filas. Recarga y revisa antes de repetir.',
                409,
            )
        except Exception:
            db.session.rollback()
            current_app.logger.exception('structure_batch_failed', extra={'ot_id': order_id})
            return api_error('BATCH_FAILED', 'No se pudo registrar el avance por lote.', 500)
        invalidate_dashboard()
        return jsonify({'data': batches.structure_progress(order_id), 'lote': result})

    @bp.post('/orders/<int:order_id>/structure-progress/batches/<int:batch_id>/annul')
    @permission_required('production.edit')
    def annul_structure_batch(order_id, batch_id):
        try:
            result = batches.annul_batch(order_id, batch_id, body(), actor=current_user)
            db.session.commit()
        except StructureProgressError as exc:
            db.session.rollback()
            return failure(exc)
        except IntegrityError:
            db.session.rollback()
            return api_error('BATCH_CONFLICT', 'El lote cambió mientras se anulaba. Recarga y revisa.', 409)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('structure_batch_annul_failed', extra={'ot_id': order_id})
            return api_error('BATCH_ANNUL_FAILED', 'No se pudo anular el lote.', 500)
        invalidate_dashboard()
        return jsonify({'data': batches.structure_progress(order_id), 'anulacion': result})
