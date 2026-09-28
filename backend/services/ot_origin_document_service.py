"""El documento de origen de una OT, desde el PDF hasta los datos confirmados.

El flujo tiene dos pasos y nunca uno solo:

1. **Analizar** (:func:`analyze_upload`). Se lee el PDF con
   :mod:`services.ot_document_extractor` y se guarda, junto con la propuesta,
   en ``ot_documento_analisis``. Nada de la OT cambia. El análisis caduca.
2. **Confirmar** (:func:`confirm_origin_document`). Llega lo que la persona
   revisó y corrigió —no la propuesta—, y esos datos estructurados se guardan
   en ``ot_origen``/``ot_sub_ot``. El PDF sólo existió para que el analizador
   extrajera esos datos: no se sube a ningún sitio ni queda relacionado con la
   OT, y el análisis —única copia de sus bytes— se borra. ``documento_id``
   queda en ``None``.

Desde la revisión 20260928_0073 las Sub-OT conservan su identidad al volver a
confirmar: se actualizan por ``id`` o por número exacto, y la que el documento
deja de listar se retira —no se borra— si el alcance operativo la referencia
(:func:`_sync_sub_ot`).

Qué no hace nunca, porque no es documental: cambiar la planificación, las
fechas reales, el avance, el despacho, el estado o la prioridad. El término del
documento vive en ``ot_origen`` y el término real en ``ot_ciclo_vida``; los dos
coexisten. Tampoco toca ``catalogo_ot.cliente``: el cliente documental se
guarda aparte.

Nada hace commit: el llamador es dueño de la transacción.
"""

from __future__ import annotations

import hashlib
import os
import re
import uuid
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

from db_config import db
from models.catalogo_ot import (
    ALCANCE_DOCUMENTAL,
    CatalogoOT,
    OTDocumentoAnalisis,
    OTOrigen,
    OTSubOT,
    OTSubOTEstado,
    utc_now,
)
from services import audit_trail
from services import ot_document_extractor as extractor
from utils.schema_capabilities import get_schema_capabilities

ACCION = 'OT_DOCUMENTO_ORIGEN_CARGADO'
#: Lo que dura un análisis sin confirmar. Suficiente para revisar con calma;
#: no tanto como para que la tabla acumule PDF olvidados.
VIGENCIA = timedelta(hours=6)
MAX_BYTES = max(
    512 * 1024,
    int(os.environ.get('MAX_ORIGIN_DOCUMENT_BYTES', str(10 * 1024 * 1024))),
)
MAX_SUB_OT = 100
MAX_NOMBRE = 160

#: Campos de texto y su longitud máxima en ``ot_origen``.
TEXTOS = {
    'doc_tipo': 40,
    'doc_numero': 80,
    'cliente_documental': 160,
    'ruc_cliente': 20,
    'doc_presupuesto': 60,
    'doc_orden_compra': 80,
    'suministro': 1000,
    'lugar_entrega': 120,
    'area_responsable': 60,
}
FECHAS = ('doc_fecha_emision', 'doc_fecha_inicio', 'doc_fecha_termino')
PESOS = ('peso_acero_kg', 'peso_perneria_kg')
#: El orden en que se muestran y comparan, que es el del documento.
CAMPOS = (
    'doc_tipo', 'doc_numero', 'doc_fecha_emision', 'cliente_documental',
    'ruc_cliente', 'doc_presupuesto', 'doc_orden_compra', 'cantidad',
    'suministro', 'lugar_entrega', 'area_responsable',
    'doc_fecha_inicio', 'doc_fecha_termino',
    'peso_acero_kg', 'peso_perneria_kg',
)
ETIQUETAS = {
    'doc_tipo': 'Tipo de documento',
    'doc_numero': 'Número',
    'doc_fecha_emision': 'Fecha de emisión',
    'cliente_documental': 'Cliente documental',
    'ruc_cliente': 'RUC cliente',
    'doc_presupuesto': 'Número de presupuesto',
    'doc_orden_compra': 'O/C',
    'cantidad': 'Cantidad',
    'suministro': 'Suministro',
    'lugar_entrega': 'Lugar de entrega',
    'area_responsable': 'Área responsable',
    'doc_fecha_inicio': 'Inicio documental',
    'doc_fecha_termino': 'Término documental',
    'peso_acero_kg': 'Peso acero (kg)',
    'peso_perneria_kg': 'Peso pernería (kg)',
}


class OriginDocumentError(ValueError):
    """El documento o sus datos no se pueden aceptar tal como llegaron."""


class OriginDocumentSchemaError(OriginDocumentError):
    """La base todavía no tiene la revisión 20260913_0045."""


class OriginAnalysisExpired(OriginDocumentError):
    """El análisis no existe, caducó o pertenece a otra persona."""


class OriginDocumentStorageError(RuntimeError):
    """Ya no la levanta este módulo: el documento de origen no se almacena en
    ningún sitio externo. Se conserva porque el controlador todavía la
    captura junto a :class:`OriginDocumentError`.
    """

    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def _require_schema():
    if not get_schema_capabilities().supports_ot_documento_origen:
        raise OriginDocumentSchemaError(
            'El documento de origen por PDF requiere la revisión 20260913_0045 '
            'de la base de datos.'
        )


# --- análisis ----------------------------------------------------------------

def _nombre_seguro(filename):
    nombre = Path(str(filename or '')).name.strip()
    nombre = re.sub(r'[\x00-\x1f\\/:*?"<>|]+', '_', nombre)
    if not nombre.lower().endswith('.pdf'):
        raise OriginDocumentError('Sube el documento de origen en PDF.')
    return nombre[-255:]


def _parece_pdf(content):
    return b'%PDF-' in content[:1024]


def purge_expired(now=None):
    """Borra los análisis caducados. Son borradores, nunca datos de la OT."""
    OTDocumentoAnalisis.query.filter(
        OTDocumentoAnalisis.expira_en < (now or utc_now()),
    ).delete(synchronize_session=False)


def _valor_json(valor):
    if isinstance(valor, date):
        return valor.isoformat()
    if isinstance(valor, Decimal):
        return float(valor)
    return valor


def _propuesta(resultado):
    """La extracción con la forma exacta que se confirma después."""
    campos = resultado.campos
    propuesta = {
        nombre: _valor_json(campos[nombre].valor) if nombre in campos else None
        for nombre in CAMPOS
    }
    propuesta['caracteristicas'] = {
        nombre: campos[nombre].valor if nombre in campos else None
        for nombre in ALCANCE_DOCUMENTAL
    }
    propuesta['sub_ot'] = [dict(fila) for fila in resultado.sub_ot]
    # Lo que se encontró por una errata o por un título desconocido se propone
    # igual, pero la interfaz lo señala para que se mire dos veces.
    revisar = sorted(
        nombre for nombre, campo in campos.items()
        if campo.valor is not None and campo.confianza < extractor.CONFIANZA_CELDA
    )
    return propuesta, revisar


def documental_actual(order_id):
    """Los datos documentales vigentes de la OT, con la forma de la propuesta."""
    origin = db.session.get(OTOrigen, order_id)
    vacio = {nombre: None for nombre in CAMPOS}
    vacio['caracteristicas'] = {nombre: None for nombre in ALCANCE_DOCUMENTAL}
    vacio['sub_ot'] = []
    if origin is None:
        return vacio
    actual = dict(vacio)
    for nombre in CAMPOS:
        if nombre == 'doc_fecha_termino':
            valor = origin.comp_termino_original
        else:
            valor = getattr(origin, nombre)
        actual[nombre] = _valor_json(valor)
    actual['caracteristicas'] = {
        nombre: getattr(origin, f'alcance_{nombre}')
        for nombre in ALCANCE_DOCUMENTAL
    }
    # Con estado, cada fila lleva su ``id``: es lo que permite que la edición
    # la devuelva y la Sub-OT conserve su identidad al confirmar.
    actual['sub_ot'] = sub_ot_vigentes(order_id, con_id=True)
    return actual


def sub_ot_vigentes(order_id, *, con_id=False):
    """Las Sub-OT que el documento lista hoy, en su orden.

    Sin la revisión 0073 no hay estado: todas las filas son vigentes y no se
    expone el ``id``, igual que antes.
    """
    if not get_schema_capabilities().supports_ot_scope:
        return [
            fila.to_dict() for fila in OTSubOT.query.filter_by(ot_id=order_id)
            .order_by(OTSubOT.orden)
        ]
    filas = (
        OTSubOTEstado.query.filter_by(ot_id=order_id, estado='VIGENTE')
        .order_by(OTSubOTEstado.orden)
    )
    if con_id:
        return [fila.to_dict() for fila in filas]
    return [_sin_id(fila.to_dict()) for fila in filas]


def _sin_id(fila):
    return {clave: valor for clave, valor in fila.items() if clave != 'id'}


def _estado_comparacion(actual, detectado):
    if detectado is None:
        return 'SIN_DATO' if actual is None else 'NO_DETECTADO'
    if actual is None:
        return 'NUEVO'
    return 'IGUAL' if actual == detectado else 'DIFERENTE'


def comparar(actual, propuesta):
    """Campo a campo: qué dice la OT hoy y qué dice el documento.

    Es lo que permite cargar un PDF en una OT existente sin sobrescribir nada
    en silencio: cada diferencia se ve y se decide.
    """
    filas = [
        {
            'campo': nombre,
            'etiqueta': ETIQUETAS[nombre],
            'actual': actual[nombre],
            'detectado': propuesta[nombre],
            'estado': _estado_comparacion(actual[nombre], propuesta[nombre]),
        }
        for nombre in CAMPOS
    ]
    filas.extend(
        {
            'campo': f'caracteristicas.{nombre}',
            'etiqueta': nombre.capitalize(),
            'actual': actual['caracteristicas'][nombre],
            'detectado': propuesta['caracteristicas'][nombre],
            'estado': _estado_comparacion(
                actual['caracteristicas'][nombre],
                propuesta['caracteristicas'][nombre],
            ),
        }
        for nombre in ALCANCE_DOCUMENTAL
    )
    # El ``id`` es identidad, no contenido: una Sub-OT igual a la detectada
    # no «difiere» por traer su clave.
    actual_sub_ot = [_sin_id(fila) for fila in actual['sub_ot']]
    detectado_sub_ot = [_sin_id(fila) for fila in propuesta['sub_ot']]
    filas.append({
        'campo': 'sub_ot',
        'etiqueta': 'Sub-OT',
        'actual': actual['sub_ot'],
        'detectado': propuesta['sub_ot'],
        'estado': _estado_comparacion(
            actual_sub_ot or None, detectado_sub_ot or None,
        ),
    })
    return filas


def analysis_payload(row):
    resultado = row.resultado or {}
    payload = {
        'id': row.id,
        'archivo': {'nombre': row.nombre_archivo, 'tamano': row.tamano},
        'estado': row.estado,
        'aviso': resultado.get('aviso'),
        'analizador_version': resultado.get('analizador_version'),
        'paginas': resultado.get('paginas'),
        'propuesta': resultado.get('propuesta'),
        'revisar': resultado.get('revisar') or [],
        'order_id': row.ot_id,
        'expira_en': row.expira_en.isoformat() + 'Z',
        'actual': None,
        'comparacion': None,
    }
    if row.ot_id is not None:
        actual = documental_actual(row.ot_id)
        payload['actual'] = actual
        payload['comparacion'] = comparar(actual, payload['propuesta'])
    return payload


def analyze_upload(filename, content, *, actor, order_id=None):
    """Analiza un PDF y guarda la propuesta para revisión. No toca la OT."""
    _require_schema()
    nombre = _nombre_seguro(filename)
    if not content:
        raise OriginDocumentError('El archivo está vacío.')
    if len(content) > MAX_BYTES:
        raise OverflowError(
            f'El PDF supera el límite de {MAX_BYTES // (1024 * 1024)} MB.'
        )
    if not _parece_pdf(content):
        raise OriginDocumentError('El archivo no es un PDF válido.')
    if order_id is not None:
        order = db.session.get(CatalogoOT, order_id)
        if order is None or order.archivado:
            raise LookupError('La OT no está disponible.')

    purge_expired()
    resultado = extractor.extraer(content)
    if resultado.estado == extractor.ESTADO_ERROR:
        raise OriginDocumentError(
            resultado.aviso or 'No se pudo leer el documento como PDF.'
        )
    propuesta, revisar = _propuesta(resultado)
    ahora = utc_now()
    row = OTDocumentoAnalisis(
        id=str(uuid.uuid4()),
        usuario_id=actor.id,
        ot_id=order_id,
        nombre_archivo=nombre,
        tamano=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        contenido=content,
        estado=resultado.estado,
        resultado={
            'aviso': (
                'No se pudo extraer automáticamente la información. Completa '
                'los datos manualmente.'
                if resultado.estado == extractor.ESTADO_SIN_TEXTO
                else resultado.aviso
            ),
            'analizador_version': resultado.analizador_version,
            'paginas': resultado.paginas,
            'propuesta': propuesta,
            'revisar': revisar,
        },
        creado_en=ahora,
        expira_en=ahora + VIGENCIA,
    )
    db.session.add(row)
    db.session.flush()
    return analysis_payload(row)


def get_analysis(analysis_id, *, actor):
    row = db.session.get(OTDocumentoAnalisis, str(analysis_id or ''))
    if (
        row is None
        or row.usuario_id != getattr(actor, 'id', None)
        or row.expira_en < utc_now()
    ):
        raise OriginAnalysisExpired(
            'El análisis del PDF caducó o no existe. Vuelve a subir el documento.'
        )
    return row


# --- validación de lo revisado -----------------------------------------------

def _texto(nombre, valor):
    if valor is None:
        return None
    if not isinstance(valor, str):
        raise OriginDocumentError(f'{ETIQUETAS[nombre]} debe ser texto.')
    limpio = re.sub(r'\s+', ' ', valor).strip()
    if len(limpio) > TEXTOS[nombre]:
        raise OriginDocumentError(
            f'{ETIQUETAS[nombre]} admite hasta {TEXTOS[nombre]} caracteres.'
        )
    return limpio or None


def _fecha(nombre, valor):
    if valor in (None, ''):
        return None
    try:
        return date.fromisoformat(str(valor))
    except ValueError:
        raise OriginDocumentError(
            f'{ETIQUETAS[nombre]} debe tener formato AAAA-MM-DD.'
        ) from None


def _entero(etiqueta, valor):
    if valor in (None, ''):
        return None
    if isinstance(valor, bool):
        raise OriginDocumentError(f'{etiqueta} debe ser un número entero.')
    try:
        numero = int(str(valor).strip())
    except ValueError:
        raise OriginDocumentError(f'{etiqueta} debe ser un número entero.') from None
    if numero < 0:
        raise OriginDocumentError(f'{etiqueta} no puede ser negativa.')
    return numero


def _peso(nombre, valor):
    if valor in (None, ''):
        # Sin informar. Nunca cero.
        return None
    if isinstance(valor, bool):
        raise OriginDocumentError(f'{ETIQUETAS[nombre]} debe ser un número.')
    try:
        numero = Decimal(str(valor).strip())
    except (InvalidOperation, ValueError):
        raise OriginDocumentError(f'{ETIQUETAS[nombre]} debe ser un número.') from None
    if not numero.is_finite() or numero < 0 or numero >= Decimal('10000000000'):
        raise OriginDocumentError(f'{ETIQUETAS[nombre]} no es un peso válido.')
    return numero.quantize(Decimal('0.01'))


def validate_documental(data):
    """Normaliza los datos revisados. Vacío es ``None``: no es NO ni cero."""
    if not isinstance(data, dict):
        raise OriginDocumentError('Los datos del documento deben ser un objeto.')
    limpio = {}
    for nombre in TEXTOS:
        limpio[nombre] = _texto(nombre, data.get(nombre))
    for nombre in FECHAS:
        limpio[nombre] = _fecha(nombre, data.get(nombre))
    limpio['cantidad'] = _entero('La cantidad', data.get('cantidad'))
    for nombre in PESOS:
        limpio[nombre] = _peso(nombre, data.get(nombre))
    if (
        limpio['doc_fecha_inicio'] and limpio['doc_fecha_termino']
        and limpio['doc_fecha_termino'] < limpio['doc_fecha_inicio']
    ):
        raise OriginDocumentError(
            'El término documental no puede ser anterior al inicio documental.'
        )

    caracteristicas = data.get('caracteristicas') or {}
    if not isinstance(caracteristicas, dict):
        raise OriginDocumentError('Las características deben ser un objeto.')
    limpio['caracteristicas'] = {}
    for nombre in ALCANCE_DOCUMENTAL:
        valor = caracteristicas.get(nombre)
        if valor is not None and not isinstance(valor, bool):
            raise OriginDocumentError(
                f'{nombre.capitalize()} debe ser sí, no o sin informar.'
            )
        limpio['caracteristicas'][nombre] = valor

    filas = data.get('sub_ot') or []
    if not isinstance(filas, list):
        raise OriginDocumentError('Las Sub-OT deben ser una lista.')
    if len(filas) > MAX_SUB_OT:
        raise OriginDocumentError(f'Se admiten hasta {MAX_SUB_OT} Sub-OT.')
    limpio['sub_ot'] = []
    #: El ``id`` de cada fila conservada, alineado con ``sub_ot``; ``None`` en
    #: las nuevas. Va aparte para que las comparaciones sigan siendo de datos.
    limpio['sub_ot_ids'] = []
    for posicion, fila in enumerate(filas, 1):
        if not isinstance(fila, dict):
            raise OriginDocumentError(f'La Sub-OT {posicion} no es válida.')
        sub_ot_id = fila.get('id')
        if sub_ot_id is not None and (
            isinstance(sub_ot_id, bool) or not isinstance(sub_ot_id, int) or sub_ot_id < 1
        ):
            raise OriginDocumentError(f'La Sub-OT {posicion} tiene un identificador inválido.')
        numero = fila.get('numero')
        descripcion = fila.get('descripcion')
        for valor, maximo, etiqueta in (
            (numero, 40, 'El número'), (descripcion, 500, 'La descripción'),
        ):
            if valor is not None and not isinstance(valor, str):
                raise OriginDocumentError(
                    f'{etiqueta} de la Sub-OT {posicion} debe ser texto.'
                )
            if valor and len(valor.strip()) > maximo:
                raise OriginDocumentError(
                    f'{etiqueta} de la Sub-OT {posicion} admite hasta {maximo} caracteres.'
                )
        numero = (numero or '').strip() or None
        descripcion = (descripcion or '').strip() or None
        cantidad = _entero(f'La cantidad de la Sub-OT {posicion}', fila.get('cantidad'))
        if numero is None and descripcion is None and cantidad is None:
            continue
        limpio['sub_ot'].append(
            {'numero': numero, 'descripcion': descripcion, 'cantidad': cantidad}
        )
        limpio['sub_ot_ids'].append(sub_ot_id)
    return limpio


# --- confirmación ------------------------------------------------------------

def documentary_commitment(documento):
    """El término documental revisado, para fijar el original en el alta.

    ``comp_termino_original`` es inmutable una vez escrito, así que en el alta
    tiene que nacer ya con el término del documento y no con el de la OT.
    Devuelve ``None`` si no hay documento o no declara término.
    """
    if not isinstance(documento, dict):
        return None
    return validate_documental(documento.get('datos'))['doc_fecha_termino']


def _instantanea(origin, sub_ot):
    datos = {
        nombre: _valor_json(
            origin.comp_termino_original if nombre == 'doc_fecha_termino'
            else getattr(origin, nombre)
        )
        for nombre in CAMPOS
    }
    for nombre in ALCANCE_DOCUMENTAL:
        datos[f'caracteristicas.{nombre}'] = getattr(origin, f'alcance_{nombre}')
    datos['sub_ot'] = sub_ot
    datos['documento_id'] = origin.documento_id
    return datos


def _como_json(limpio):
    plano = {nombre: _valor_json(limpio[nombre]) for nombre in CAMPOS}
    for nombre in ALCANCE_DOCUMENTAL:
        plano[f'caracteristicas.{nombre}'] = limpio['caracteristicas'][nombre]
    plano['sub_ot'] = limpio['sub_ot']
    return plano


def confirm_origin_document(order, documento, *, actor, is_new):
    """Guarda lo revisado en ``ot_origen``/``ot_sub_ot``. El PDF no se conserva.

    ``documento`` es ``{'analisis_id': ..., 'datos': {...}}``. Los datos son
    los que la persona revisó; la propuesta del analizador sólo se usa para
    dejar constancia de qué corrigió. El PDF en sí sólo existió para que el
    analizador extrajera estos datos: no se sube a ningún sitio, y el borrador
    en ``ot_documento_analisis`` —la única copia de sus bytes— se borra al
    confirmar. ``documento_id`` queda en ``None``: no hay un documento
    almacenado que referenciar.

    Devuelve ``{'documento_id', 'conservados'}``. ``conservados`` lista lo
    que el documento decía distinto y no se aplicó porque la columna es
    inmutable: hoy, sólo el término original de una OT ya existente.
    """
    _require_schema()
    if not isinstance(documento, dict):
        raise OriginDocumentError('El documento de origen no es válido.')
    analisis = get_analysis(documento.get('analisis_id'), actor=actor)
    if analisis.ot_id is not None and analisis.ot_id != order.item:
        raise OriginDocumentError('El PDF se analizó para otra OT.')
    limpio = validate_documental(documento.get('datos'))

    # En el alta el origen recién creado todavía está pendiente; sin esto la
    # lectura siguiente no lo ve y se crearía otro.
    db.session.flush()
    origin = db.session.get(OTOrigen, order.item)
    if origin is None:
        origin = OTOrigen(ot_id=order.item, fecha_creacion_estimada=False)
        db.session.add(origin)
    sub_ot_antes = sub_ot_vigentes(order.item)
    antes = _instantanea(origin, sub_ot_antes)

    conservados = []
    fin_doc_fijado = None
    for nombre in CAMPOS:
        valor = limpio[nombre]
        if nombre == 'doc_fecha_termino':
            # En el alta ya llega aquí fijado con el término del documento
            # (ver ``documentary_commitment``), así que sólo difiere en una OT
            # que ya existía.
            vigente = origin.comp_termino_original
            if vigente is None:
                origin.comp_termino_original = valor
                fin_doc_fijado = valor
            elif valor is not None and valor != vigente:
                # El término original es inmutable: se deja constancia de lo
                # que dice el documento, pero no se reescribe.
                conservados.append({
                    'campo': nombre,
                    'vigente': vigente.isoformat(),
                    'documento': valor.isoformat(),
                })
            continue
        setattr(origin, nombre, valor)
    for nombre in ALCANCE_DOCUMENTAL:
        setattr(origin, f'alcance_{nombre}', limpio['caracteristicas'][nombre])

    if get_schema_capabilities().supports_ot_scope:
        sincronizacion = _sync_sub_ot(order.item, limpio['sub_ot'], limpio['sub_ot_ids'])
    else:
        OTSubOT.query.filter_by(ot_id=order.item).delete(synchronize_session=False)
        for orden, fila in enumerate(limpio['sub_ot'], 1):
            db.session.add(OTSubOT(ot_id=order.item, orden=orden, **fila))
        sincronizacion = None

    anterior_id = origin.documento_id
    nombre_actor = getattr(actor, 'nombre', None)
    # El PDF no se guarda en ningún sitio: sólo sirvió para extraer los datos
    # de arriba. Cualquier documento que la OT tuviera referenciado antes deja
    # de estarlo, porque ya no hay un sistema de almacenamiento detrás.
    origin.documento_id = None
    origin.documento_cargado_por_id = getattr(actor, 'id', None)
    origin.documento_cargado_por_nombre = (
        str(nombre_actor)[:MAX_NOMBRE] if nombre_actor else None
    )
    origin.documento_cargado_en = utc_now()
    origin.analizador_version = (analisis.resultado or {}).get('analizador_version')

    despues = _instantanea(origin, limpio['sub_ot'])
    propuesta = (analisis.resultado or {}).get('propuesta') or {}
    confirmado = _como_json(limpio)
    propuesto = {nombre: propuesta.get(nombre) for nombre in CAMPOS}
    for nombre in ALCANCE_DOCUMENTAL:
        propuesto[f'caracteristicas.{nombre}'] = (
            (propuesta.get('caracteristicas') or {}).get(nombre)
        )
    propuesto['sub_ot'] = propuesta.get('sub_ot') or []
    corregidos = sorted(
        clave for clave, valor in confirmado.items() if propuesto.get(clave) != valor
    )
    cambiados = sorted(clave for clave in despues if antes.get(clave) != despues[clave])
    audit_trail.record(
        ACCION,
        entidad_tipo='ot_origen',
        entidad_id=order.item,
        ot_id=order.item,
        antes={clave: antes[clave] for clave in cambiados},
        despues={clave: despues[clave] for clave in cambiados},
        actor=actor,
        metadata={
            'documento_anterior_id': anterior_id,
            'archivo': analisis.nombre_archivo,
            'sha256': analisis.sha256,
            'estado_analisis': analisis.estado,
            'analizador_version': origin.analizador_version,
            'corregidos_antes_de_confirmar': corregidos,
            'conservados': conservados,
            'alta': bool(is_new),
            'sub_ot_sincronizacion': sincronizacion,
        },
    )
    db.session.delete(analisis)
    db.session.flush()
    _notify_fin_doc(order, fin_doc_fijado, conservados, actor=actor, is_new=is_new)
    return {'documento_id': None, 'conservados': conservados}


def _clave_numero(numero):
    return re.sub(r'\s+', ' ', numero).strip().upper() if numero else None


#: Desplazamiento temporal de ``orden`` mientras se reordena: la restricción
#: única (ot_id, orden) se comprueba fila a fila.
_ORDEN_TEMPORAL = 10000


def _sync_sub_ot(ot_id, filas, ids):
    """Aplica la lista revisada de Sub-OT conservando la identidad de cada una.

    Correspondencia, en este orden y sin similitudes de texto:

    1. el ``id`` que devuelve la edición, que tiene que ser de esta OT;
    2. el número exacto (sin distinguir mayúsculas), sólo si identifica una
       única fila —se prefiere la vigente—; un número ambiguo crea una nueva.

    La fila existente que ya no aparece se borra si nada la referencia; si el
    alcance operativo la usa, se retira y conserva sus datos. Una retirada que
    vuelve a aparecer se reactiva. Devuelve el resumen para la auditoría.
    """
    from models.alcance_ot import OTAlcance

    existentes = (
        OTSubOTEstado.query.filter_by(ot_id=ot_id)
        .order_by(OTSubOTEstado.orden, OTSubOTEstado.id)
        .with_for_update()
        .all()
    )
    por_id = {fila.id: fila for fila in existentes}
    usados = set()
    pares = []
    for fila, sub_ot_id in zip(filas, ids):
        existente = None
        if sub_ot_id is not None:
            existente = por_id.get(sub_ot_id)
            if existente is None:
                raise OriginDocumentError('Una Sub-OT editada no pertenece a esta OT.')
            if existente.id in usados:
                raise OriginDocumentError('La misma Sub-OT aparece dos veces.')
            usados.add(existente.id)
        pares.append([existente, fila])

    for par in pares:
        if par[0] is not None or not par[1]['numero']:
            continue
        clave = _clave_numero(par[1]['numero'])
        candidatas = [
            fila for fila in existentes
            if fila.id not in usados and _clave_numero(fila.numero) == clave
        ]
        vigentes = [fila for fila in candidatas if fila.estado == 'VIGENTE']
        elegida = (
            candidatas[0] if len(candidatas) == 1
            else vigentes[0] if len(vigentes) == 1
            else None
        )
        if elegida is not None:
            par[0] = elegida
            usados.add(elegida.id)

    sobrantes = [fila for fila in existentes if fila.id not in usados]
    referenciadas = {
        sub_ot_id for (sub_ot_id,) in db.session.query(OTAlcance.sub_ot_id)
        .filter(OTAlcance.ot_id == ot_id, OTAlcance.sub_ot_id.isnot(None))
        .distinct()
    }
    resumen = {
        'creadas': 0, 'actualizadas': 0, 'reactivadas': [],
        'retiradas': [], 'eliminadas': 0,
    }
    ahora = utc_now()

    # 1. Liberar los números de orden: las borradas salen, el resto se aparta.
    conservadas = []
    for fila in sobrantes:
        if fila.id in referenciadas or fila.estado == 'RETIRADA':
            if fila.estado == 'VIGENTE':
                fila.estado = 'RETIRADA'
                fila.fecha_retiro = ahora
                resumen['retiradas'].append(fila.numero or f'#{fila.id}')
            conservadas.append(fila)
        else:
            db.session.delete(fila)
            resumen['eliminadas'] += 1
    for desplazamiento, fila in enumerate(existentes, 1):
        if fila.id in usados or fila in conservadas:
            fila.orden = _ORDEN_TEMPORAL + desplazamiento
    db.session.flush()

    # 2. Orden definitivo: primero lo que el documento lista, después lo retirado.
    posicion = 0
    nuevas = []
    for existente, fila in pares:
        posicion += 1
        if existente is None:
            nuevas.append(OTSubOTEstado(ot_id=ot_id, orden=posicion, estado='VIGENTE', **fila))
            resumen['creadas'] += 1
            continue
        if existente.estado == 'RETIRADA':
            existente.estado = 'VIGENTE'
            existente.fecha_retiro = None
            resumen['reactivadas'].append(fila['numero'] or f'#{existente.id}')
        elif (existente.numero, existente.descripcion, existente.cantidad) != (
            fila['numero'], fila['descripcion'], fila['cantidad'],
        ):
            resumen['actualizadas'] += 1
        existente.numero = fila['numero']
        existente.descripcion = fila['descripcion']
        existente.cantidad = fila['cantidad']
        existente.orden = posicion
    for fila in conservadas:
        posicion += 1
        fila.orden = posicion
    db.session.flush()

    # 3. Las nuevas, cuando ningún número definitivo puede chocar.
    db.session.add_all(nuevas)
    db.session.flush()
    return resumen


def _notify_fin_doc(order, fijado, conservados, *, actor, is_new):
    """Avisa de los dos únicos cambios posibles del Fin doc., en esta transacción.

    El Fin doc. es inmutable una vez escrito: sólo puede fijarse en una OT que
    no lo tenía, o quedar en discrepancia con un documento posterior que dice
    otra cosa. Crear la OT no es un cambio.
    """
    from services import notification_service

    if fijado is not None and not is_new:
        notification_service.emit(
            'FIN_DOC_SET',
            categoria='order.fin_doc',
            dedupe_key=f'fin_doc:{order.item}:set',
            entidad_tipo='ot_origen',
            entidad_id=order.item,
            ot_id=order.item,
            actor=actor,
            datos={'previous': None, 'current': fijado.isoformat()},
        )
    for diferencia in conservados:
        if diferencia['campo'] != 'doc_fecha_termino':
            continue
        notification_service.emit(
            'FIN_DOC_DISCREPANCY',
            categoria='order.fin_doc',
            dedupe_key=f'fin_doc:{order.item}:discrepancy:{diferencia["documento"]}',
            entidad_tipo='ot_origen',
            entidad_id=order.item,
            ot_id=order.item,
            actor=actor,
            datos={'current': diferencia['vigente'], 'document': diferencia['documento']},
        )
