"""Campana global: notificaciones, alertas vigentes, suscripciones y lecturas.

Contrato: ``docs/NOTIFICATIONS_CONTRACT.md`` §2. Todo lo que se lista, se
cuenta o se enlaza pasa por los permisos efectivos del usuario de la sesión.
Ninguna ruta crea ni repara esquema: sin la revisión 20260925_0070 responde
409 ``NOTIFICATIONS_SCHEMA_REQUIRED``.
"""

from functools import wraps

from flask import current_app, g, jsonify, request
from flask_login import current_user

from db_config import db
from models.catalogo_ot import CatalogoOT
from services import notification_alerts as alerts_service
from services import notification_catalog as catalog
from services import notification_service as notifications
from services.notification_service import NotificationError


CONTRACT_VERSION = 1


def register_notification_routes(bp, api_error, permission_required):
    def failure(error):
        return api_error(error.code, error.message, error.status)

    def authenticated(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not current_user.is_authenticated:
                return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
            try:
                notifications.require_schema()
                return view(*args, **kwargs)
            except NotificationError as error:
                db.session.rollback()
                return failure(error)
        return wrapped

    def all_permissions(*keys):
        def decorator(view):
            @wraps(view)
            def wrapped(*args, **kwargs):
                if not current_user.is_authenticated:
                    return api_error('AUTHENTICATION_REQUIRED', 'Inicia sesión para continuar.', 401)
                if not all(current_user.has_permission(key) for key in keys):
                    return api_error(
                        'PERMISSION_DENIED',
                        'No tienes permiso para consultar este recurso.',
                        403,
                    )
                return authenticated(view)(*args, **kwargs)
            return wrapped
        return decorator

    def body():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise NotificationError('INVALID_REQUEST', 'Se requiere un objeto JSON.', 400)
        return data

    def optional_int(name, *, low=1, high=None, default=None):
        raw = request.args.get(name)
        if raw in (None, ''):
            return default
        try:
            value = int(raw)
        except (TypeError, ValueError):
            raise NotificationError('INVALID_REQUEST', f'{name} no es válido.', 400) from None
        if value < low or (high is not None and value > high):
            raise NotificationError('INVALID_REQUEST', f'{name} está fuera de rango.', 400)
        return value

    def category_arg():
        key = request.args.get('category') or None
        if key is not None and catalog.get(key) is None:
            raise NotificationError('CATEGORY_NOT_FOUND', 'La categoría no existe.', 404)
        return key

    def order_or_404(order_id):
        order = db.session.get(CatalogoOT, order_id)
        if order is None or order.archivado:
            raise NotificationError('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
        return order

    # ------------------------------------------------------------ campana

    @bp.get('/notifications/summary')
    @authenticated
    def notifications_summary():
        # The header polls this endpoint while an unattended tab stays open.
        # Just like presence, polling must not renew the authenticated cookie.
        g.keep_session_expiry = True
        unread = notifications.unread_count(current_user)
        alerts, sources = alerts_service.alerts_for(current_user)
        unavailable = [source for source in sources if source['status'] != 'ok']
        unseen = sum(1 for alert in alerts if not alert['seen'])
        response = jsonify({'data': {
            'contract_version': CONTRACT_VERSION,
            'unread_count': unread,
            'alert_count': len(alerts),
            'unseen_alert_count': unseen,
            'badge_count': unread + unseen,
            'complete': not unavailable,
            'unavailable_sources': unavailable,
            'server_time': notifications.iso_instant(notifications.utc_now()),
        }})
        response.headers['Cache-Control'] = 'no-store'
        return response

    @bp.get('/notifications')
    @authenticated
    def notifications_collection():
        state = request.args.get('state') or 'all'
        if state not in ('all', 'unread'):
            raise NotificationError('INVALID_REQUEST', 'state debe ser all o unread.', 400)
        limit = optional_int('limit', high=50, default=20)
        category = category_arg()
        items, next_before = notifications.list_for(
            current_user,
            state=state,
            category=category,
            before_id=optional_int('before_id'),
            limit=limit,
        )
        response = jsonify({
            'data': items,
            'meta': {
                'limit': limit,
                'next_before_id': next_before,
                'unread_count': notifications.unread_count(current_user),
            },
        })
        response.headers['Cache-Control'] = 'no-store'
        return response

    @bp.post('/notifications/read')
    @authenticated
    def notifications_mark_read():
        data = body()
        if data.get('all') is True:
            category = data.get('category')
            if category is not None and catalog.get(category) is None:
                raise NotificationError('CATEGORY_NOT_FOUND', 'La categoría no existe.', 404)
            updated = notifications.mark_read(current_user, None, category=category)
        else:
            updated = notifications.mark_read(
                current_user, notifications.validate_ids(data.get('ids')),
            )
        db.session.commit()
        return jsonify({'data': {
            'updated': updated,
            'unread_count': notifications.unread_count(current_user),
        }})

    @bp.post('/notifications/unread')
    @authenticated
    def notifications_mark_unread():
        updated = notifications.mark_unread(
            current_user, notifications.validate_ids(body().get('ids')),
        )
        db.session.commit()
        return jsonify({'data': {
            'updated': updated,
            'unread_count': notifications.unread_count(current_user),
        }})

    @bp.get('/notifications/alerts')
    @authenticated
    def notifications_alerts():
        limit = optional_int('limit', high=200, default=100)
        alerts, sources = alerts_service.alerts_for(current_user, category=category_arg())
        response = jsonify({
            'data': alerts[:limit],
            'meta': {
                'total': len(alerts),
                'limit': limit,
                'complete': all(source['status'] == 'ok' for source in sources),
                'sources': sources,
            },
        })
        response.headers['Cache-Control'] = 'no-store'
        return response

    @bp.post('/notifications/alerts/seen')
    @authenticated
    def notifications_alerts_seen():
        updated = alerts_service.mark_seen(current_user, body().get('alerts'))
        db.session.commit()
        alerts, _sources = alerts_service.alerts_for(current_user)
        return jsonify({'data': {
            'updated': updated,
            'unseen_alert_count': sum(1 for alert in alerts if not alert['seen']),
        }})

    # ------------------------------------------------------- suscripciones

    @bp.get('/notifications/subscriptions')
    @authenticated
    def notifications_subscriptions():
        return jsonify({'data': notifications.subscriptions_for(current_user)})

    @bp.put('/notifications/subscriptions')
    @authenticated
    def notifications_subscription_update():
        data = body()
        view = notifications.set_subscription(
            current_user, data.get('category'), data.get('order_id'), data.get('enabled'),
        )
        db.session.commit()
        return jsonify({'data': view})

    @bp.delete('/notifications/subscriptions')
    @authenticated
    def notifications_subscription_clear():
        notifications.clear_subscription(
            current_user, request.args.get('category'), optional_int('order_id'),
        )
        db.session.commit()
        return '', 204

    # -------------------------------------------- anticipación del Fin doc.

    @bp.get('/orders/<int:order_id>/due-reminder')
    @all_permissions('ot.view')
    def order_due_reminder(order_id):
        order = order_or_404(order_id)
        return jsonify({
            'data': notifications.due_reminder_view(order),
            'capabilities': {'edit': current_user.has_permission('ot.edit')},
        })

    @bp.put('/orders/<int:order_id>/due-reminder')
    @all_permissions('ot.edit')
    def order_due_reminder_update(order_id):
        order = order_or_404(order_id)
        try:
            view = notifications.set_due_reminder(order, request.get_json(silent=True), current_user)
            db.session.commit()
        except NotificationError:
            raise
        except Exception:
            db.session.rollback()
            current_app.logger.exception('due_reminder_update_failed', extra={'ot_id': order_id})
            return api_error('DUE_REMINDER_UPDATE_FAILED', 'No se pudo guardar el aviso.', 500)
        return jsonify({'data': view, 'capabilities': {'edit': True}})

    # ------------------------------------------ lectura de mensajes de OT

    @bp.post('/orders/<int:order_id>/messages/read')
    @all_permissions('ot.view', 'messages.view')
    def order_messages_read(order_id):
        order_or_404(order_id)
        result = notifications.record_message_reads(
            current_user, order_id, body().get('message_ids'),
        )
        db.session.commit()
        return jsonify({'data': result})

    @bp.get('/orders/<int:order_id>/messages/<int:message_id>/reads')
    @all_permissions('ot.view', 'messages.view')
    def order_message_reads(order_id, message_id):
        order_or_404(order_id)
        return jsonify({'data': notifications.message_reads(current_user, order_id, message_id)})
