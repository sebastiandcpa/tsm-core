"""Versioned HTTP adapter for OT-owned manual production routes."""

from flask import current_app, jsonify, request
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

from db_config import db
from services.manual_ot_route_service import (
    ManualOTRouteError,
    ManualOTRouteService,
)
from utils.schema_capabilities import get_schema_capabilities


def register_route_routes(bp, api_error, permission_required):
    @bp.put('/production/orders/<int:order_id>/route')
    @permission_required('production.process.edit')
    def save_manual_ot_route(order_id):
        if not get_schema_capabilities().supports_manual_ot_routes:
            return api_error(
                'SCHEMA_REQUIRED',
                'La ruta manual por OT requiere Database 20260907_0028 o posterior.',
                409,
            )
        try:
            route, draft, total = ManualOTRouteService.save_draft(
                order_id, request.get_json(silent=True), current_user
            )
            db.session.commit()
            return jsonify({'data': {
                'route_id': route.id,
                'route_code': route.codigo,
                'version_id': draft.id,
                'version': draft.numero_version,
                'state': draft.estado,
                'total_weight': float(total),
            }})
        except ManualOTRouteError as exc:
            db.session.rollback()
            return api_error(exc.code, exc.message, exc.status)
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'ROUTE_CONFLICT',
                'Otra operación modificó la ruta. Recarga antes de continuar.',
                409,
            )
        except Exception:
            db.session.rollback()
            current_app.logger.exception(
                'manual_ot_route_save_failed', extra={'ot_id': order_id}
            )
            return api_error(
                'ROUTE_SAVE_FAILED', 'No se pudo guardar la ruta de la OT.', 500
            )

    @bp.post('/production/orders/<int:order_id>/route/activate')
    @permission_required('production.process.edit')
    def activate_manual_ot_route(order_id):
        if not get_schema_capabilities().supports_manual_ot_routes:
            return api_error(
                'SCHEMA_REQUIRED',
                'La ruta manual por OT requiere Database 20260907_0028 o posterior.',
                409,
            )
        try:
            route, version = ManualOTRouteService.activate(order_id, current_user)
            db.session.commit()
            return jsonify({'data': {
                'route_id': route.id,
                'route_code': route.codigo,
                'version_id': version.id,
                'version': version.numero_version,
                'state': version.estado,
            }})
        except ManualOTRouteError as exc:
            db.session.rollback()
            return api_error(exc.code, exc.message, exc.status)
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'ROUTE_CONFLICT',
                'Otra operación modificó la ruta. Recarga antes de continuar.',
                409,
            )
        except Exception:
            db.session.rollback()
            current_app.logger.exception(
                'manual_ot_route_activate_failed', extra={'ot_id': order_id}
            )
            return api_error(
                'ROUTE_ACTIVATION_FAILED', 'No se pudo activar la ruta de la OT.', 500
            )
