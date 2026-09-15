"""Dominio de Requerimientos.

Toda la regla de negocio vive aquí: validación, cálculo del estado general y
persistencia. El controlador sólo traduce HTTP.

Dos decisiones explícitas frente a la implementación anterior:

1. Crear y editar son UNA transacción. La versión previa hacía `commit()` por
   registro, así que un fallo a mitad dejaba una cabecera sin detalles o un
   detalle huérfano. Aquí el `commit` lo hace el controlador una sola vez y
   cualquier error revienta antes, con rollback completo.
2. No existe "Aprobado". El estado general se deriva de los detalles y nada
   más; no hay flujo de aprobación en esta versión.
"""

from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from sqlalchemy import func, or_

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.requerimiento import (
    ESTADO_PENDIENTE,
    TIPO_COMPRA,
    TIPO_SERVICIO,
    TIPOS,
    Requerimiento,
    RequerimientoDetalle,
    estado_final_de,
    estados_validos_de,
)
from utils import cost_centers

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 25


class RequirementError(Exception):
    """Fallo de dominio traducible a una respuesta HTTP."""

    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


class RequirementNotFound(RequirementError):
    def __init__(self, message='El requerimiento no existe.'):
        super().__init__('REQUIREMENT_NOT_FOUND', message, 404)


# ---------------------------------------------------------------- validación

def _clean_text(value, field, *, required=False, max_length=None):
    text = (value or '') if isinstance(value, str) else ('' if value is None else str(value))
    text = text.strip()
    if required and not text:
        raise RequirementError(
            'REQUIREMENT_INVALID', f'{field} es obligatorio.',
        )
    if max_length and len(text) > max_length:
        raise RequirementError(
            'REQUIREMENT_INVALID',
            f'{field} admite como máximo {max_length} caracteres.',
        )
    return text or None


def _parse_date(value):
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    text = _clean_text(value, 'La fecha', required=True)
    try:
        return date.fromisoformat(text[:10])
    except ValueError:
        raise RequirementError(
            'REQUIREMENT_INVALID', 'La fecha debe tener formato AAAA-MM-DD.',
        )


def _parse_quantity(value, *, tipo):
    """Cantidad sólo aplica a Compra; en Servicio se ignora."""
    if tipo != TIPO_COMPRA:
        return None
    if value is None or (isinstance(value, str) and not value.strip()):
        raise RequirementError(
            'REQUIREMENT_INVALID', 'La cantidad es obligatoria en un requerimiento de compra.',
        )
    try:
        quantity = Decimal(str(value).strip().replace(',', '.'))
    except (InvalidOperation, ValueError):
        raise RequirementError('REQUIREMENT_INVALID', 'La cantidad debe ser un número.')
    if quantity <= 0:
        raise RequirementError('REQUIREMENT_INVALID', 'La cantidad debe ser mayor que cero.')
    if quantity.as_tuple().exponent < -3:
        raise RequirementError(
            'REQUIREMENT_INVALID', 'La cantidad admite como máximo 3 decimales.',
        )
    if quantity >= Decimal('1000000000'):
        raise RequirementError('REQUIREMENT_INVALID', 'La cantidad es demasiado grande.')
    return quantity


def _parse_tipo(value):
    tipo = _clean_text(value, 'El tipo', required=True).upper()
    if tipo not in TIPOS:
        raise RequirementError(
            'REQUIREMENT_INVALID', 'El tipo debe ser COMPRA o SERVICIO.',
        )
    return tipo


def resolve_reference(value):
    """Resuelve la imputación del requerimiento: OT, centro de costo o nada.

    Devuelve `(order, centro_costo)`, donde como mucho uno de los dos no es
    `None`. El campo es opcional: un valor vacío devuelve `(None, None)`.

    El orden importa. Primero se intenta la OT, porque un número de OT es el
    caso habitual, y sólo si no existe se consulta el catálogo de centros de
    costo. Un código que no es ninguna de las dos cosas se rechaza con un
    mensaje que nombra las dos posibilidades, en vez del antiguo «La OT
    indicada no existe», que mentía cuando el usuario escribía un CCO válido.
    """
    if value in (None, '', 0):
        return None, None

    order = _find_ot(value)
    if order is not None:
        return order, None

    centro = cost_centers.find(value)
    if centro is not None:
        return None, centro[0]

    raise RequirementError(
        'REQUIREMENT_INVALID',
        'No se encontró una OT ni un centro de costo con ese código.',
    )


def _find_ot(value):
    """Acepta el id de `catalogo_ot` o el número de OT. `None` si no existe."""
    if isinstance(value, int) or (isinstance(value, str) and value.isdigit()):
        order = db.session.get(CatalogoOT, int(value))
        if order is not None:
            return order
    return CatalogoOT.query.filter(
        func.lower(CatalogoOT.ot) == str(value).strip().lower()
    ).first()


def reference_from_payload(payload):
    """Valor de imputación que trae la petición.

    Se acepta `ot_id` (id o número, por compatibilidad con los clientes
    anteriores) y `ot`, que es lo que envía la SPA actual. Gana el primero que
    traiga algo: un `ot_id: null` acompañando a un `ot: "CCO-002"` significa
    «sin OT, con centro de costo», no «sin imputación».
    """
    for key in ('ot_id', 'ot'):
        value = payload.get(key)
        if value not in (None, '', 0):
            return value
    return None


def _apply_reference(requerimiento, value):
    """Imputa el requerimiento, dejando la otra columna en NULL.

    Las dos nunca conviven: la base lo impide con un CHECK y aquí se respeta
    en vez de arrastrar la imputación anterior al cambiar de tipo de código.
    """
    order, centro = resolve_reference(value)
    requerimiento.ot_id = order.item if order else None
    requerimiento.centro_costo = centro


def _is_blank_row(payload):
    """Una fila totalmente vacía se descarta en vez de guardarse."""
    keys = ('nombre', 'descripcion', 'cantidad', 'unidad')
    return all(
        payload.get(key) in (None, '') or
        (isinstance(payload.get(key), str) and not payload[key].strip())
        for key in keys
    )


def _apply_detail(detalle, payload, tipo):
    detalle.nombre = _clean_text(
        payload.get('nombre'),
        'El producto' if tipo == TIPO_COMPRA else 'El servicio',
        required=True, max_length=255,
    )
    detalle.descripcion = _clean_text(payload.get('descripcion'), 'La descripción')
    detalle.cantidad = _parse_quantity(payload.get('cantidad'), tipo=tipo)
    detalle.unidad = (
        _clean_text(payload.get('unidad'), 'La unidad', max_length=20)
        if tipo == TIPO_COMPRA else None
    )
    estatus = _clean_text(payload.get('estatus'), 'El estado') or ESTADO_PENDIENTE
    estatus = estatus.upper().replace(' ', '_')
    if estatus not in estados_validos_de(tipo):
        raise RequirementError(
            'REQUIREMENT_INVALID',
            f'El estado «{estatus}» no es válido para un requerimiento de '
            f'{"compra" if tipo == TIPO_COMPRA else "servicio"}.',
        )
    detalle.estatus = estatus
    return detalle


# ------------------------------------------------------------------ escritura

def _assert_unique_number(numero, *, exclude_id=None):
    query = Requerimiento.query.filter(
        func.lower(Requerimiento.numero) == numero.lower()
    )
    if exclude_id is not None:
        query = query.filter(Requerimiento.id != exclude_id)
    if db.session.query(query.exists()).scalar():
        raise RequirementError(
            'REQUIREMENT_NUMBER_TAKEN',
            f'Ya existe un requerimiento con el número {numero}.',
            409,
        )


def create_requirement(payload, current_user):
    """Crea cabecera y detalles. El commit lo hace quien llama, una sola vez."""
    payload = payload if isinstance(payload, dict) else {}
    tipo = _parse_tipo(payload.get('tipo'))
    numero = _clean_text(payload.get('numero'), 'El número', required=True, max_length=50)
    _assert_unique_number(numero)

    requerimiento = Requerimiento(
        numero=numero,
        fecha=_parse_date(payload.get('fecha')),
        tipo=tipo,
        observaciones=_clean_text(payload.get('observaciones'), 'Las observaciones'),
    )
    # `ot` conserva el nombre de la clave por compatibilidad con los clientes
    # existentes, pero ahora transporta la referencia: OT o centro de costo.
    _apply_reference(requerimiento, reference_from_payload(payload))
    _assign_requester(requerimiento, payload, current_user)

    rows = payload.get('detalles')
    rows = rows if isinstance(rows, list) else []
    for row in rows:
        if not isinstance(row, dict) or _is_blank_row(row):
            continue
        requerimiento.detalles.append(_apply_detail(RequerimientoDetalle(), row, tipo))

    db.session.add(requerimiento)
    db.session.flush()
    return requerimiento


def _assign_requester(requerimiento, payload, current_user):
    """Registra la cuenta que crea y el nombre visible del solicitante.

    La cuenta autenticada conserva la trazabilidad del documento. El nombre
    visible puede representar a otra persona o área que hizo la solicitud,
    por lo que no se fuerza a coincidir con el perfil que la registra.
    """
    requested_id = payload.get('solicitante_id')
    if requested_id:
        from models.usuario import Usuario
        user = db.session.get(Usuario, int(requested_id))
        if user is None:
            raise RequirementError(
                'REQUIREMENT_INVALID', 'El solicitante indicado no existe.',
            )
        requerimiento.solicitante_id = user.id
        requerimiento.solicitante_nombre = user.nombre
    if requerimiento.solicitante_id is None and current_user is not None:
        requerimiento.solicitante_id = current_user.id
        requerimiento.solicitante_nombre = current_user.nombre
    requested_name = _clean_text(
        payload.get('solicitante_nombre'), 'El solicitante', max_length=160,
    )
    if requested_name:
        requerimiento.solicitante_nombre = requested_name


def update_requirement(requirement_id, payload, current_user):
    """Actualiza cabecera y sincroniza detalles en una sola transacción.

    Los detalles que llegan con `id` se modifican conservándolo; los que no
    llegan se eliminan; los nuevos se insertan. Nada de esto se confirma aquí:
    si una sola fila falla, el rollback del controlador deshace todo.
    """
    requerimiento = db.session.get(Requerimiento, requirement_id)
    if requerimiento is None:
        raise RequirementNotFound()

    payload = payload if isinstance(payload, dict) else {}
    tipo = _parse_tipo(payload.get('tipo', requerimiento.tipo))

    if 'numero' in payload:
        numero = _clean_text(payload.get('numero'), 'El número', required=True, max_length=50)
        _assert_unique_number(numero, exclude_id=requerimiento.id)
        requerimiento.numero = numero
    if 'fecha' in payload:
        requerimiento.fecha = _parse_date(payload.get('fecha'))
    if 'observaciones' in payload:
        requerimiento.observaciones = _clean_text(
            payload.get('observaciones'), 'Las observaciones',
        )
    if 'ot_id' in payload or 'ot' in payload:
        _apply_reference(requerimiento, reference_from_payload(payload))
    if 'solicitante_id' in payload or 'solicitante_nombre' in payload:
        _assign_requester(requerimiento, payload, current_user)

    # Cambiar de tipo reinterpreta los estados terminales de cada detalle, así
    # que se normalizan al estado final del tipo nuevo.
    tipo_anterior = requerimiento.tipo
    requerimiento.tipo = tipo

    if 'detalles' in payload:
        _sync_details(requerimiento, payload.get('detalles'), tipo)
    elif tipo != tipo_anterior:
        final_anterior = estado_final_de(tipo_anterior)
        final_nuevo = estado_final_de(tipo)
        for detalle in requerimiento.detalles:
            if detalle.estatus == final_anterior:
                detalle.estatus = final_nuevo

    db.session.flush()
    return requerimiento


def _sync_details(requerimiento, rows, tipo):
    rows = rows if isinstance(rows, list) else []
    existentes = {detalle.id: detalle for detalle in requerimiento.detalles}
    conservados = set()

    for row in rows:
        if not isinstance(row, dict):
            continue
        row_id = row.get('id')
        if row_id and int(row_id) in existentes:
            if _is_blank_row(row):
                # Vaciar una fila existente equivale a eliminarla.
                continue
            detalle = existentes[int(row_id)]
            _apply_detail(detalle, row, tipo)
            conservados.add(detalle.id)
            continue
        if _is_blank_row(row):
            continue
        requerimiento.detalles.append(_apply_detail(RequerimientoDetalle(), row, tipo))

    for detalle_id, detalle in existentes.items():
        if detalle_id not in conservados:
            requerimiento.detalles.remove(detalle)


def update_detail_status(requirement_id, detail_id, estatus):
    requerimiento = db.session.get(Requerimiento, requirement_id)
    if requerimiento is None:
        raise RequirementNotFound()
    detalle = next(
        (item for item in requerimiento.detalles if item.id == detail_id), None,
    )
    if detalle is None:
        raise RequirementNotFound('El detalle no existe en este requerimiento.')

    valor = _clean_text(estatus, 'El estado', required=True).upper().replace(' ', '_')
    if valor not in estados_validos_de(requerimiento.tipo):
        raise RequirementError(
            'REQUIREMENT_INVALID',
            f'El estado «{valor}» no es válido para este tipo de requerimiento.',
        )
    detalle.estatus = valor
    db.session.flush()
    return requerimiento


def complete_all_details(requirement_id):
    """Marca todo como Entregado (Compra) o Completado (Servicio)."""
    requerimiento = db.session.get(Requerimiento, requirement_id)
    if requerimiento is None:
        raise RequirementNotFound()
    if not requerimiento.detalles:
        raise RequirementError(
            'REQUIREMENT_EMPTY',
            'El requerimiento no tiene detalles que marcar.',
        )
    final = estado_final_de(requerimiento.tipo)
    for detalle in requerimiento.detalles:
        detalle.estatus = final
    db.session.flush()
    return requerimiento


def delete_requirement(requirement_id):
    requerimiento = db.session.get(Requerimiento, requirement_id)
    if requerimiento is None:
        raise RequirementNotFound()
    db.session.delete(requerimiento)
    db.session.flush()


# ------------------------------------------------------------------- lectura

def get_requirement(requirement_id):
    requerimiento = db.session.get(Requerimiento, requirement_id)
    if requerimiento is None:
        raise RequirementNotFound()
    return requerimiento


def list_requirements(*, q=None, tipo=None, estado=None, fecha_desde=None,
                      fecha_hasta=None, page=1, page_size=DEFAULT_PAGE_SIZE):
    """Listado paginado con búsqueda y filtros.

    El estado general es derivado y no vive en una columna, así que ese filtro
    se aplica en memoria sobre la página pedida. Con el volumen real del módulo
    es holgadamente suficiente y evita denormalizar un valor calculado.
    """
    from models.usuario import Usuario

    query = Requerimiento.query.outerjoin(
        CatalogoOT, Requerimiento.ot_id == CatalogoOT.item,
    ).outerjoin(Usuario, Requerimiento.solicitante_id == Usuario.id)

    if tipo:
        normalizado = str(tipo).strip().upper()
        if normalizado in TIPOS:
            query = query.filter(Requerimiento.tipo == normalizado)

    if q:
        needle = f'%{str(q).strip().lower()}%'
        query = query.outerjoin(
            RequerimientoDetalle,
            RequerimientoDetalle.requerimiento_id == Requerimiento.id,
        ).filter(or_(
            func.lower(Requerimiento.numero).like(needle),
            func.lower(CatalogoOT.ot).like(needle),
            func.lower(Requerimiento.centro_costo).like(needle),
            func.lower(Requerimiento.solicitante_nombre).like(needle),
            func.lower(Usuario.nombre).like(needle),
            func.lower(RequerimientoDetalle.nombre).like(needle),
        )).distinct()

    if fecha_desde:
        query = query.filter(Requerimiento.fecha >= _parse_date(fecha_desde))
    if fecha_hasta:
        query = query.filter(Requerimiento.fecha <= _parse_date(fecha_hasta))

    query = query.order_by(Requerimiento.fecha.desc(), Requerimiento.id.desc())

    page = max(1, int(page or 1))
    page_size = min(MAX_PAGE_SIZE, max(1, int(page_size or DEFAULT_PAGE_SIZE)))

    if estado:
        objetivo = str(estado).strip().upper().replace(' ', '_')
        todos = [item for item in query.all() if item.estado == objetivo]
        total = len(todos)
        inicio = (page - 1) * page_size
        items = todos[inicio:inicio + page_size]
    else:
        total = query.count()
        items = query.limit(page_size).offset((page - 1) * page_size).all()

    total_pages = max(1, -(-total // page_size))
    return items, {
        'page': page,
        'page_size': page_size,
        'total': total,
        'total_pages': total_pages,
    }
