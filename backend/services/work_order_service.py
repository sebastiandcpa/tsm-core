"""Single implementation of the Work Order (OT) create/update domain rules.

Both the historical ``POST /catalogo-ot/guardar`` endpoint and the versioned
REST endpoints (``POST /api/v1/orders``, ``PATCH /api/v1/orders/<id>``) route
through this module, so the validation, the duplicate rule and the optimistic
concurrency semantics exist exactly once.

``catalogo_ot`` is structurally frozen: this service only reads and writes the
columns that already exist.
"""

import re
from datetime import date

from db_config import db
from models.catalogo_ot import CatalogoOT


ALLOWED_OT_STATES = {'En Proceso', 'No Empezado', 'Terminado'}
OT_CODE_PATTERN = re.compile('^[A-Z0-9][A-Z0-9._/-]{2,49}$')


class WorkOrderValidationError(ValueError):
    """Payload rejected by the domain rules (HTTP 400)."""


class WorkOrderNotFound(LookupError):
    """The requested OT does not exist or is archived (HTTP 404)."""


class WorkOrderConflict(Exception):
    """Business conflict such as a duplicate code or a stale version (409)."""

    def __init__(self, code, message, *, current_version=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.current_version = current_version


def clean_text(value, field_name, *, required=False, max_length=255):
    if value is None:
        value = ''
    if not isinstance(value, str):
        raise WorkOrderValidationError(f'{field_name} debe ser texto.')
    value = value.strip()
    if required and not value:
        raise WorkOrderValidationError(f'{field_name} es obligatorio.')
    if len(value) > max_length:
        raise WorkOrderValidationError(
            f'{field_name} no puede superar {max_length} caracteres.'
        )
    return value


def _required_date(raw, field_name, message):
    value = clean_text(raw, field_name, required=True, max_length=10)
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise WorkOrderValidationError(message) from exc


def validate_work_order_payload(data, *, mode):
    """Normalize and validate a create/edit payload.

    ``mode`` is supplied by the caller rather than read from the body, so the
    REST verb (POST/PATCH) is authoritative for the new endpoints while the
    legacy endpoint keeps deriving it from ``modo``.
    """
    if mode not in {'create', 'edit'}:
        raise WorkOrderValidationError('El modo debe ser create o edit.')
    if not isinstance(data, dict):
        raise WorkOrderValidationError(
            'El cuerpo JSON es obligatorio y debe ser un objeto.'
        )

    ot_code = clean_text(
        data.get('ot'), 'El código de OT', required=True, max_length=50
    ).upper()
    if not OT_CODE_PATTERN.fullmatch(ot_code):
        raise WorkOrderValidationError(
            'El código de OT solo admite letras, números, punto, guion, '
            'guion bajo o barra.'
        )
    cliente = clean_text(
        data.get('cliente'), 'El cliente', required=True, max_length=100
    )
    descripcion = clean_text(
        data.get('descripcion'), 'La descripción', max_length=5000
    )
    fecha_iniciado = _required_date(
        data.get('fecha_iniciado'), 'La fecha de inicio',
        'La fecha de inicio debe tener formato AAAA-MM-DD y ser válida.',
    )
    fecha_termino = _required_date(
        data.get('fecha_termino'), 'La fecha de término',
        'La fecha de término debe tener formato AAAA-MM-DD y ser válida.',
    )
    if fecha_termino < fecha_iniciado:
        raise WorkOrderValidationError(
            'La fecha de término no puede ser anterior a la fecha de inicio.'
        )
    estado = clean_text(
        data.get('estado'), 'El estado', required=True, max_length=30
    )
    if estado not in ALLOWED_OT_STATES:
        raise WorkOrderValidationError('El estado indicado no está permitido.')

    expected_version = None
    if mode == 'edit':
        raw_version = data.get('expected_version')
        if isinstance(raw_version, bool):
            raw_version = None
        try:
            expected_version = int(raw_version)
        except (TypeError, ValueError):
            raise WorkOrderValidationError(
                'Actualiza el catálogo antes de editar esta OT.'
            ) from None
        if expected_version < 1:
            raise WorkOrderValidationError('La versión de la OT no es válida.')

    return {
        'modo': mode,
        'ot': ot_code,
        'cliente': cliente,
        'fecha_iniciado': fecha_iniciado,
        'fecha_termino': fecha_termino,
        'descripcion': descripcion,
        'estado': estado,
        'expected_version': expected_version,
    }


def create_work_order(payload):
    """Create an OT, rejecting a duplicate code before touching the session."""
    if CatalogoOT.query.filter_by(ot=payload['ot']).first():
        raise WorkOrderConflict(
            'ORDER_CODE_EXISTS', 'Ya existe una OT con ese código.'
        )
    order = CatalogoOT(
        ot=payload['ot'],
        cliente=payload['cliente'],
        fecha_iniciado=payload['fecha_iniciado'],
        fecha_termino=payload['fecha_termino'],
        descripcion=payload['descripcion'],
        estado=payload['estado'],
    )
    db.session.add(order)
    return order


def lock_work_order_by_code(ot_code):
    return (
        CatalogoOT.query
        .filter_by(ot=ot_code, archivado=False)
        .with_for_update()
        .first()
    )


def lock_work_order_by_id(order_id):
    order = db.session.get(CatalogoOT, order_id, with_for_update=True)
    return None if order is None or order.archivado else order


def apply_work_order_update(order, payload):
    """Apply an edit under optimistic concurrency on ``catalogo_ot.version``.

    A stale ``expected_version`` never overwrites a concurrent edit: it raises
    and reports the version the caller must reload.
    """
    if order is None:
        raise WorkOrderNotFound('La OT especificada no existe.')
    current_version = int(order.version or 1)
    if current_version != payload['expected_version']:
        raise WorkOrderConflict(
            'ORDER_VERSION_CONFLICT',
            'Otra persona modificó esta OT. Actualiza la página antes de guardar.',
            current_version=current_version,
        )
    # The OT code identifies the order and is never rewritten by an edit.
    order.cliente = payload['cliente']
    order.fecha_iniciado = payload['fecha_iniciado']
    order.fecha_termino = payload['fecha_termino']
    order.descripcion = payload['descripcion']
    order.estado = payload['estado']
    order.incrementar_version()
    return order
