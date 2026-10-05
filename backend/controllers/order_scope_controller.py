"""Frontera JSON del alcance operativo de la OT: estructuras, sites y aclaraciones.

Los endpoints son adaptadores: validan permiso, llaman al servicio, confirman
la transacción y devuelven el alcance releído. Las reglas viven en
``services.ot_scope_service``.
"""

from flask import current_app, jsonify, request
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

from db_config import db
from read_models.order_scope_read_model import order_scope
from services import ot_scope_service as scope
from services.ot_scope_service import ScopeError


def register_scope_routes(bp, api_error, permission_required):
    def failure(exc):
        payload = {'code': exc.code, 'message': str(exc)}
        if exc.current_version is not None:
            payload['current_version'] = exc.current_version
        if exc.details:
            payload['details'] = exc.details
        return jsonify({'error': payload}), exc.status

    def body():
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else {}

    def scope_payload(order_id):
        return order_scope(
            order_id,
            can_edit=current_user.has_permission('ot.scope.edit'),
            can_confirm=current_user.has_permission('ot.scope.confirm'),
        )

    def mutate(order_id, operation, log_key, result_key=None):
        """Ejecuta una mutación en su transacción y responde el alcance releído."""
        try:
            result = operation()
            db.session.commit()
        except ScopeError as exc:
            db.session.rollback()
            return failure(exc)
        except IntegrityError:
            # Dos personas creando lo mismo a la vez: la base desempata.
            db.session.rollback()
            return api_error(
                'SCOPE_CONFLICT',
                'Otra persona registró lo mismo al mismo tiempo. Recarga y revisa.',
                409,
            )
        except Exception:
            db.session.rollback()
            current_app.logger.exception(log_key, extra={'ot_id': order_id})
            return api_error('SCOPE_UPDATE_FAILED', 'No se pudo guardar el alcance.', 500)
        response = {'data': scope_payload(order_id)}
        if result_key is not None:
            response[result_key] = result
        return jsonify(response)

    @bp.get('/orders/<int:order_id>/scope')
    @permission_required('ot.scope.edit')
    def get_order_scope(order_id):
        try:
            payload = scope_payload(order_id)
        except ScopeError as exc:
            return failure(exc)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('order_scope_failed', extra={'ot_id': order_id})
            return api_error('SCOPE_UNAVAILABLE', 'No se pudo cargar el alcance.', 500)
        if payload is None:
            return api_error('ORDER_NOT_FOUND', 'La orden solicitada no existe.', 404)
        return jsonify({'data': payload})

    @bp.post('/orders/<int:order_id>/scope/items')
    @permission_required('ot.scope.edit')
    def create_scope_item(order_id):
        return mutate(
            order_id,
            lambda: scope.create_scope_item(order_id, body(), actor=current_user).id,
            'order_scope_create_failed',
            result_key='alcance_id',
        )

    @bp.post('/orders/<int:order_id>/scope/destinations')
    @permission_required('ot.scope.edit')
    def save_scope_destination(order_id):
        from services.scope_destination_service import save_destination
        return mutate(order_id, lambda: save_destination(order_id, body(), actor=current_user),
            'order_scope_destination_failed', result_key='estructura_id')

    @bp.patch('/orders/<int:order_id>/scope/items/<int:item_id>')
    @permission_required('ot.scope.edit')
    def update_scope_item(order_id, item_id):
        return mutate(
            order_id,
            lambda: scope.update_scope_item(order_id, item_id, body(), actor=current_user),
            'order_scope_update_failed',
        )

    @bp.post('/orders/<int:order_id>/scope/items/<int:item_id>/clarifications')
    @permission_required('ot.scope.confirm')
    def clarify_scope_item(order_id, item_id):
        return mutate(
            order_id,
            lambda: scope.register_clarification(
                order_id, item_id, body(), actor=current_user,
            ).id,
            'order_scope_clarification_failed',
            result_key='aclaracion_id',
        )

    @bp.post('/orders/<int:order_id>/scope/items/<int:item_id>/retire')
    @permission_required('ot.scope.edit')
    def retire_scope_item(order_id, item_id):
        return mutate(
            order_id,
            lambda: scope.retire_scope_item(order_id, item_id, body(), actor=current_user),
            'order_scope_retire_failed',
        )

    @bp.post('/orders/<int:order_id>/scope/items/<int:item_id>/structures')
    @permission_required('ot.scope.edit')
    def create_structures(order_id, item_id):
        """Crea estructuras en lote. ``?dry_run=1`` sólo devuelve la vista previa."""
        if request.args.get('dry_run') in {'1', 'true'}:
            try:
                preview = scope.create_structures(
                    order_id, item_id, body(), actor=current_user, dry_run=True,
                )
            except ScopeError as exc:
                db.session.rollback()
                return failure(exc)
            except Exception:
                db.session.rollback()
                current_app.logger.exception(
                    'order_scope_preview_failed', extra={'ot_id': order_id},
                )
                return api_error('SCOPE_PREVIEW_FAILED', 'No se pudo preparar la vista previa.', 500)
            # Una vista previa no deja nada escrito ni bloqueado.
            db.session.rollback()
            return jsonify({'data': preview})
        return mutate(
            order_id,
            lambda: scope.create_structures(order_id, item_id, body(), actor=current_user),
            'order_scope_structures_failed',
            result_key='creadas',
        )

    @bp.patch('/orders/<int:order_id>/structures/<int:structure_id>')
    @permission_required('ot.scope.edit')
    def update_structure(order_id, structure_id):
        return mutate(
            order_id,
            lambda: scope.update_structure(order_id, structure_id, body(), actor=current_user),
            'order_structure_update_failed',
        )

    @bp.post('/orders/<int:order_id>/structures/site')
    @permission_required('ot.scope.edit')
    def assign_structure_site(order_id):
        return mutate(
            order_id,
            lambda: scope.assign_site(order_id, body(), actor=current_user),
            'order_structure_site_failed',
            result_key='resultado',
        )

    @bp.post('/orders/<int:order_id>/structures/<int:structure_id>/retire')
    @permission_required('ot.scope.edit')
    def retire_structure(order_id, structure_id):
        return mutate(
            order_id,
            lambda: scope.retire_structure(order_id, structure_id, body(), actor=current_user),
            'order_structure_retire_failed',
        )

    @bp.post('/orders/<int:order_id>/scope/types')
    @permission_required('ot.scope.edit')
    def create_structure_type(order_id):
        return mutate(
            order_id,
            lambda: scope.create_type(order_id, body(), actor=current_user).id,
            'order_scope_type_create_failed',
            result_key='tipo_id',
        )

    @bp.patch('/orders/<int:order_id>/scope/types/<int:type_id>')
    @permission_required('ot.scope.edit')
    def update_structure_type(order_id, type_id):
        return mutate(
            order_id,
            lambda: scope.update_type(order_id, type_id, body(), actor=current_user),
            'order_scope_type_update_failed',
        )

    @bp.post('/orders/<int:order_id>/scope/types/<int:type_id>/template')
    @permission_required('ot.scope.edit')
    def set_structure_type_template(order_id, type_id):
        """Vincula la plantilla. ``?dry_run=1`` devuelve N y las marcas no divisibles."""
        if request.args.get('dry_run') in {'1', 'true'}:
            try:
                preview = scope.set_type_template(
                    order_id, type_id, body(), actor=current_user, dry_run=True,
                )
            except ScopeError as exc:
                db.session.rollback()
                return failure(exc)
            except Exception:
                db.session.rollback()
                current_app.logger.exception('order_scope_template_preview_failed', extra={'ot_id': order_id})
                return api_error('SCOPE_PREVIEW_FAILED', 'No se pudo preparar la vista previa.', 500)
            db.session.rollback()
            return jsonify({'data': preview})
        return mutate(
            order_id,
            lambda: scope.set_type_template(order_id, type_id, body(), actor=current_user),
            'order_scope_template_failed',
            result_key='resultado',
        )

    @bp.post('/orders/<int:order_id>/structures/type')
    @permission_required('ot.scope.edit')
    def assign_structure_type(order_id):
        return mutate(
            order_id,
            lambda: scope.assign_type(order_id, body(), actor=current_user),
            'order_structure_type_failed',
            result_key='resultado',
        )

    @bp.get('/sites')
    @permission_required('ot.view')
    def list_sites():
        try:
            sites = scope.list_sites(
                search=request.args.get('search', '')[:120],
                cliente=request.args.get('cliente', '')[:100],
                limit=request.args.get('limit', 25, type=int),
            )
        except ScopeError as exc:
            return failure(exc)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('sites_list_failed')
            return api_error('SITES_UNAVAILABLE', 'No se pudieron cargar los sites.', 500)
        return jsonify({'data': sites})

    @bp.post('/sites')
    @permission_required('ot.scope.edit')
    def create_site():
        try:
            site = scope.create_site(body(), actor=current_user)
            db.session.commit()
        except ScopeError as exc:
            db.session.rollback()
            return failure(exc)
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'SITE_CODE_EXISTS', 'Ese código de site ya está registrado para el cliente.', 409,
            )
        except Exception:
            db.session.rollback()
            current_app.logger.exception('site_create_failed')
            return api_error('SITE_CREATE_FAILED', 'No se pudo registrar el site.', 500)
        return jsonify({'data': site.to_dict()}), 201
