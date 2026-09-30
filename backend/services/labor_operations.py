"""Transactional idempotency; a replay never re-applies accounting changes."""
import hashlib
import json
import re

from db_config import db
from models.production_labor_intervals import ProductionLaborOperation
from utils.schema_capabilities import get_schema_capabilities


def intervals_available():
    return bool(getattr(get_schema_capabilities(), 'supports_labor_intervals', False))


def require_intervals():
    from services.production_labor_service import ProductionLaborError
    if not intervals_available():
        raise ProductionLaborError(
            'Los tramos y la protección de reintentos requieren la revisión 20260930_0076.',
            code='SCHEMA_REQUIRED',
        )


def begin_operation(values, kind, *, actor_id, required=False):
    from services.production_labor_service import ProductionLaborError
    key = values.get('idempotency_key')
    if key is None and not required:
        return None, None
    require_intervals()
    if not isinstance(key, str) or not re.fullmatch(r'[A-Za-z0-9_-]{8,100}', key):
        raise ProductionLaborError('La operación necesita un identificador válido para evitar cargas repetidas.')
    content = {name: value for name, value in values.items() if name != 'idempotency_key'}
    fingerprint = hashlib.sha256(json.dumps(
        [kind, content], ensure_ascii=False, sort_keys=True, separators=(',', ':'),
    ).encode('utf-8')).hexdigest()
    existing = ProductionLaborOperation.query.filter_by(clave=key).with_for_update().first()
    if existing is not None:
        if existing.huella != fingerprint or existing.actor_id != actor_id:
            raise ProductionLaborError('Ese identificador corresponde a otra carga. Revisa el registro antes de guardar.', code='OPERATION_CONFLICT')
        return existing, existing.resultado
    operation = ProductionLaborOperation(clave=key, huella=fingerprint, actor_id=actor_id, resultado={})
    db.session.add(operation)
    db.session.flush()
    return operation, None


def finish_operation(operation, records, *, interval_id=None):
    if operation is not None:
        db.session.flush()
        operation.resultado = {'record_ids': [record.id for record in records], 'interval_id': interval_id}
