"""One reviewed daily table, one transaction and one retry key."""
import hashlib
from db_config import db
from models.produccion import RegistroTareoProduccion
from services.labor_operations import begin_operation, finish_operation
from services.production_labor_service import ProductionLaborService as Labor, ProductionLaborError, integer_input
from services.production_labor_intervals import register_interval


def register_batch(values, *, actor_id):
    rows = values.get('filas')
    if not isinstance(rows, list) or not 1 <= len(rows) <= 100 or any(not isinstance(row, dict) for row in rows):
        raise ProductionLaborError('Revisa la tabla: debe tener entre 1 y 100 filas.')
    people = sorted({integer_input(row.get('personal_id'), 'personal_id') for row in rows})
    for person_id in people:
        Labor._person(person_id, active_required=False, writable=True)
    operation, replay = begin_operation(values, 'daily-batch', actor_id=actor_id, required=True)
    if replay is not None:
        return [db.session.get(RegistroTareoProduccion, key) for key in replay['record_ids']]
    for order_id in sorted({integer_input(row['ot_id'], 'ot_id') for row in rows if row.get('ot_id') is not None}):
        Labor._order(order_id, writable=True)
    child_key = hashlib.sha256(values['idempotency_key'].encode('utf-8')).hexdigest()
    records = {}
    for index, row in enumerate(rows):
        row = {**row, 'fecha_trabajo': values.get('fecha_trabajo')}
        try:
            if row.get('hora_inicio') or row.get('hora_fin'):
                interval = register_interval({**row, 'idempotency_key': f"{child_key}_{index}"}, actor_id=actor_id)
                created = [db.session.get(RegistroTareoProduccion, share.registro_id) for share in interval.imputaciones if share.activo]
            else:
                if row.get('packing_list_id') or row.get('estructura_ids'):
                    raise ProductionLaborError('Para vincular Alcance o un lote, completa el horario del tramo.')
                Labor._person(row['personal_id'])
                created = Labor._register_day_hours(row, actor_id=actor_id)
        except ProductionLaborError as exc:
            raise ProductionLaborError(f'Fila {index + 1}: {exc}', code=exc.code) from exc
        # Los nuevos registros necesitan su identidad antes de deduplicarlos;
        # None no distingue dos personas ni jornal de horas suplementarias.
        db.session.flush()
        records.update({record.id: record for record in created})
    finish_operation(operation, list(records.values()))
    return list(records.values())
