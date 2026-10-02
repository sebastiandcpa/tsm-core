"""Lectura del alcance operativo de una OT.

Reúne en una sola respuesta lo que la pantalla «Alcance» necesita: las Sub-OT
del documento, cada preparación con su cantidad documental al lado de la
confirmada, las estructuras con su site y las alertas que se derivan de eso.

Las alertas se calculan aquí y no se guardan: son la lectura de hoy de los
datos, no un hecho. Ninguna inventa un valor que falte; dicen qué falta.
"""

from __future__ import annotations

from decimal import Decimal

from db_config import db
from models.alcance_ot import OTAlcance, OTAlcanceAclaracion, OTEstructura, structure_types
from models.catalogo_ot import CatalogoOT, OTOrigen, OTSubOTEstado
from models.produccion import PackingList
from services.ot_scope_service import (
    ESTADOS_BLOQUEADOS,
    ESTADOS_SIN_AMPLIACION,
    require_schema,
)
from services.production_lifecycle import lifecycle_state
from utils.schema_capabilities import get_schema_capabilities


def _formato(cantidad):
    if cantidad is None:
        return None
    valor = Decimal(cantidad)
    return str(int(valor)) if valor == valor.to_integral_value() else format(valor.normalize(), 'f')


def _alerta(code, message, level='warning'):
    return {'code': code, 'level': level, 'message': message}


def _documental_origen(order_id):
    if not get_schema_capabilities().supports_ot_documento_origen:
        return None
    origin = db.session.get(OTOrigen, order_id)
    if origin is None:
        return None
    return {'cantidad': origin.cantidad, 'texto': origin.suministro}


def _alertas_alcance(alcance, sub_ot, documental, conteo):
    alertas = []
    if alcance.estado == 'RETIRADO':
        return alertas
    cantidad_doc = documental.get('cantidad') if documental else None
    if alcance.estado == 'BORRADOR':
        detalle = (
            f' El documento indica {cantidad_doc} (sin unidad declarada).'
            if cantidad_doc is not None else ''
        )
        alertas.append(_alerta(
            'SCOPE_UNCONFIRMED',
            'Alcance sin confirmar: la cantidad operativa todavía no está '
            f'decidida.{detalle}',
        ))
    elif cantidad_doc is not None and Decimal(cantidad_doc) != alcance.cantidad_confirmada:
        alertas.append(_alerta(
            'DOCUMENT_DIFFERS',
            f'El documento indica {cantidad_doc} (sin unidad declarada); el '
            f'alcance confirmado es {_formato(alcance.cantidad_confirmada)} '
            f'{alcance.unidad}. Ver aclaraciones.',
            level='info',
        ))
    if sub_ot is not None and sub_ot.estado == 'RETIRADA':
        alertas.append(_alerta(
            'SUB_OT_RETIRED',
            'La Sub-OT ya no figura en el documento vigente; revisa si este '
            'alcance sigue aplicando.',
        ))
    if alcance.granularidad == 'ESTRUCTURAS':
        if alcance.estado == 'CONFIRMADO' and conteo['activas'] < alcance.cantidad_confirmada:
            faltan = int(alcance.cantidad_confirmada) - conteo['activas']
            alertas.append(_alerta(
                'STRUCTURES_MISSING',
                f'Faltan identificar {faltan} de '
                f'{_formato(alcance.cantidad_confirmada)} estructuras confirmadas.',
            ))
        if conteo['sin_site']:
            alertas.append(_alerta(
                'SITE_PENDING',
                f'{conteo["sin_site"]} estructuras con site pendiente.',
                level='info',
            ))
    return alertas


def _tipos(order_id, estructuras, tipo_de):
    """Tipos con su plantilla y cobertura, si el esquema los tiene.

    ``desfase`` avisa cuando las estructuras activas del tipo ya no coinciden
    con las que cubre la plantilla: la cobertura sólo cambia al volver a
    vincularla, que es donde se declara N.
    """
    if not get_schema_capabilities().supports_structure_batches:
        return None, []
    from models.alcance_ot import OTEstructuraTipo, PLCoberturaEstructura
    from services.ot_scope_service import coverage_frozen

    pls = {
        pl.id: pl for pl in PackingList.query.filter_by(ot_id=order_id, archivado=False)
        .order_by(PackingList.orden, PackingList.id)
    }
    cobertura = {}
    for fila in PLCoberturaEstructura.query.filter_by(ot_id=order_id):
        cobertura.setdefault(fila.pl_id, set()).add(fila.estructura_id)
    codigo = {e.id: e.codigo for e in estructuras}
    tipos = []
    for tipo in OTEstructuraTipo.query.filter_by(ot_id=order_id).order_by(OTEstructuraTipo.codigo):
        activas = sorted(
            e.id for e in estructuras if e.estado == 'ACTIVA' and tipo_de.get(e.id) == tipo.id
        )
        pl = pls.get(tipo.pl_id)
        cubiertas = sorted(cobertura.get(tipo.pl_id, set())) if pl else []
        tipos.append({
            **tipo.to_dict(),
            'estructuras_activas': len(activas),
            'plantilla': {
                'pl_id': pl.id,
                'nombre': pl.nombre,
                'n': len(cubiertas),
                'cubre': [codigo.get(i, f'#{i}') for i in cubiertas],
                'congelada': coverage_frozen(pl.id),
            } if pl is not None else None,
            'desfase': bool(pl) and not set(activas) <= set(cubiertas),
        })
    return tipos, [{'id': pl.id, 'nombre': pl.nombre, 'version': pl.version,
                    'estructura_ids': sorted(cobertura.get(pl.id, set()))}
                   for pl in pls.values()]


def order_scope(order_id, *, can_edit=False, can_confirm=False):
    """El alcance operativo de la OT, o ``None`` si la OT no existe."""
    require_schema()
    order = db.session.get(CatalogoOT, order_id)
    if order is None:
        return None
    estado = lifecycle_state(order_id)
    modificable = not order.archivado and estado not in ESTADOS_BLOQUEADOS
    ampliable = not order.archivado and estado not in ESTADOS_SIN_AMPLIACION

    sub_ots = (
        OTSubOTEstado.query.filter_by(ot_id=order_id)
        .order_by(OTSubOTEstado.orden, OTSubOTEstado.id).all()
    )
    sub_ot_por_id = {fila.id: fila for fila in sub_ots}
    alcances = OTAlcance.query.filter_by(ot_id=order_id).order_by(OTAlcance.id).all()
    estructuras = (
        OTEstructura.query.filter_by(ot_id=order_id)
        .order_by(OTEstructura.alcance_id, OTEstructura.codigo).all()
    )
    tipo_de = structure_types(e.id for e in estructuras)
    aclaraciones = (
        OTAlcanceAclaracion.query.filter_by(ot_id=order_id)
        .order_by(OTAlcanceAclaracion.fecha.desc(), OTAlcanceAclaracion.id.desc())
        .all()
    )
    origen = _documental_origen(order_id)

    conteos = {}
    for estructura in estructuras:
        conteo = conteos.setdefault(
            estructura.alcance_id, {'activas': 0, 'retiradas': 0, 'sin_site': 0},
        )
        if estructura.estado == 'ACTIVA':
            conteo['activas'] += 1
            if estructura.site_id is None:
                conteo['sin_site'] += 1
        else:
            conteo['retiradas'] += 1
    aclaraciones_por_alcance = {}
    for aclaracion in aclaraciones:
        aclaraciones_por_alcance.setdefault(aclaracion.alcance_id, []).append(
            aclaracion.to_dict()
        )

    items = []
    sub_ot_de_alcance = {}
    for alcance in alcances:
        sub_ot = sub_ot_por_id.get(alcance.sub_ot_id)
        if sub_ot is not None:
            documental = {'cantidad': sub_ot.cantidad, 'texto': sub_ot.descripcion}
        else:
            documental = origen
        conteo = conteos.get(alcance.id, {'activas': 0, 'retiradas': 0, 'sin_site': 0})
        payload = alcance.to_dict()
        payload.update({
            'sub_ot': (
                {'id': sub_ot.id, 'numero': sub_ot.numero, 'estado': sub_ot.estado}
                if sub_ot is not None else None
            ),
            'documental': documental,
            'estructuras': conteo,
            'alertas': _alertas_alcance(alcance, sub_ot, documental, conteo),
            'aclaraciones': aclaraciones_por_alcance.get(alcance.id, []),
        })
        items.append(payload)
        if alcance.estado != 'RETIRADO' and alcance.sub_ot_id is not None:
            sub_ot_de_alcance.setdefault(alcance.sub_ot_id, []).append(alcance.id)

    alertas = []
    sin_preparar = [
        fila.numero or f'#{fila.orden}' for fila in sub_ots
        if fila.estado == 'VIGENTE' and fila.id not in sub_ot_de_alcance
    ]
    if sin_preparar:
        alertas.append(_alerta(
            'SUB_OT_UNPREPARED',
            'Sub-OT sin preparar para fabricación: ' + ', '.join(sin_preparar[:10]),
            level='info',
        ))

    # El site de los Packing List sigue siendo texto libre. Se muestra para
    # poder relacionarlo a mano; no se convierte ni se asigna a estructuras.
    sites_heredados = [
        {'packing_list_id': pl.id, 'packing_list': pl.nombre, 'site': pl.site.strip()}
        for pl in PackingList.query.filter_by(ot_id=order_id, archivado=False)
        .order_by(PackingList.orden, PackingList.id)
        if pl.site and pl.site.strip()
    ]

    tipos, packing_lists = _tipos(order_id, estructuras, tipo_de)

    return {
        'tipos': tipos,
        'packing_lists': packing_lists,
        'orden': {
            'id': order.item,
            'numero': order.ot,
            'cliente': order.cliente,
            'estado_operacional': estado,
            'archivada': bool(order.archivado),
        },
        'documental': origen,
        'sub_ots': [
            {
                'id': fila.id,
                'orden': fila.orden,
                'numero': fila.numero,
                'descripcion': fila.descripcion,
                'cantidad': fila.cantidad,
                'estado': fila.estado,
            }
            for fila in sub_ots
        ],
        'alcances': items,
        'estructuras': [
            {**estructura.to_dict(), 'tipo_id': tipo_de.get(estructura.id)}
            for estructura in estructuras
        ],
        'sites_heredados': sites_heredados,
        'alertas': alertas,
        # Lo que la sesión puede hacer hoy con esta OT. El servidor vuelve a
        # comprobarlo en cada operación: esto sólo evita ofrecer botones inútiles.
        'permisos': {
            # Corregir, asignar sites y retirar.
            'editar': bool(can_edit and modificable),
            # Preparar alcance nuevo y crear estructuras.
            'ampliar': bool(can_edit and ampliable),
            # Registrar una aclaración sin confirmar.
            'aclarar': bool(can_confirm and modificable),
            # Confirmar la cantidad operativa.
            'confirmar': bool(can_confirm and ampliable),
        },
    }
