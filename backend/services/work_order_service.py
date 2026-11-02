"""Single implementation of the Work Order (OT) create/update domain rules.

Both the historical ``POST /catalogo-ot/guardar`` endpoint and the versioned
REST endpoints (``POST /api/v1/orders``, ``PATCH /api/v1/orders/<id>``) route
through this module, so the validation, the duplicate rule and the optimistic
concurrency semantics exist exactly once.

``catalogo_ot`` is structurally frozen: this service only reads and writes its
existing columns, while mirroring an explicit fabrication-start correction to
the normalized planning record consumed by the Dashboard.
"""

import re
from datetime import date, datetime, timezone

from db_config import db
from models.catalogo_ot import CatalogoOT, OTOrigen, OTPlanificacion
from services import audit_trail
from utils.schema_capabilities import get_schema_capabilities


ALLOWED_OT_STATES = {'En Proceso', 'No Empezado', 'Terminado', 'Despachado', 'Anulado'}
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
    fecha_iniciado = _optional_date(data.get('fecha_iniciado'), 'La fecha de inicio')
    fecha_termino = _optional_date(data.get('fecha_termino'), 'La fecha de término')
    if fecha_iniciado is not None and fecha_termino is not None and fecha_termino < fecha_iniciado:
        raise WorkOrderValidationError(
            'La fecha de término no puede ser anterior a la fecha de inicio.'
        )
    doc_start = _optional_date(data.get('doc_fecha_inicio'), 'El inicio del documento')
    doc_end = _optional_date(data.get('doc_fecha_termino'), 'El término del documento')
    if doc_start and doc_end and doc_end < doc_start:
        raise WorkOrderValidationError('El término del documento no puede preceder a su inicio.')
    estado = clean_text(
        data.get('estado'), 'El estado', required=True, max_length=30
    )
    if estado not in ALLOWED_OT_STATES:
        raise WorkOrderValidationError('El estado indicado no está permitido.')

    expected_version = None
    production_mode = data.get('production_mode')
    if production_mode is not None and (not isinstance(production_mode, str) or production_mode not in {'SIMPLE', 'DETAILED'}):
        raise WorkOrderValidationError('El seguimiento debe ser simple o detallado.')
    if mode == 'edit':
        raw_version = data.get('expected_version')
        if type(raw_version) is not int and not (
            isinstance(raw_version, str) and re.fullmatch(r'[0-9]+', raw_version)
        ):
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
        'production_mode': production_mode,
        'simple_initial': data.get('simple_initial'),
        'ot': ot_code,
        'cliente': cliente,
        'fecha_iniciado': fecha_iniciado,
        'fecha_termino': fecha_termino,
        'descripcion': descripcion,
        'estado': estado,
        'expected_version': expected_version,
        'motivo': clean_text(data.get('motivo'), 'El motivo', max_length=2000),
        'doc_fecha_inicio': doc_start,
        'doc_fecha_termino': doc_end,
        # El formulario «ORDEN DE TRABAJO» trae estos datos y hasta ahora se
        # descartaban enteros. Son opcionales: una OT puede darse de alta antes
        # de tener el documento delante.
        'doc_tipo': clean_text(data.get('doc_tipo'), 'El tipo de documento', max_length=40),
        'doc_numero': clean_text(data.get('doc_numero'), 'El número de documento', max_length=80),
        'doc_fecha_emision': _optional_date(
            data.get('doc_fecha_emision'), 'La fecha de emisión del documento',
        ),
        'area_responsable': clean_text(
            data.get('area_responsable'), 'El área responsable', max_length=60,
        ),
        'lugar_entrega': clean_text(
            data.get('lugar_entrega'), 'El lugar de entrega', max_length=120,
        ),
    }


def _optional_date(raw, field_name):
    value = clean_text(raw, field_name, max_length=10)
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise WorkOrderValidationError(
            f'{field_name} debe tener formato AAAA-MM-DD.'
        ) from None


def _order_snapshot(order):
    return {
        'cliente': order.cliente,
        'fecha_iniciado': order.fecha_iniciado,
        'fecha_termino': order.fecha_termino,
        'descripcion': order.descripcion,
        'estado': order.estado,
    }


def _configured_fabrication_end(order):
    """Término manual, excluyendo la copia documental del flujo anterior."""
    if get_schema_capabilities().supports_ot_planificacion:
        plan = db.session.get(OTPlanificacion, order.item)
        if plan is not None and plan.plan_termino_fabricacion is not None:
            return plan.plan_termino_fabricacion
    if order.fecha_termino is None or not get_schema_capabilities().supports_ot_origen:
        return order.fecha_termino
    origin = db.session.get(OTOrigen, order.item)
    if origin is not None and origin.comp_termino_original == order.fecha_termino:
        return None
    return order.fecha_termino


def _sync_configured_fabrication_dates(order, previous_start, *, previous_end=None, actor=None, reason='', creating=False):
    """Keep configured fabrication dates aligned with the Dashboard plan."""
    if (
        (previous_start == order.fecha_iniciado and previous_end == order.fecha_termino and not creating)
        or not get_schema_capabilities().supports_ot_planificacion
    ):
        return
    plan = OTPlanificacion.query.filter_by(ot_id=order.item).with_for_update().first()
    if plan is None:
        plan = OTPlanificacion(ot_id=order.item)
        db.session.add(plan)
        db.session.flush()
    previous_plan_start = plan.plan_inicio_fabricacion
    previous_plan_end = plan.plan_termino_fabricacion
    plan.plan_inicio_fabricacion = order.fecha_iniciado
    plan.plan_termino_fabricacion = order.fecha_termino
    audit_trail.record_change(
        'OT_PLAN_MODIFICADO',
        entidad_tipo='ot_planificacion',
        entidad_id=order.item,
        ot_id=order.item,
        before={'plan_inicio_fabricacion': previous_plan_start, 'plan_termino_fabricacion': previous_plan_end},
        after={'plan_inicio_fabricacion': order.fecha_iniciado, 'plan_termino_fabricacion': order.fecha_termino},
        motivo=reason or 'Fechas de fabricación configuradas desde la OT.',
        actor=actor,
    )


def create_work_order(payload, *, actor=None):
    """Create an OT, rejecting a duplicate code before touching the session."""
    capabilities = get_schema_capabilities()
    if payload['fecha_iniciado'] is None and capabilities.alembic_revision and not capabilities.supports_optional_fabrication_start:
        raise WorkOrderConflict('OPTIONAL_START_SCHEMA_REQUIRED',
            'Falta actualizar la base de datos para guardar una OT sin inicio de fabricación. No se asignó una fecha automática.')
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
    # Sin esto la OT no tiene ``item`` todavía y el evento nacería huérfano.
    db.session.flush()

    # Crear una OT no dejaba ningún rastro: ni bitácora, ni evento, ni fecha.
    # No había forma de saber cuándo se creó una OT ni quién la creó, y
    # ``catalogo_ot`` está congelada, así que la fecha de creación no puede ser
    # una columna suya. El evento es quien la guarda hasta que exista
    # ``ot_origen``, y seguirá siendo quien guarde el actor después.
    audit_trail.record(
        'OT_CREADA',
        entidad_tipo='catalogo_ot',
        entidad_id=order.item,
        ot_id=order.item,
        actor=actor,
        despues=_order_snapshot(order),
        metadata={'ot': order.ot},
    )
    _record_origin(order, payload, actor=actor)
    _sync_configured_fabrication_dates(order, None, actor=actor, creating=True)
    if payload.get('production_mode') == 'SIMPLE':
        from services.simple_production import create_for_order, SimpleProductionError
        try:
            create_for_order(order, payload.get('simple_initial'), actor)
        except SimpleProductionError as exc:
            raise WorkOrderValidationError(str(exc)) from exc
    return order


def _record_origin(order, payload, *, actor=None):
    """Fija el origen de la OT: cuándo se creó y qué prometió el documento.

    ``comp_termino_original`` se copia aquí una sola vez y no vuelve a tocarse.
    Es la única fecha contra la que se puede medir el cumplimiento frente al
    cliente sin que una reprogramación lo mejore por decreto.
    """
    if not get_schema_capabilities().supports_ot_origen:
        return None
    origin = OTOrigen(
        ot_id=order.item,
        fecha_creacion_ot=datetime.now(timezone.utc).replace(tzinfo=None),
        fecha_creacion_estimada=False,
        doc_tipo=payload.get('doc_tipo') or None,
        doc_numero=payload.get('doc_numero') or None,
        doc_fecha_emision=payload.get('doc_fecha_emision'),
        doc_fecha_inicio=payload.get('doc_fecha_inicio'),
        comp_termino_original=payload.get('doc_fecha_termino'),
        comp_termino_incierto=False,
        area_responsable=payload.get('area_responsable') or None,
        lugar_entrega=payload.get('lugar_entrega') or None,
    )
    db.session.add(origin)
    return origin


def _complete_origin(order, payload, *, actor=None):
    """Rellena lo que falte del documento de origen, sin pisar nada.

    Una OT puede darse de alta antes de tener el documento delante, y sin esto
    ese hueco sería permanente: el origen sólo se escribía en el alta.
    Corregir un valor ya transcrito es otra cosa y necesita su propio camino
    con motivo; aquí sólo se completa lo que está vacío.
    """
    if not get_schema_capabilities().supports_ot_origen:
        return None
    origin = db.session.get(OTOrigen, order.item)
    if origin is None:
        return None
    filled = {}
    for field, source in (('doc_fecha_inicio', 'doc_fecha_inicio'), ('comp_termino_original', 'doc_fecha_termino')):
        if getattr(origin, field) is None and payload.get(source) is not None:
            setattr(origin, field, payload[source])
            filled[field] = payload[source]
    for field in (
        'doc_tipo', 'doc_numero', 'doc_fecha_emision',
        'area_responsable', 'lugar_entrega',
    ):
        incoming = payload.get(field) or None
        if incoming is not None and getattr(origin, field) is None:
            setattr(origin, field, incoming)
            filled[field] = incoming
    if filled:
        audit_trail.record(
            'OT_DOCUMENTO_CORREGIDO',
            entidad_tipo='ot_origen',
            entidad_id=order.item,
            ot_id=order.item,
            motivo=payload.get('motivo') or 'Transcripción del documento de origen.',
            actor=actor,
            despues=filled,
        )
    return origin


def original_commitment(order_id):
    """Compromiso original y si es de fiar, o ``None`` si no se registró."""
    if not get_schema_capabilities().supports_ot_origen:
        return None
    origin = db.session.get(OTOrigen, order_id)
    if origin is None:
        return None
    return {
        'fecha': origin.comp_termino_original,
        'incierto': bool(origin.comp_termino_incierto),
    }


def lock_work_order_by_code(ot_code):
    return (
        CatalogoOT.query
        .filter_by(ot=ot_code, archivado=False)
        .populate_existing()
        .with_for_update()
        .first()
    )


def lock_work_order_by_id(order_id):
    order = db.session.get(CatalogoOT, order_id, with_for_update=True, populate_existing=True)
    return None if order is None or order.archivado else order


def apply_work_order_update(order, payload, *, actor=None, date_reference=None):
    """Apply an edit under optimistic concurrency on ``catalogo_ot.version``.

    A stale ``expected_version`` never overwrites a concurrent edit: it raises
    and reports the version the caller must reload.

    Las fechas de fabricación se pueden corregir sin justificación obligatoria.
    El valor anterior, el nuevo y el autor siempre quedan auditados.
    """
    if order is None:
        raise WorkOrderNotFound('La OT especificada no existe.')
    current_version = int(order.version or 1)
    from services.simple_production import is_simple
    if is_simple(order.item) and payload['estado'] != order.estado:
        raise WorkOrderValidationError('El estado de una OT simple cambia al registrar el trabajo y terminar su fabricación.')
    if payload.get('production_mode') is not None:
        current_mode = 'SIMPLE' if is_simple(order.item) else 'DETAILED'
        if payload['production_mode'] != current_mode:
            raise WorkOrderValidationError('El nivel de seguimiento se elige al crear la OT y conserva su historial.')
    if current_version != payload['expected_version']:
        raise WorkOrderConflict(
            'ORDER_VERSION_CONFLICT',
            'Otra persona modificó esta OT. Actualiza la página antes de guardar.',
            current_version=current_version,
        )
    capabilities = get_schema_capabilities()
    if payload['fecha_iniciado'] is None and capabilities.alembic_revision and not capabilities.supports_optional_fabrication_start:
        raise WorkOrderConflict('OPTIONAL_START_SCHEMA_REQUIRED',
            'Falta actualizar la base de datos para dejar el inicio de fabricación sin fecha.')

    before = _order_snapshot(order)
    previous_fabrication_end = _configured_fabrication_end(order)
    # The OT code identifies the order and is never rewritten by an edit.
    order.cliente = payload['cliente']
    order.fecha_iniciado = payload['fecha_iniciado']
    order.fecha_termino = payload['fecha_termino']
    order.descripcion = payload['descripcion']
    order.estado = payload['estado']
    order.incrementar_version()

    after = _order_snapshot(order)
    _sync_configured_fabrication_dates(
        order,
        before['fecha_iniciado'],
        previous_end=before['fecha_termino'],
        actor=actor,
        reason=payload['motivo'],
    )
    # Estas fechas configuran la fabricación; el compromiso documental se
    # conserva por separado. Una corrección no obliga a justificar un cambio.
    if previous_fabrication_end is not None and previous_fabrication_end != after['fecha_termino']:
        audit_trail.record_change(
            'OT_FABRICACION_FECHAS_CORREGIDAS',
            entidad_tipo='catalogo_ot',
            entidad_id=order.item,
            ot_id=order.item,
            before={'fecha_termino': previous_fabrication_end},
            after={'fecha_termino': after['fecha_termino']},
            motivo=payload['motivo'],
            actor=actor,
            metadata={'documento': date_reference} if date_reference else None,
            bitacora=reprogramming_note(previous_fabrication_end, after['fecha_termino']),
        )
    _complete_origin(order, payload, actor=actor)
    documental = {
        key: value for key, value in before.items() if key != 'fecha_termino'
    }
    audit_trail.record_change(
        'OT_DOCUMENTO_CORREGIDO',
        entidad_tipo='catalogo_ot',
        entidad_id=order.item,
        ot_id=order.item,
        before=documental,
        after={key: after[key] for key in documental},
        motivo=payload['motivo'] or 'Edición de la OT.',
        actor=actor,
    )
    return order


def reprogramming_note(previous, current):
    """Línea legible que sustituye a la que sólo decía el valor nuevo."""
    shown_previous = previous.strftime('%d/%m/%Y') if previous else 'sin fecha'
    shown_current = current.strftime('%d/%m/%Y') if current else 'sin fecha'
    return f'Corrigió el término de fabricación: {shown_previous} → {shown_current}.'
