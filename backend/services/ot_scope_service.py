"""Alcance operativo de una OT: preparación, aclaraciones, estructuras y sites.

Es la fase 1 del reajuste de Producción
(``docs/product/FLUJO_PROPUESTO_PRODUCCION_SUBOTS_SITES_REVISIONES_ENTREGAS.md``).
Las reglas que sostiene:

* **El documento no se corrige por inferencia.** La cantidad de la Sub-OT o del
  origen se conserva; la cantidad operativa se confirma aparte, con unidad,
  motivo y referencia, y cada confirmación deja una aclaración append-only con
  lo que el documento decía en ese momento.
* **Una estructura es una identidad**, no una fila de texto. Su ``id`` no cambia
  al cambiar el código, el diseño o el site, y un código no se repite dentro de
  la OT, ni siquiera el de una estructura retirada.
* **Un alcance confirmado limita las estructuras**: no se identifican más
  unidades de las confirmadas, ni se confirma menos de las que ya existen.
* **Cambiar el site no duplica nada**: se actualiza el destino vigente y se
  agrega una fila al historial. Reasignar un destino exige motivo.
* **El ciclo de vida manda.** Una OT archivada, cerrada o cancelada no admite
  cambios de alcance; una OT con producción completada no admite ampliarlo
  (nuevas preparaciones, estructuras o confirmaciones) sin reapertura.

Nada aquí toca la matriz de producción, el Packing List, el avance, el tareo
ni el estado de la OT. Nada hace commit: el llamador es dueño de la
transacción. El orden de bloqueo es OT → alcance → estructuras.
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

from sqlalchemy import func

from db_config import db
from models.alcance_ot import (
    GRANULARIDADES,
    OTAlcance,
    OTAlcanceAclaracion,
    OTEstructura,
    OTEstructuraSite,
    OTEstructuraTipo,
    PLCoberturaEstructura,
    ESTRUCTURA_TIPO,
    Site,
    set_structure_type,
    structure_types,
)
from models.catalogo_ot import OTOrigen, OTSubOTEstado, utc_now
from services import audit_trail
from services.production_lifecycle import lifecycle_state, lock_order
from utils.schema_capabilities import get_schema_capabilities


SCHEMA_REVISION = '20260928_0073'
#: Estructuras que se pueden crear o reasignar en una sola operación.
MAX_LOTE = 500
#: Unidades que puede confirmar un alcance por estructuras. Es un tope contra
#: errores de tipeo (2000 en lugar de 20), no una regla del negocio.
MAX_ESTRUCTURAS_ALCANCE = 5000
MAX_MOTIVO = 2000
MAX_NOMBRE = 160

#: Estados en que la OT no admite ningún cambio de alcance.
ESTADOS_BLOQUEADOS = frozenset({'CERRADA', 'CANCELADA'})
#: Además de los anteriores, estados en que no se admite ampliarlo.
ESTADOS_SIN_AMPLIACION = ESTADOS_BLOQUEADOS | {'COMPLETADA'}

_CODIGO = re.compile(r'^[A-Z0-9][A-Z0-9 ._/\-]*$')


class ScopeError(ValueError):
    """Una operación de alcance que no se puede aceptar tal como llegó."""

    def __init__(self, code, message, status=422, *, current_version=None, details=None):
        super().__init__(message)
        self.code = code
        self.status = status
        self.current_version = current_version
        self.details = details or {}


class ScopeSchemaError(ScopeError):
    def __init__(self):
        super().__init__(
            'SCHEMA_REQUIRED',
            f'El alcance operativo requiere la revisión {SCHEMA_REVISION} '
            'de la base de datos.',
            409,
        )


def require_schema():
    if not get_schema_capabilities().supports_ot_scope:
        raise ScopeSchemaError()


# --- normalización -----------------------------------------------------------

def _actor(actor):
    actor_id = getattr(actor, 'id', None)
    nombre = getattr(actor, 'nombre', None)
    return actor_id, (str(nombre)[:MAX_NOMBRE] if nombre else None)


def _texto(valor, etiqueta, maximo, *, requerido=False):
    if valor is None:
        limpio = ''
    elif isinstance(valor, str):
        limpio = re.sub(r'\s+', ' ', valor).strip()
    else:
        raise ScopeError('INVALID_SCOPE', f'{etiqueta} debe ser texto.')
    if not limpio:
        if requerido:
            raise ScopeError('INVALID_SCOPE', f'{etiqueta} es obligatorio.')
        return None
    if len(limpio) > maximo:
        raise ScopeError(
            'INVALID_SCOPE', f'{etiqueta} admite hasta {maximo} caracteres.',
        )
    return limpio


def _motivo(valor, *, requerido=True, etiqueta='El motivo'):
    if valor is not None and not isinstance(valor, str):
        raise ScopeError('INVALID_SCOPE', f'{etiqueta} debe ser texto.')
    limpio = (valor or '').strip()
    if not limpio:
        if requerido:
            raise ScopeError('REASON_REQUIRED', f'{etiqueta} es obligatorio.')
        return None
    if len(limpio) > MAX_MOTIVO:
        raise ScopeError(
            'INVALID_SCOPE', f'{etiqueta} admite hasta {MAX_MOTIVO} caracteres.',
        )
    return limpio


def _entero(valor, etiqueta, *, minimo=None, maximo=None, requerido=True):
    if valor in (None, ''):
        if requerido:
            raise ScopeError('INVALID_SCOPE', f'{etiqueta} es obligatorio.')
        return None
    if isinstance(valor, bool):
        raise ScopeError('INVALID_SCOPE', f'{etiqueta} debe ser un número entero.')
    try:
        numero = int(str(valor).strip())
    except ValueError:
        raise ScopeError(
            'INVALID_SCOPE', f'{etiqueta} debe ser un número entero.',
        ) from None
    if minimo is not None and numero < minimo:
        raise ScopeError('INVALID_SCOPE', f'{etiqueta} debe ser al menos {minimo}.')
    if maximo is not None and numero > maximo:
        raise ScopeError('INVALID_SCOPE', f'{etiqueta} admite hasta {maximo}.')
    return numero


def _cantidad(valor, *, granularidad):
    if valor in (None, '') or isinstance(valor, bool):
        raise ScopeError('INVALID_SCOPE', 'La cantidad confirmada es obligatoria.')
    try:
        numero = Decimal(str(valor).strip())
    except (InvalidOperation, ValueError):
        raise ScopeError(
            'INVALID_SCOPE', 'La cantidad confirmada debe ser un número.',
        ) from None
    if not numero.is_finite() or numero <= 0 or numero >= Decimal('100000000000'):
        raise ScopeError(
            'INVALID_SCOPE', 'La cantidad confirmada debe ser mayor que cero.',
        )
    if granularidad == 'ESTRUCTURAS':
        if numero != numero.to_integral_value():
            raise ScopeError(
                'INVALID_SCOPE',
                'Un alcance por estructuras se confirma en unidades enteras.',
            )
        if numero > MAX_ESTRUCTURAS_ALCANCE:
            raise ScopeError(
                'INVALID_SCOPE',
                f'Un alcance por estructuras admite hasta {MAX_ESTRUCTURAS_ALCANCE} unidades.',
            )
    return numero.quantize(Decimal('0.001'))


def _unidad(valor):
    limpio = _texto(valor, 'La unidad', 20, requerido=True)
    return limpio.upper()


def normalize_code(valor, etiqueta='El código'):
    """Código interno de estructura: mayúsculas, sin espacios sobrantes."""
    limpio = _texto(valor, etiqueta, 40, requerido=True).upper()
    if not _CODIGO.match(limpio):
        raise ScopeError(
            'INVALID_STRUCTURE_CODE',
            f'{etiqueta} «{limpio}» sólo admite letras, números, espacios y . _ / -',
        )
    return limpio


def _version(valor, etiqueta='La versión esperada'):
    return _entero(valor, etiqueta, minimo=1)


def _check_version(row, expected, recurso):
    if int(row.version or 1) != expected:
        raise ScopeError(
            'VERSION_CONFLICT',
            f'{recurso} cambió mientras la editabas. Recarga y vuelve a intentarlo.',
            409,
            current_version=int(row.version or 1),
        )


# --- carga y bloqueo -----------------------------------------------------------

def _lock_order(order_id, *, ampliar):
    """Bloquea la OT y comprueba que su ciclo de vida admite el cambio."""
    order = lock_order(order_id)
    if order is None:
        raise ScopeError('ORDER_NOT_FOUND', 'La OT no existe.', 404)
    if order.archivado:
        raise ScopeError('ORDER_ARCHIVED', 'La OT está archivada.', 409)
    estado = lifecycle_state(order_id)
    if estado in ESTADOS_BLOQUEADOS:
        raise ScopeError(
            'ORDER_CLOSED',
            'La OT está cerrada o cancelada: su alcance no se modifica.',
            409,
        )
    if ampliar and estado in ESTADOS_SIN_AMPLIACION:
        raise ScopeError(
            'ORDER_COMPLETED',
            'La producción de la OT está completada. Ampliar su alcance exige '
            'reabrirla primero.',
            409,
        )
    return order


def _alcance(order_id, alcance_id, *, lock=True):
    query = OTAlcance.query.filter_by(id=alcance_id, ot_id=order_id)
    if lock:
        query = query.with_for_update()
    alcance = query.one_or_none()
    if alcance is None:
        raise ScopeError('SCOPE_NOT_FOUND', 'El alcance no existe en esta OT.', 404)
    return alcance


def _alcance_vivo(order_id, alcance_id):
    alcance = _alcance(order_id, alcance_id)
    if alcance.estado == 'RETIRADO':
        raise ScopeError('SCOPE_RETIRED', 'El alcance está retirado.', 409)
    return alcance


def _estructura(order_id, estructura_id):
    estructura = (
        OTEstructura.query.filter_by(id=estructura_id, ot_id=order_id)
        .with_for_update().one_or_none()
    )
    if estructura is None:
        raise ScopeError(
            'STRUCTURE_NOT_FOUND', 'La estructura no existe en esta OT.', 404,
        )
    return estructura


def _estructuras_activas(alcance_id):
    # count(id) y no Query.count(): éste envuelve todas las columnas mapeadas,
    # incluida ``tipo_id``, que una base en 0073 todavía no tiene.
    return db.session.query(func.count(OTEstructura.id)).filter(
        OTEstructura.alcance_id == alcance_id, OTEstructura.estado == 'ACTIVA',
    ).scalar()


def _site_activo(site_id):
    site_id = _entero(site_id, 'El site', minimo=1)
    site = db.session.get(Site, site_id)
    if site is None or not site.activo:
        raise ScopeError('SITE_NOT_FOUND', 'El site no existe o está inactivo.', 404)
    return site


def _documental(alcance):
    """Lo que dice el documento sobre este alcance: cantidad y texto."""
    if alcance.sub_ot_id is not None:
        sub_ot = db.session.get(OTSubOTEstado, alcance.sub_ot_id)
        if sub_ot is None:
            return None, None
        partes = [parte for parte in (sub_ot.numero, sub_ot.descripcion) if parte]
        return sub_ot.cantidad, (' · '.join(partes)[:1000] or None)
    if not get_schema_capabilities().supports_ot_documento_origen:
        return None, None
    origin = db.session.get(OTOrigen, alcance.ot_id)
    if origin is None:
        return None, None
    return origin.cantidad, ((origin.suministro or '')[:1000] or None)


def _snapshot(alcance):
    return {
        'granularidad': alcance.granularidad,
        'descripcion': alcance.descripcion,
        'unidad': alcance.unidad,
        'cantidad_confirmada': alcance.cantidad_confirmada,
        'estado': alcance.estado,
    }


# --- alcance -------------------------------------------------------------------

def create_scope_item(order_id, data, *, actor):
    """Prepara la fabricación de una Sub-OT, o de la OT si no tiene Sub-OT.

    Nace en BORRADOR: prepararla no confirma ninguna cantidad.
    """
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos del alcance deben ser un objeto.')
    order = _lock_order(order_id, ampliar=True)

    granularidad = str(data.get('granularidad') or '').strip().upper()
    if granularidad not in GRANULARIDADES:
        raise ScopeError(
            'INVALID_SCOPE',
            'Elige si el alcance se identifica por estructuras o por cantidades.',
        )
    sub_ot_id = _entero(data.get('sub_ot_id'), 'La Sub-OT', minimo=1, requerido=False)
    if sub_ot_id is not None:
        sub_ot = db.session.get(OTSubOTEstado, sub_ot_id)
        if sub_ot is None or sub_ot.ot_id != order.item:
            raise ScopeError('SUB_OT_NOT_FOUND', 'La Sub-OT no pertenece a esta OT.', 404)
        if sub_ot.estado != 'VIGENTE':
            raise ScopeError(
                'SUB_OT_RETIRED',
                'La Sub-OT está retirada del documento; no se prepara alcance nuevo sobre ella.',
                409,
            )

    actor_id, actor_nombre = _actor(actor)
    alcance = OTAlcance(
        ot_id=order.item,
        sub_ot_id=sub_ot_id,
        granularidad=granularidad,
        descripcion=_texto(data.get('descripcion'), 'La descripción', 500),
        unidad=_unidad(data.get('unidad')),
        estado='BORRADOR',
        version=1,
        creado_por_id=actor_id,
        creado_por_nombre=actor_nombre,
    )
    db.session.add(alcance)
    db.session.flush()
    audit_trail.record(
        'OT_ALCANCE_PREPARADO',
        entidad_tipo='ot_alcance',
        entidad_id=alcance.id,
        ot_id=order.item,
        despues=_snapshot(alcance),
        actor=actor,
        metadata={'sub_ot_id': sub_ot_id},
    )
    return alcance


def update_scope_item(order_id, alcance_id, data, *, actor):
    """Corrige la descripción, y la unidad mientras siga en borrador."""
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos del alcance deben ser un objeto.')
    expected = _version(data.get('expected_version'))
    _lock_order(order_id, ampliar=False)
    alcance = _alcance_vivo(order_id, alcance_id)
    _check_version(alcance, expected, 'El alcance')

    antes = _snapshot(alcance)
    if 'descripcion' in data:
        alcance.descripcion = _texto(data.get('descripcion'), 'La descripción', 500)
    if 'unidad' in data:
        unidad = _unidad(data.get('unidad'))
        if unidad != alcance.unidad and alcance.estado != 'BORRADOR':
            raise ScopeError(
                'UNIT_REQUIRES_CLARIFICATION',
                'La unidad de un alcance confirmado se cambia con una nueva '
                'confirmación, que deja su motivo y referencia.',
                409,
            )
        alcance.unidad = unidad
    despues = _snapshot(alcance)
    if antes != despues:
        alcance.version = int(alcance.version or 1) + 1
        audit_trail.record_change(
            'OT_ALCANCE_MODIFICADO',
            entidad_tipo='ot_alcance',
            entidad_id=alcance.id,
            ot_id=order_id,
            before=antes,
            after=despues,
            actor=actor,
        )
    db.session.flush()
    return alcance


def register_clarification(order_id, alcance_id, data, *, actor):
    """Registra una aclaración y, si se pide, confirma la cantidad operativa.

    Confirmar exige cantidad, motivo y la referencia que respalda la decisión.
    La aclaración conserva lo que decía el documento: el valor documental no
    se sobrescribe nunca.
    """
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos de la aclaración deben ser un objeto.')
    confirmar = data.get('confirmar') is True
    motivo = _motivo(data.get('motivo'))
    referencia = _texto(
        data.get('referencia'), 'La referencia', 300, requerido=confirmar,
    )
    expected = _version(data.get('expected_version')) if confirmar else None

    _lock_order(order_id, ampliar=confirmar)
    alcance = _alcance_vivo(order_id, alcance_id)
    if expected is not None:
        _check_version(alcance, expected, 'El alcance')

    cantidad_documental, texto_documental = _documental(alcance)
    cantidad = unidad = None
    antes = _snapshot(alcance)
    if confirmar:
        cantidad = _cantidad(data.get('cantidad_confirmada'), granularidad=alcance.granularidad)
        unidad = _unidad(data.get('unidad') or alcance.unidad)
        if alcance.granularidad == 'ESTRUCTURAS':
            activas = _estructuras_activas(alcance.id)
            if cantidad < activas:
                raise ScopeError(
                    'SCOPE_BELOW_STRUCTURES',
                    f'Hay {activas} estructuras activas en este alcance; retira '
                    f'las que sobran antes de confirmar {int(cantidad)}.',
                    409,
                    details={'activas': activas, 'solicitada': int(cantidad)},
                )
        actor_id, actor_nombre = _actor(actor)
        alcance.cantidad_confirmada = cantidad
        alcance.unidad = unidad
        alcance.estado = 'CONFIRMADO'
        alcance.confirmado_por_id = actor_id
        alcance.confirmado_por_nombre = actor_nombre
        alcance.fecha_confirmacion = utc_now()
        alcance.version = int(alcance.version or 1) + 1

    actor_id, actor_nombre = _actor(actor)
    aclaracion = OTAlcanceAclaracion(
        ot_id=order_id,
        alcance_id=alcance.id,
        confirma=confirmar,
        cantidad_documental=cantidad_documental,
        texto_documental=texto_documental,
        cantidad_confirmada=cantidad,
        unidad=unidad,
        motivo=motivo,
        referencia=referencia,
        registrada_por_id=actor_id,
        registrada_por_nombre=actor_nombre,
    )
    db.session.add(aclaracion)
    db.session.flush()
    before, after = audit_trail.changed_fields(antes, _snapshot(alcance))
    audit_trail.record(
        'OT_ALCANCE_CONFIRMADO' if confirmar else 'OT_ALCANCE_ACLARADO',
        entidad_tipo='ot_alcance',
        entidad_id=alcance.id,
        ot_id=order_id,
        antes=before,
        despues=after,
        motivo=motivo,
        actor=actor,
        metadata={
            'aclaracion_id': aclaracion.id,
            'referencia': referencia,
            'cantidad_documental': cantidad_documental,
            'texto_documental': texto_documental,
        },
    )
    return aclaracion


def retire_scope_item(order_id, alcance_id, data, *, actor):
    """Retira un alcance sin estructuras activas. No se borra: queda su historia."""
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos deben ser un objeto.')
    expected = _version(data.get('expected_version'))
    motivo = _motivo(data.get('motivo'))
    _lock_order(order_id, ampliar=False)
    alcance = _alcance_vivo(order_id, alcance_id)
    _check_version(alcance, expected, 'El alcance')
    activas = _estructuras_activas(alcance.id)
    if activas:
        raise ScopeError(
            'SCOPE_HAS_STRUCTURES',
            f'El alcance tiene {activas} estructuras activas. Retíralas primero.',
            409,
            details={'activas': activas},
        )
    antes = _snapshot(alcance)
    alcance.estado = 'RETIRADO'
    alcance.fecha_retiro = utc_now()
    alcance.motivo_retiro = motivo
    alcance.version = int(alcance.version or 1) + 1
    db.session.flush()
    before, after = audit_trail.changed_fields(antes, _snapshot(alcance))
    audit_trail.record(
        'OT_ALCANCE_RETIRADO',
        entidad_tipo='ot_alcance',
        entidad_id=alcance.id,
        ot_id=order_id,
        antes=before,
        despues=after,
        motivo=motivo,
        actor=actor,
    )
    return alcance


# --- estructuras ----------------------------------------------------------------

def _codigos_solicitados(data):
    """Los códigos pedidos: una lista explícita o una serie prefijo + número."""
    if data.get('codigos') is not None:
        codigos = data.get('codigos')
        if not isinstance(codigos, list) or not codigos:
            raise ScopeError('INVALID_SCOPE', 'Indica al menos un código.')
        if len(codigos) > MAX_LOTE:
            raise ScopeError('INVALID_SCOPE', f'Se admiten hasta {MAX_LOTE} estructuras por operación.')
        resultado = [normalize_code(codigo) for codigo in codigos]
    else:
        prefijo = _texto(data.get('prefijo'), 'El prefijo', 30, requerido=True).upper()
        inicio = _entero(data.get('inicio', 1), 'El número inicial', minimo=0, maximo=999999)
        cantidad = _entero(data.get('cantidad'), 'La cantidad de estructuras', minimo=1, maximo=MAX_LOTE)
        digitos = _entero(data.get('digitos', 2), 'Los dígitos', minimo=1, maximo=6)
        # Una serie no cambia de ancho a mitad de camino: T099, T100.
        ancho = max(digitos, len(str(inicio + cantidad - 1)))
        resultado = [
            normalize_code(f'{prefijo}{numero:0{ancho}d}')
            for numero in range(inicio, inicio + cantidad)
        ]
    repetidos = sorted({codigo for codigo in resultado if resultado.count(codigo) > 1})
    if repetidos:
        raise ScopeError(
            'DUPLICATE_STRUCTURE_CODE',
            'Hay códigos repetidos en la lista: ' + ', '.join(repetidos[:10]),
            details={'codigos': repetidos},
        )
    return resultado


def create_structures(order_id, alcance_id, data, *, actor, dry_run=False):
    """Crea estructuras en lote bajo un alcance por estructuras.

    Con ``dry_run`` sólo valida y devuelve la vista previa: nada se escribe.
    """
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos deben ser un objeto.')
    order = _lock_order(order_id, ampliar=True)
    alcance = _alcance_vivo(order_id, alcance_id)
    if alcance.granularidad != 'ESTRUCTURAS':
        raise ScopeError(
            'SCOPE_NOT_STRUCTURED',
            'Este alcance se lleva por cantidades: no identifica estructuras.',
            409,
        )
    codigos = _codigos_solicitados(data)
    tipo_diseno = _texto(data.get('tipo_diseno'), 'El tipo o diseño', 120)
    site = _site_activo(data.get('site_id')) if data.get('site_id') not in (None, '') else None
    tipo = (
        _tipo(order.item, data.get('tipo_id'))
        if data.get('tipo_id') not in (None, '') else None
    )

    existentes = {
        codigo for (codigo,) in db.session.query(OTEstructura.codigo)
        .filter(OTEstructura.ot_id == order.item)
    }
    ocupados = [codigo for codigo in codigos if codigo in existentes]
    if ocupados:
        raise ScopeError(
            'STRUCTURE_CODE_EXISTS',
            'Estos códigos ya existen en la OT: ' + ', '.join(ocupados[:10]),
            409,
            details={'codigos': ocupados},
        )
    activas = _estructuras_activas(alcance.id)
    confirmada = (
        int(alcance.cantidad_confirmada)
        if alcance.estado == 'CONFIRMADO' and alcance.cantidad_confirmada is not None
        else None
    )
    if confirmada is not None and activas + len(codigos) > confirmada:
        raise ScopeError(
            'SCOPE_EXCEEDED',
            f'El alcance confirmado es de {confirmada} {alcance.unidad}; ya hay '
            f'{activas} estructuras activas y se piden {len(codigos)}. Registra '
            'primero una nueva confirmación si el alcance cambió.',
            409,
            details={'confirmada': confirmada, 'activas': activas, 'solicitadas': len(codigos)},
        )
    preview = {
        'codigos': codigos,
        'total': len(codigos),
        'activas_antes': activas,
        'activas_despues': activas + len(codigos),
        'cantidad_confirmada': confirmada,
        'tipo_diseno': tipo_diseno,
        'site': site.to_dict() if site is not None else None,
        'tipo': tipo.to_dict() if tipo is not None else None,
    }
    if dry_run:
        return preview

    actor_id, actor_nombre = _actor(actor)
    creadas = []
    for codigo in codigos:
        estructura = OTEstructura(
            ot_id=order.item,
            alcance_id=alcance.id,
            codigo=codigo,
            tipo_diseno=tipo_diseno,
            site_id=site.id if site is not None else None,
            estado='ACTIVA',
            version=1,
            creado_por_id=actor_id,
            creado_por_nombre=actor_nombre,
        )
        db.session.add(estructura)
        creadas.append(estructura)
    db.session.flush()
    if tipo is not None:
        set_structure_type([e.id for e in creadas], tipo.id)
    if site is not None:
        for estructura in creadas:
            db.session.add(OTEstructuraSite(
                ot_id=order.item,
                estructura_id=estructura.id,
                site_anterior_id=None,
                site_nuevo_id=site.id,
                motivo=None,
                registrado_por_id=actor_id,
                registrado_por_nombre=actor_nombre,
            ))
        db.session.flush()
    audit_trail.record(
        'OT_ESTRUCTURAS_CREADAS',
        entidad_tipo='ot_alcance',
        entidad_id=alcance.id,
        ot_id=order.item,
        despues={'codigos': codigos},
        actor=actor,
        metadata={
            'estructura_ids': [estructura.id for estructura in creadas],
            'tipo_diseno': tipo_diseno,
            'site_id': site.id if site is not None else None,
            'tipo_id': tipo.id if tipo is not None else None,
        },
    )
    preview['ids'] = [estructura.id for estructura in creadas]
    return preview


def update_structure(order_id, estructura_id, data, *, actor):
    """Corrige código, código del cliente o diseño. La identidad no cambia."""
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos deben ser un objeto.')
    expected = _version(data.get('expected_version'))
    _lock_order(order_id, ampliar=False)
    estructura = _estructura(order_id, estructura_id)
    _check_version(estructura, expected, 'La estructura')
    if estructura.estado != 'ACTIVA':
        raise ScopeError('STRUCTURE_RETIRED', 'La estructura está retirada.', 409)

    antes = {
        'alcance_id': estructura.alcance_id,
        'codigo': estructura.codigo,
        'codigo_cliente': estructura.codigo_cliente,
        'tipo_diseno': estructura.tipo_diseno,
    }
    if 'alcance_id' in data and data['alcance_id'] != estructura.alcance_id:
        destino = _alcance_vivo(order_id, _entero(data['alcance_id'], 'El alcance', minimo=1))
        _check_version(destino, _version(data.get('expected_alcance_version')), 'El alcance de destino')
        if destino.granularidad != 'ESTRUCTURAS':
            raise ScopeError('SCOPE_NOT_STRUCTURED', 'Selecciona una Sub-OT con alcance por estructuras.', 409)
        motivo = _motivo(data.get('motivo'))
        capabilities = get_schema_capabilities()
        if capabilities.supports_structure_batches:
            from models.alcance_ot import AvanceLoteLinea
            if (PLCoberturaEstructura.query.filter_by(estructura_id=estructura.id).first()
                    or AvanceLoteLinea.query.filter_by(estructura_id=estructura.id).first()):
                raise ScopeError('STRUCTURE_SCOPE_FROZEN', 'La estructura ya está vinculada a un PL o tiene avance. Revisa esos vínculos antes de cambiar su Sub-OT.', 409)
        if capabilities.supports_labor_scope:
            from models.production_labor_intervals import ProductionLaborStructure
            if ProductionLaborStructure.query.filter_by(estructura_id=estructura.id).first():
                raise ScopeError('STRUCTURE_SCOPE_FROZEN', 'La estructura tiene tareo registrado. Su Sub-OT requiere una revisión del historial.', 409)
        if destino.estado == 'CONFIRMADO' and _estructuras_activas(destino.id) >= destino.cantidad_confirmada:
            raise ScopeError('SCOPE_EXCEEDED', 'La Sub-OT de destino ya tiene todas sus estructuras confirmadas.', 409)
        estructura.alcance_id = destino.id
        audit_trail.record('OT_ESTRUCTURA_ALCANCE_CORREGIDO', entidad_tipo='ot_estructura',
            entidad_id=estructura.id, ot_id=order_id, antes={'alcance_id': antes['alcance_id']},
            despues={'alcance_id': destino.id}, motivo=motivo, actor=actor)
    if 'codigo' in data:
        codigo = normalize_code(data.get('codigo'))
        if codigo != estructura.codigo:
            ocupado = OTEstructura.query.filter(
                OTEstructura.ot_id == order_id,
                OTEstructura.codigo == codigo,
                OTEstructura.id != estructura.id,
            ).first()
            if ocupado is not None:
                raise ScopeError(
                    'STRUCTURE_CODE_EXISTS',
                    f'El código {codigo} ya existe en la OT.',
                    409,
                    details={'codigos': [codigo]},
                )
            estructura.codigo = codigo
    if 'codigo_cliente' in data:
        estructura.codigo_cliente = _texto(
            data.get('codigo_cliente'), 'El código del cliente', 80,
        )
    if 'tipo_diseno' in data:
        estructura.tipo_diseno = _texto(data.get('tipo_diseno'), 'El tipo o diseño', 120)
    despues = {
        'alcance_id': estructura.alcance_id,
        'codigo': estructura.codigo,
        'codigo_cliente': estructura.codigo_cliente,
        'tipo_diseno': estructura.tipo_diseno,
    }
    if antes != despues:
        estructura.version = int(estructura.version or 1) + 1
        audit_trail.record_change(
            'OT_ESTRUCTURA_MODIFICADA',
            entidad_tipo='ot_estructura',
            entidad_id=estructura.id,
            ot_id=order_id,
            before=antes,
            after=despues,
            actor=actor,
        )
    db.session.flush()
    return estructura


def assign_site(order_id, data, *, actor):
    """Asigna (o quita) el site de varias estructuras en una sola operación.

    Todas las estructuras deben tener la versión esperada: si una cambió, no
    se aplica ninguna. Quitar o cambiar un destino ya asignado exige motivo;
    la primera asignación no, porque no reemplaza nada.
    """
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos deben ser un objeto.')
    items = data.get('estructuras')
    if not isinstance(items, list) or not items:
        raise ScopeError('INVALID_SCOPE', 'Selecciona al menos una estructura.')
    if len(items) > MAX_LOTE:
        raise ScopeError('INVALID_SCOPE', f'Se admiten hasta {MAX_LOTE} estructuras por operación.')
    esperadas = {}
    for item in items:
        if not isinstance(item, dict):
            raise ScopeError('INVALID_SCOPE', 'Cada estructura debe indicar id y versión.')
        estructura_id = _entero(item.get('id'), 'La estructura', minimo=1)
        if estructura_id in esperadas:
            raise ScopeError('INVALID_SCOPE', 'Una estructura aparece dos veces.')
        esperadas[estructura_id] = _version(item.get('version'))
    motivo = _motivo(data.get('motivo'), requerido=False)
    site = _site_activo(data.get('site_id')) if data.get('site_id') not in (None, '') else None

    _lock_order(order_id, ampliar=False)
    estructuras = (
        OTEstructura.query.filter(
            OTEstructura.ot_id == order_id,
            OTEstructura.id.in_(list(esperadas)),
        )
        .order_by(OTEstructura.id)
        .with_for_update()
        .all()
    )
    if len(estructuras) != len(esperadas):
        raise ScopeError(
            'STRUCTURE_NOT_FOUND', 'Alguna estructura no existe en esta OT.', 404,
        )
    retiradas = [estructura.codigo for estructura in estructuras if estructura.estado != 'ACTIVA']
    if retiradas:
        raise ScopeError(
            'STRUCTURE_RETIRED',
            'Estas estructuras están retiradas: ' + ', '.join(retiradas[:10]),
            409,
        )
    desactualizadas = [
        estructura.codigo for estructura in estructuras
        if int(estructura.version or 1) != esperadas[estructura.id]
    ]
    if desactualizadas:
        raise ScopeError(
            'VERSION_CONFLICT',
            'Estas estructuras cambiaron mientras las editabas: '
            + ', '.join(desactualizadas[:10]) + '. Recarga y vuelve a intentarlo.',
            409,
            details={'codigos': desactualizadas},
        )

    nuevo_id = site.id if site is not None else None
    cambios = [estructura for estructura in estructuras if estructura.site_id != nuevo_id]
    if motivo is None and any(estructura.site_id is not None for estructura in cambios):
        raise ScopeError(
            'REASON_REQUIRED',
            'Cambiar o quitar el site de una estructura que ya tenía destino '
            'exige un motivo.',
        )

    actor_id, actor_nombre = _actor(actor)
    detalle = []
    for estructura in cambios:
        detalle.append({
            'estructura_id': estructura.id,
            'codigo': estructura.codigo,
            'site_anterior_id': estructura.site_id,
            'site_nuevo_id': nuevo_id,
        })
        db.session.add(OTEstructuraSite(
            ot_id=order_id,
            estructura_id=estructura.id,
            site_anterior_id=estructura.site_id,
            site_nuevo_id=nuevo_id,
            motivo=motivo,
            registrado_por_id=actor_id,
            registrado_por_nombre=actor_nombre,
        ))
        estructura.site_id = nuevo_id
        estructura.version = int(estructura.version or 1) + 1
    db.session.flush()
    if cambios:
        if get_schema_capabilities().supports_structure_batches:
            from models.produccion import PackingList
            from services.packing_scope_service import sync_lot_site
            lot_ids = db.session.query(PLCoberturaEstructura.pl_id).filter(
                PLCoberturaEstructura.estructura_id.in_([row.id for row in cambios]),
            ).distinct()
            for packing in PackingList.query.filter(PackingList.id.in_(lot_ids)).with_for_update():
                previous_site = packing.site
                sync_lot_site(packing)
                if packing.site != previous_site:
                    packing.incrementar_version()
        audit_trail.record(
            'OT_ESTRUCTURA_SITE_ASIGNADO',
            entidad_tipo='ot_estructura',
            entidad_id=cambios[0].id if len(cambios) == 1 else None,
            ot_id=order_id,
            despues={'site_id': nuevo_id},
            motivo=motivo,
            actor=actor,
            metadata={'cambios': detalle},
        )
    return {'actualizadas': len(cambios), 'sin_cambio': len(estructuras) - len(cambios)}


def retire_structure(order_id, estructura_id, data, *, actor):
    """Retira una estructura. Su código queda reservado y su historia intacta."""
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos deben ser un objeto.')
    expected = _version(data.get('expected_version'))
    motivo = _motivo(data.get('motivo'))
    _lock_order(order_id, ampliar=False)
    estructura = _estructura(order_id, estructura_id)
    _check_version(estructura, expected, 'La estructura')
    if estructura.estado != 'ACTIVA':
        raise ScopeError('STRUCTURE_RETIRED', 'La estructura ya está retirada.', 409)
    estructura.estado = 'RETIRADA'
    estructura.fecha_retiro = utc_now()
    estructura.motivo_retiro = motivo
    estructura.version = int(estructura.version or 1) + 1
    db.session.flush()
    audit_trail.record(
        'OT_ESTRUCTURA_RETIRADA',
        entidad_tipo='ot_estructura',
        entidad_id=estructura.id,
        ot_id=order_id,
        antes={'estado': 'ACTIVA'},
        despues={'estado': 'RETIRADA'},
        motivo=motivo,
        actor=actor,
        metadata={'codigo': estructura.codigo, 'alcance_id': estructura.alcance_id},
    )
    return estructura


# --- sites ------------------------------------------------------------------------

def list_sites(*, search='', cliente='', limit=25):
    require_schema()
    query = Site.query.filter(Site.activo.is_(True))
    texto = (search or '').strip()
    if texto:
        patron = f'%{texto.lower()}%'
        query = query.filter(
            func.lower(Site.nombre).like(patron)
            | func.lower(func.coalesce(Site.codigo, '')).like(patron)
            | func.lower(func.coalesce(Site.cliente, '')).like(patron)
        )
    contexto = (cliente or '').strip()
    if contexto:
        query = query.filter(func.lower(func.coalesce(Site.cliente, '')) == contexto.lower())
    limite = max(1, min(int(limit or 25), 100))
    return [site.to_dict() for site in query.order_by(Site.nombre, Site.id).limit(limite)]


def create_site(data, *, actor):
    """Registra un site. Un homónimo exige confirmación explícita."""
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SITE', 'Los datos del site deben ser un objeto.')
    nombre = _texto(data.get('nombre'), 'El nombre del site', 150, requerido=True)
    codigo = _texto(data.get('codigo'), 'El código del site', 60)
    cliente = _texto(data.get('cliente'), 'El cliente', 100)
    referencia = _texto(data.get('referencia'), 'La referencia', 300)

    if codigo is not None:
        existente = Site.query.filter(
            func.lower(func.coalesce(Site.cliente, '')) == (cliente or '').lower(),
            func.lower(Site.codigo) == codigo.lower(),
        ).first()
        if existente is not None:
            raise ScopeError(
                'SITE_CODE_EXISTS',
                f'El site con código {codigo} ya está registrado'
                + (f' para {cliente}.' if cliente else '.'),
                409,
                details={'site': existente.to_dict()},
            )
    if data.get('permitir_homonimo') is not True:
        homonimos = Site.query.filter(
            func.lower(Site.nombre) == nombre.lower(), Site.activo.is_(True),
        ).order_by(Site.id).limit(10).all()
        if homonimos:
            raise ScopeError(
                'SITE_HOMONYM',
                f'Ya existe un site llamado «{nombre}». Usa el existente o '
                'confirma que es otra ubicación.',
                409,
                details={'coincidencias': [site.to_dict() for site in homonimos]},
            )

    actor_id, actor_nombre = _actor(actor)
    site = Site(
        nombre=nombre,
        codigo=codigo,
        cliente=cliente,
        referencia=referencia,
        activo=True,
        version=1,
        creado_por_id=actor_id,
        creado_por_nombre=actor_nombre,
    )
    db.session.add(site)
    db.session.flush()
    audit_trail.record(
        'SITE_REGISTRADO',
        entidad_tipo='site',
        entidad_id=site.id,
        despues=site.to_dict(),
        actor=actor,
    )
    return site


# --- tipos de estructura y plantilla (20260928_0074) ---------------------------

def require_batches_schema():
    if not get_schema_capabilities().supports_structure_batches:
        raise ScopeError(
            'SCHEMA_REQUIRED',
            'Los tipos de estructura requieren la revisión 20260928_0074 de la base de datos.',
            409,
        )


def _tipo(order_id, tipo_id, *, lock=False):
    require_batches_schema()
    tipo_id = _entero(tipo_id, 'El tipo', minimo=1)
    query = OTEstructuraTipo.query.filter_by(id=tipo_id, ot_id=order_id)
    if lock:
        query = query.with_for_update()
    tipo = query.one_or_none()
    if tipo is None:
        raise ScopeError('TYPE_NOT_FOUND', 'El tipo no existe en esta OT.', 404)
    return tipo


def _codigo_tipo(valor):
    limpio = _texto(valor, 'El código del tipo', 20, requerido=True).upper()
    if not _CODIGO.match(limpio):
        raise ScopeError(
            'INVALID_TYPE_CODE',
            f'El código «{limpio}» sólo admite letras, números, espacios y . _ / -',
        )
    return limpio


def create_type(order_id, data, *, actor):
    """Registra un tipo de estructura (estructuras iguales de la OT)."""
    require_schema()
    require_batches_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos del tipo deben ser un objeto.')
    order = _lock_order(order_id, ampliar=False)
    codigo = _codigo_tipo(data.get('codigo'))
    if OTEstructuraTipo.query.filter_by(ot_id=order.item, codigo=codigo).first():
        raise ScopeError('TYPE_CODE_EXISTS', f'El tipo {codigo} ya existe en la OT.', 409)
    actor_id, actor_nombre = _actor(actor)
    tipo = OTEstructuraTipo(
        ot_id=order.item,
        codigo=codigo,
        nombre=_texto(data.get('nombre'), 'El nombre del tipo', 120),
        version=1,
        creado_por_id=actor_id,
        creado_por_nombre=actor_nombre,
    )
    db.session.add(tipo)
    db.session.flush()
    audit_trail.record(
        'OT_TIPO_ESTRUCTURA_REGISTRADO',
        entidad_tipo='ot_estructura_tipo',
        entidad_id=tipo.id,
        ot_id=order.item,
        despues=tipo.to_dict(),
        actor=actor,
    )
    return tipo


def update_type(order_id, tipo_id, data, *, actor):
    """Corrige código o nombre. La plantilla se cambia con :func:`set_type_template`."""
    require_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos del tipo deben ser un objeto.')
    expected = _version(data.get('expected_version'))
    _lock_order(order_id, ampliar=False)
    tipo = _tipo(order_id, tipo_id, lock=True)
    _check_version(tipo, expected, 'El tipo')
    antes = tipo.to_dict()
    if 'codigo' in data:
        codigo = _codigo_tipo(data.get('codigo'))
        otro = OTEstructuraTipo.query.filter(
            OTEstructuraTipo.ot_id == order_id,
            OTEstructuraTipo.codigo == codigo,
            OTEstructuraTipo.id != tipo.id,
        ).first()
        if otro is not None:
            raise ScopeError('TYPE_CODE_EXISTS', f'El tipo {codigo} ya existe en la OT.', 409)
        tipo.codigo = codigo
    if 'nombre' in data:
        tipo.nombre = _texto(data.get('nombre'), 'El nombre del tipo', 120)
    if antes != tipo.to_dict():
        tipo.version = int(tipo.version or 1) + 1
        audit_trail.record_change(
            'OT_TIPO_ESTRUCTURA_MODIFICADO',
            entidad_tipo='ot_estructura_tipo',
            entidad_id=tipo.id,
            ot_id=order_id,
            before=antes,
            after=tipo.to_dict(),
            actor=actor,
        )
    db.session.flush()
    return tipo


def coverage_frozen(pl_id):
    """La cobertura de un PL no cambia en cuanto hay avance atribuido a ella."""
    from models.alcance_ot import AvanceLoteLinea
    from models.produccion import AvanceElementoProceso, ComponenteOT

    return db.session.query(AvanceLoteLinea.id).join(
        AvanceElementoProceso, AvanceLoteLinea.avance_id == AvanceElementoProceso.id,
    ).join(
        ComponenteOT, AvanceElementoProceso.componente_id == ComponenteOT.id,
    ).filter(ComponenteOT.pl_id == pl_id).first() is not None


def _plantilla_propuesta(order_id, pl_id):
    """Estructuras activas de todos los tipos que apuntan a ``pl_id``."""
    tipos = [
        tipo.id for tipo in OTEstructuraTipo.query.filter_by(ot_id=order_id, pl_id=pl_id)
    ]
    if not tipos:
        return []
    return (
        OTEstructura.query.filter(
            OTEstructura.ot_id == order_id,
            OTEstructura.estado == 'ACTIVA',
            ESTRUCTURA_TIPO.in_(tipos),
        )
        .order_by(OTEstructura.codigo).all()
    )


def _cobertura_actual(pl_id):
    return {
        fila.estructura_id for fila in PLCoberturaEstructura.query.filter_by(pl_id=pl_id)
    }


def template_check(pl, estructuras):
    """Qué marcas de fabricación se reparten exacto entre las estructuras."""
    from models.produccion import ComponenteOT

    n = len(estructuras)
    componentes = (
        ComponenteOT.query.filter_by(pl_id=pl.id)
        .filter(func.upper(func.coalesce(ComponenteOT.categoria, 'FABRICACION')) == 'FABRICACION')
        .order_by(ComponenteOT.id).all()
    )
    no_divisibles = [
        {'componente_id': c.id, 'marca': c.marca, 'cantidad': int(c.cantidad or 0)}
        for c in componentes if n and int(c.cantidad or 0) % n
    ]
    return {
        'pl_id': pl.id,
        'pl_nombre': pl.nombre,
        'n': n,
        'estructuras': [{'id': e.id, 'codigo': e.codigo} for e in estructuras],
        'marcas': len(componentes),
        'no_divisibles': no_divisibles[:50],
        'total_no_divisibles': len(no_divisibles),
    }


def set_type_template(order_id, tipo_id, data, *, actor, dry_run=False):
    """Vincula (o desvincula) la plantilla de un tipo y fija la cobertura del PL.

    La cobertura del PL pasa a ser el conjunto de estructuras activas de todos
    los tipos que lo usan. Es la declaración de que las cantidades del PL son
    el total de esas N estructuras, así que la vista previa muestra N y las
    marcas que no se reparten exacto. Con avance ya atribuido la cobertura no
    cambia: eso exige una revisión del PL.
    """
    require_schema()
    require_batches_schema()
    from models.produccion import PackingList

    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos deben ser un objeto.')
    expected = _version(data.get('expected_version'))
    order = _lock_order(order_id, ampliar=False)
    tipo = _tipo(order_id, tipo_id, lock=True)
    _check_version(tipo, expected, 'El tipo')
    pl = None
    if data.get('pl_id') not in (None, ''):
        pl_id = _entero(data.get('pl_id'), 'El Packing List', minimo=1)
        pl = db.session.get(PackingList, pl_id)
        if pl is None or pl.ot_id != order.item or pl.archivado:
            raise ScopeError(
                'PACKING_LIST_NOT_FOUND',
                'El Packing List no existe, está archivado o es de otra OT.',
                404,
            )

    anterior = tipo.pl_id
    nuevo = pl.id if pl is not None else None
    if pl is not None and _cobertura_actual(pl.id) and not OTEstructuraTipo.query.filter_by(pl_id=pl.id).first():
        raise ScopeError('OPERATIONAL_LOT', 'Este PL ya está vinculado como lote a estructuras concretas. Usa otro PL como plantilla compartida.', 409)
    tipo.pl_id = nuevo
    db.session.flush()
    afectados = [pl_id for pl_id in {anterior, nuevo} if pl_id is not None]
    cambios = {}
    for pl_id in afectados:
        propuestas = _plantilla_propuesta(order.item, pl_id)
        actual = _cobertura_actual(pl_id)
        propuesta = {estructura.id for estructura in propuestas}
        if propuesta != actual and coverage_frozen(pl_id):
            raise ScopeError(
                'COVERAGE_FROZEN',
                'El Packing List ya tiene avance por estructuras: su cobertura '
                'no cambia sin una nueva revisión del PL.',
                409,
            )
        cambios[pl_id] = (actual, propuesta, propuestas)

    preview = (
        template_check(pl, cambios[pl.id][2]) if pl is not None else None
    )
    if dry_run:
        return {'tipo': tipo.to_dict(), 'plantilla': preview}

    actor_id, _nombre = _actor(actor)
    for pl_id, (actual, propuesta, _estructuras) in cambios.items():
        for estructura_id in actual - propuesta:
            PLCoberturaEstructura.query.filter_by(
                pl_id=pl_id, estructura_id=estructura_id,
            ).delete(synchronize_session=False)
        for estructura_id in sorted(propuesta - actual):
            db.session.add(PLCoberturaEstructura(
                ot_id=order.item, pl_id=pl_id, estructura_id=estructura_id,
                registrado_por_id=actor_id,
            ))
    if anterior != nuevo:
        tipo.version = int(tipo.version or 1) + 1
    db.session.flush()
    audit_trail.record(
        'OT_PLANTILLA_VINCULADA',
        entidad_tipo='ot_estructura_tipo',
        entidad_id=tipo.id,
        ot_id=order.item,
        antes={'pl_id': anterior},
        despues={'pl_id': nuevo},
        actor=actor,
        metadata={
            'cobertura': {
                str(pl_id): sorted(propuesta) for pl_id, (_a, propuesta, _e) in cambios.items()
            },
            'no_divisibles': preview['total_no_divisibles'] if preview else 0,
        },
    )
    return {'tipo': tipo.to_dict(), 'plantilla': preview}


def assign_type(order_id, data, *, actor):
    """Asigna (o quita) el tipo de varias estructuras de una vez.

    No toca la cobertura de ningún PL: esa sólo cambia al vincular la
    plantilla, que es donde se declara N. La lectura avisa si el tipo y la
    cobertura dejaron de coincidir.
    """
    require_schema()
    require_batches_schema()
    if not isinstance(data, dict):
        raise ScopeError('INVALID_SCOPE', 'Los datos deben ser un objeto.')
    items = data.get('estructuras')
    if not isinstance(items, list) or not items:
        raise ScopeError('INVALID_SCOPE', 'Selecciona al menos una estructura.')
    if len(items) > MAX_LOTE:
        raise ScopeError('INVALID_SCOPE', f'Se admiten hasta {MAX_LOTE} estructuras por operación.')
    esperadas = {}
    for item in items:
        if not isinstance(item, dict):
            raise ScopeError('INVALID_SCOPE', 'Cada estructura debe indicar id y versión.')
        estructura_id = _entero(item.get('id'), 'La estructura', minimo=1)
        if estructura_id in esperadas:
            raise ScopeError('INVALID_SCOPE', 'Una estructura aparece dos veces.')
        esperadas[estructura_id] = _version(item.get('version'))
    _lock_order(order_id, ampliar=False)
    tipo = _tipo(order_id, data.get('tipo_id')) if data.get('tipo_id') not in (None, '') else None
    estructuras = (
        OTEstructura.query.filter(
            OTEstructura.ot_id == order_id, OTEstructura.id.in_(list(esperadas)),
        ).order_by(OTEstructura.id).with_for_update().all()
    )
    if len(estructuras) != len(esperadas):
        raise ScopeError('STRUCTURE_NOT_FOUND', 'Alguna estructura no existe en esta OT.', 404)
    desactualizadas = [
        e.codigo for e in estructuras if int(e.version or 1) != esperadas[e.id]
    ]
    if desactualizadas:
        raise ScopeError(
            'VERSION_CONFLICT',
            'Estas estructuras cambiaron mientras las editabas: '
            + ', '.join(desactualizadas[:10]) + '. Recarga y vuelve a intentarlo.',
            409,
            details={'codigos': desactualizadas},
        )
    retiradas = [e.codigo for e in estructuras if e.estado != 'ACTIVA']
    if retiradas:
        raise ScopeError(
            'STRUCTURE_RETIRED', 'Estas estructuras están retiradas: ' + ', '.join(retiradas[:10]), 409,
        )
    nuevo = tipo.id if tipo is not None else None
    actuales = structure_types(e.id for e in estructuras)
    cambios = [e for e in estructuras if actuales.get(e.id) != nuevo]
    detalle = [
        {'estructura_id': e.id, 'codigo': e.codigo, 'tipo_anterior_id': actuales.get(e.id)}
        for e in cambios
    ]
    for estructura in cambios:
        estructura.version = int(estructura.version or 1) + 1
    db.session.flush()
    if cambios:
        set_structure_type([e.id for e in cambios], nuevo)
    if cambios:
        audit_trail.record(
            'OT_ESTRUCTURA_TIPO_ASIGNADO',
            entidad_tipo='ot_estructura',
            entidad_id=cambios[0].id if len(cambios) == 1 else None,
            ot_id=order_id,
            despues={'tipo_id': nuevo},
            actor=actor,
            metadata={'cambios': detalle},
        )
    return {'actualizadas': len(cambios), 'sin_cambio': len(estructuras) - len(cambios)}
