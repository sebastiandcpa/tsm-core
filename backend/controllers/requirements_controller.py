"""Adaptador HTTP del módulo Requerimientos.

El controlador sólo traduce: valida la forma de la petición, delega en
`requirement_service` y confirma la transacción UNA vez. Cualquier fallo hace
rollback completo, de modo que nunca queda una cabecera sin sus detalles.
"""

from flask import current_app, jsonify, request, send_file
from flask_login import current_user
from sqlalchemy.exc import IntegrityError

from db_config import db
from models.requerimiento import (
    REFERENCIA_CENTRO_COSTO,
    REFERENCIA_OT,
    TIPO_COMPRA,
    estado_final_de,
)
from services import requirement_service
from services.requirement_export_service import (
    RequirementExportError,
    RequirementExportService,
)
from utils import cost_centers


def _detail_json(detalle, tipo):
    return {
        'id': detalle.id,
        'nombre': detalle.nombre,
        'descripcion': detalle.descripcion,
        # Se serializa como número para que el frontend no tenga que parsear
        # el Decimal; queda null en Servicio.
        'cantidad': float(detalle.cantidad) if detalle.cantidad is not None else None,
        'unidad': detalle.unidad,
        'estatus': detalle.estatus,
    }


def _requirement_json(requerimiento, *, include_details=True):
    payload = {
        'id': requerimiento.id,
        'numero': requerimiento.numero,
        'fecha': requerimiento.fecha.isoformat() if requerimiento.fecha else None,
        'tipo': requerimiento.tipo,
        'ot_id': requerimiento.ot_id,
        'ot_numero': requerimiento.ot_numero,
        # Imputación: OT o centro de costo, nunca las dos. `referencia_*` es
        # lo que la SPA muestra; `ot_*` y `centro_costo` se conservan para no
        # romper a quien ya lee esos campos.
        'centro_costo': requerimiento.centro_costo,
        'centro_costo_area': requerimiento.centro_costo_area,
        'referencia_tipo': requerimiento.referencia_tipo,
        'referencia_codigo': requerimiento.referencia_codigo,
        'solicitante_id': requerimiento.solicitante_id,
        'solicitante_nombre': requerimiento.solicitante_nombre,
        'observaciones': requerimiento.observaciones,
        # El estado general lo calcula el backend. El frontend lo muestra y no
        # mantiene una segunda lógica que pueda divergir.
        'estado': requerimiento.estado,
        'total_detalles': len(requerimiento.detalles),
        # Se devuelve como `expected_version` al guardar o cambiar estados; si
        # otra persona escribió entretanto, la operación responde 409.
        'version': requirement_service.edit_token(requerimiento),
    }
    if include_details:
        payload['detalles'] = [
            _detail_json(detalle, requerimiento.tipo)
            for detalle in requerimiento.detalles
        ]
        payload['resumen'] = _summary(requerimiento)
    else:
        payload['resumen'] = _summary(requerimiento)
    return payload


def _summary(requerimiento):
    """Texto corto para la columna RESUMEN del listado."""
    nombres = [d.nombre for d in requerimiento.detalles if d.nombre]
    if not nombres:
        return 'Sin detalles'
    if len(nombres) == 1:
        return nombres[0]
    return f'{nombres[0]} (+{len(nombres) - 1})'


def register_requirement_routes(bp, api_error, permission_required):

    def _handle(exc):
        db.session.rollback()
        return api_error(exc.code, exc.message, exc.status)

    def _unexpected(action, **context):
        db.session.rollback()
        current_app.logger.exception(f'requirement_{action}_failed', extra=context)
        return api_error(
            'REQUIREMENT_FAILED',
            'No se pudo completar la operación sobre el requerimiento.',
            500,
        )

    @bp.get('/cost-centers')
    @permission_required('requirements.view')
    def list_cost_centers():
        """Catálogo de centros de costo, agrupado.

        Existe para que el frontend no mantenga una segunda copia del
        catálogo: la fuente de verdad es `utils/cost_centers.py`.
        """
        return jsonify({'data': cost_centers.as_payload()})

    @bp.get('/requirements/reference')
    @permission_required('requirements.view')
    def resolve_requirement_reference():
        """Resuelve lo que el usuario teclea en el campo OT / Centro de costo.

        Una sola validación para los dos casos, la misma que se aplica al
        guardar: el formulario no reimplementa la regla, la consulta.
        """
        codigo = (request.args.get('codigo') or '').strip()
        if not codigo:
            return jsonify({'data': None})
        try:
            order, centro = requirement_service.resolve_reference(codigo)
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except Exception:
            return _unexpected('reference')
        if order is not None:
            return jsonify({'data': {
                'tipo': REFERENCIA_OT,
                'codigo': order.ot,
                'detalle': order.cliente or None,
            }})
        return jsonify({'data': {
            'tipo': REFERENCIA_CENTRO_COSTO,
            'codigo': centro,
            'detalle': cost_centers.area_of(centro),
        }})

    @bp.get('/requirements')
    @permission_required('requirements.view')
    def list_requirements():
        try:
            items, meta = requirement_service.list_requirements(
                q=request.args.get('q'),
                tipo=request.args.get('tipo'),
                estado=request.args.get('estado'),
                fecha_desde=request.args.get('fecha_desde'),
                fecha_hasta=request.args.get('fecha_hasta'),
                page=request.args.get('page', 1),
                page_size=request.args.get('page_size', requirement_service.DEFAULT_PAGE_SIZE),
            )
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except Exception:
            return _unexpected('list')
        return jsonify({
            'data': [_requirement_json(item, include_details=False) for item in items],
            'meta': meta,
        })

    @bp.get('/requirements/<int:requirement_id>')
    @permission_required('requirements.view')
    def get_requirement(requirement_id):
        try:
            requerimiento = requirement_service.get_requirement(requirement_id)
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except Exception:
            return _unexpected('get', requirement_id=requirement_id)
        return jsonify({'data': _requirement_json(requerimiento)})

    @bp.post('/requirements')
    @permission_required('requirements.create')
    def create_requirement():
        try:
            requerimiento = requirement_service.create_requirement(
                request.get_json(silent=True), current_user,
            )
            db.session.commit()
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'REQUIREMENT_NUMBER_TAKEN',
                'Ya existe un requerimiento con ese número.',
                409,
            )
        except Exception:
            return _unexpected('create')
        return jsonify({'data': _requirement_json(requerimiento)}), 201

    @bp.put('/requirements/<int:requirement_id>')
    @permission_required('requirements.edit')
    def update_requirement(requirement_id):
        try:
            requerimiento = requirement_service.update_requirement(
                requirement_id, request.get_json(silent=True), current_user,
            )
            db.session.commit()
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except IntegrityError:
            db.session.rollback()
            return api_error(
                'REQUIREMENT_NUMBER_TAKEN',
                'Ya existe un requerimiento con ese número.',
                409,
            )
        except Exception:
            return _unexpected('update', requirement_id=requirement_id)
        return jsonify({'data': _requirement_json(requerimiento)})

    @bp.patch('/requirements/<int:requirement_id>/details/<int:detail_id>')
    @permission_required('requirements.status')
    def update_detail_status(requirement_id, detail_id):
        payload = request.get_json(silent=True) or {}
        if not isinstance(payload, dict):
            return api_error('INVALID_REQUEST', 'Se requiere un objeto JSON.', 400)
        try:
            requerimiento = requirement_service.update_detail_status(
                requirement_id, detail_id, payload.get('estatus'),
                actor=current_user, expected_version=payload.get('expected_version'),
            )
            db.session.commit()
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except Exception:
            return _unexpected(
                'detail_status', requirement_id=requirement_id, detail_id=detail_id,
            )
        return jsonify({'data': _requirement_json(requerimiento)})

    @bp.post('/requirements/<int:requirement_id>/complete')
    @permission_required('requirements.status')
    def complete_requirement(requirement_id):
        payload = request.get_json(silent=True) or {}
        if not isinstance(payload, dict):
            return api_error('INVALID_REQUEST', 'Se requiere un objeto JSON.', 400)
        try:
            requerimiento = requirement_service.complete_all_details(
                requirement_id,
                actor=current_user, expected_version=payload.get('expected_version'),
            )
            db.session.commit()
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except Exception:
            return _unexpected('complete', requirement_id=requirement_id)
        return jsonify({'data': _requirement_json(requerimiento)})

    @bp.delete('/requirements/<int:requirement_id>')
    @permission_required('requirements.delete')
    def delete_requirement(requirement_id):
        try:
            requirement_service.delete_requirement(
                requirement_id,
                actor=current_user, expected_version=request.args.get('expected_version'),
            )
            db.session.commit()
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except Exception:
            return _unexpected('delete', requirement_id=requirement_id)
        # Los detalles caen por ON DELETE CASCADE en la misma transacción.
        return jsonify({'data': {'id': requirement_id, 'deleted': True}})

    @bp.get('/requirements/<int:requirement_id>/export')
    @permission_required('requirements.export')
    def export_requirement(requirement_id):
        try:
            requerimiento = requirement_service.get_requirement(requirement_id)
            stream, filename = RequirementExportService.export(requerimiento)
        except requirement_service.RequirementError as exc:
            return _handle(exc)
        except RequirementExportError as exc:
            db.session.rollback()
            return api_error('REQUIREMENT_TEMPLATE_UNAVAILABLE', exc.message, 503)
        except Exception:
            return _unexpected('export', requirement_id=requirement_id)
        return send_file(
            stream,
            as_attachment=True,
            download_name=filename,
            mimetype=(
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            ),
        )
