"""Correcciones del administrador sobre un lote ya creado: restar piezas a un código.

La cantidad del código en el lote (``ComponenteOT.cantidad``) ya es el total del
lote (el multiplicador por estructura se aplicó al importar). Restar piezas
cambia ese total, ajusta su peso y área en proporción y revisa el avance en la
misma transacción: las piezas con avance se conservan y sólo bajan las
pendientes. No se puede bajar por debajo de lo que ya tiene avance.
"""
import uuid
from decimal import Decimal

from db_config import db
from models.produccion import BitacoraOT, ComponenteOT
from services import packing_progress_service as progress
from services.packing_progress_service import ProgressError
from utils.plant_time import plant_day

PERMISSION = 'production.lot.correct'


def _scaled(value, old, new):
    if value is None or not old:
        return value
    return (Decimal(value) * Decimal(new) / Decimal(old)).quantize(Decimal('0.0001'))


def change_code_quantity(order_id, pl_id, component_id, payload, actor):
    if not isinstance(payload, dict):
        raise ProgressError('Solicitud inválida.')
    quantity = payload.get('quantity')
    if type(quantity) is not int or quantity < 1 or quantity > 1_000_000:
        raise ProgressError('Ingresa la nueva cantidad como un número entero mayor que cero. Para quitar el código usa «Eliminar».')
    order, packing = progress.context(order_id, pl_id, lock=True)
    if packing.archivado or order.archivado:
        raise ProgressError('La OT o el lote está archivado.', 409)
    from services.production_day import has_open_lot_draft
    if has_open_lot_draft(order_id, pl_id):
        raise ProgressError('Guarda el avance del día o retira el borrador antes de corregir el lote.', 409)
    component = db.session.get(ComponenteOT, component_id, with_for_update=True)
    if component is None or component.pl_id != pl_id:
        raise ProgressError('El código no pertenece a este lote.', 404)
    if payload.get('expected_quantity') != component.cantidad:
        raise ProgressError('La cantidad del código cambió. Recarga antes de corregirla.', 409)
    old = int(component.cantidad)
    if quantity == old:
        raise ProgressError('La nueva cantidad es igual a la actual.')

    control = db.session.get(progress.PackingProgress, pl_id)
    if control:
        row = next((r for r in control.rows if r['id'] == str(component.id)), None)
        advanced = sum(row['counts'][s] for s in progress.STATES if s != 'pending') if row else 0
        if quantity < advanced:
            raise ProgressError(
                f'{component.marca}: tiene {advanced} piezas con avance. Puedes bajar hasta {advanced}; '
                'para bajar más, regresa primero esas piezas a Pendiente.', 409)

    component.cantidad = quantity
    if component.peso_unitario_kg is not None:
        component.peso_total_kg = (Decimal(component.peso_unitario_kg) * quantity).quantize(Decimal('0.0001'))
    else:
        component.peso_total_kg = _scaled(component.peso_total_kg, old, quantity)
    component.area_total_m2 = _scaled(component.area_total_m2, old, quantity)
    packing.incrementar_version()
    note = str(payload.get('observation') or '').strip()[:500]
    verb = 'Restó' if quantity < old else 'Sumó'
    message = f'{verb} piezas a {component.marca} en el lote {packing.nombre}: {old} → {quantity}.' + (f' {note}' if note else '')
    db.session.add(BitacoraOT(ot_id=order_id, usuario_id=actor.id,
        usuario_nombre=getattr(actor, 'nombre', None) or f'Usuario {actor.id}', mensaje=message, tipo='audit'))
    db.session.flush()

    if control:
        progress.execute(order_id, pl_id, {
            'action': 'reconcile', 'expected_version': control.version, 'packing_version': packing.version,
            'date': plant_day().isoformat(), 'confirmed': True, 'retry_key': uuid.uuid4().hex,
            'observation': message, 'rows': [],
        }, actor)
    return {'component_id': component.id, 'code': component.marca, 'before': old, 'quantity': quantity}
