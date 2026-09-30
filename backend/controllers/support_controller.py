"""Buzón de soporte y recorrido de bienvenida.

Diseño: ``docs/SOPORTE_Y_RECORRIDO_AUDITORIA.md``. Reportar está abierto a
cualquier sesión; la bandeja y las respuestas exigen ``support.manage``.
Ninguna ruta crea ni repara esquema: sin la revisión 20260926_0071 responde
409 ``SUPPORT_SCHEMA_REQUIRED``.
"""

from functools import wraps

from flask import current_app, jsonify, request
from flask_login import current_user

from db_config import db
from extensions import limiter
from services import onboarding_service
from services import support_service as support
from services.support_service import SupportError


#: Suficiente para reportar lo que haga falta en un día malo; corta un bucle.
REPORT_RATE_LIMIT = '20 per hour'


def _report_rate_key():
    return f'support-report:{getattr(current_user, "id", "anon")}'


def register_support_routes(bp, api_error, permission_required):
    def failure(error):
        return api_error(error.code, error.message, error.status)

    def authenticated(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not current_user.is_authenticated:
                return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
            try:
                support.require_schema()
                return view(*args, **kwargs)
            except SupportError as error:
                db.session.rollback()
                return failure(error)
        return wrapped

    def manager(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not current_user.is_authenticated:
                return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
            if not current_user.has_permission('support.manage'):
                return api_error(
                    'PERMISSION_DENIED',
                    'No tienes permiso para consultar este recurso.',
                    403,
                )
            return authenticated(view)(*args, **kwargs)
        return wrapped

    def optional_int(name, *, high=None, default=None):
        raw = request.args.get(name)
        if raw in (None, ''):
            return default
        try:
            value = int(raw)
        except (TypeError, ValueError):
            raise SupportError('INVALID_REQUEST', f'{name} no es válido.', 400) from None
        if value < 1 or (high is not None and value > high):
            raise SupportError('INVALID_REQUEST', f'{name} está fuera de rango.', 400)
        return value

    # ------------------------------------------------------------- reportar

    @bp.post('/support/reports')
    @limiter.limit(REPORT_RATE_LIMIT, key_func=_report_rate_key)
    @authenticated
    def support_report_create():
        try:
            report, created = support.create_report(
                current_user, request.get_json(silent=True),
            )
            db.session.commit()
        except SupportError:
            raise
        except Exception:
            db.session.rollback()
            current_app.logger.exception('support_report_create_failed')
            return api_error(
                'SUPPORT_REPORT_FAILED',
                'No pudimos registrar tu reporte. Inténtalo nuevamente.',
                500,
            )
        return jsonify({'data': support.serialize(report)}), (201 if created else 200)

    @bp.get('/support/reports/mine')
    @authenticated
    def support_reports_mine():
        response = jsonify({'data': support.list_mine(current_user)})
        response.headers['Cache-Control'] = 'no-store'
        return response

    # -------------------------------------------------------------- atender

    @bp.get('/support/reports')
    @manager
    def support_reports_collection():
        limit = optional_int('limit', high=100, default=support.PAGE_SIZE)
        items, next_before, counts = support.list_all(
            state=request.args.get('state') or None,
            report_type=request.args.get('type') or None,
            before_id=optional_int('before_id'),
            limit=limit,
        )
        response = jsonify({
            'data': items,
            'meta': {'limit': limit, 'next_before_id': next_before, 'counts': counts},
        })
        response.headers['Cache-Control'] = 'no-store'
        return response

    @bp.patch('/support/reports/<int:report_id>')
    @manager
    def support_report_update(report_id):
        report = support.get_or_404(report_id)
        try:
            support.update_report(report, request.get_json(silent=True), current_user)
            db.session.commit()
        except SupportError:
            raise
        except Exception:
            db.session.rollback()
            current_app.logger.exception(
                'support_report_update_failed', extra={'report_id': report_id},
            )
            return api_error('SUPPORT_UPDATE_FAILED', 'No se pudo guardar el reporte.', 500)
        return jsonify({'data': support.serialize(report, full=True)})

    # ------------------------------------------------------------ recorrido

    @bp.post('/onboarding/<tour>')
    @authenticated
    def onboarding_finish(tour):
        state = onboarding_service.finish(current_user, tour, request.get_json(silent=True))
        db.session.commit()
        return jsonify({'data': state})
