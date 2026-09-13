"""El documento de origen de una OT, desde el PDF hasta los datos confirmados.

El flujo tiene dos pasos y nunca uno solo:

1. **Analizar** (:func:`analyze_upload`). Se lee el PDF con
   :mod:`services.ot_document_extractor` y se guarda, junto con la propuesta,
   en ``ot_documento_analisis``. Nada de la OT cambia. El análisis caduca.
2. **Confirmar** (:func:`confirm_origin_document`). Llega lo que la persona
   revisó y corrigió —no la propuesta—, el PDF se sube a Drive, se relaciona
   con la OT en ``documentos_seguimiento`` (categoría ``origen``) y
   ``ot_origen.documento_id`` pasa a apuntarlo. El análisis se borra.

Qué no hace nunca, porque no es documental: cambiar la planificación, las
fechas reales, el avance, el despacho, el estado o la prioridad. El término del
documento vive en ``ot_origen`` y el término real en ``ot_ciclo_vida``; los dos
coexisten. Tampoco toca ``catalogo_ot.cliente``: el cliente documental se
guarda aparte.

Nada hace commit: el llamador es dueño de la transacción. Si la subida a Drive
falla, el llamador revierte y la OT queda como estaba.
"""

from __future__ import annotations

import hashlib
import json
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
    utc_now,
)
from models.documento_seguimiento import DocumentoSeguimiento
from services import audit_trail
from services import ot_document_extractor as extractor
from utils.schema_capabilities import get_schema_capabilities

CATEGORIA = 'origen'
#: Carpeta de Drive de la OT donde queda el PDF: la de documentos, que es la
#: que ya existe en cada OT. No se crea un árbol documental aparte.
CARPETA_DRIVE = 'DOCUMENTOS'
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
    """Drive no guardó el PDF. La transacción debe revertirse."""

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
    actual['sub_ot'] = [
        fila.to_dict() for fila in OTSubOT.query.filter_by(ot_id=order_id)
        .order_by(OTSubOT.orden)
    ]
    return actual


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
    filas.append({
        'campo': 'sub_ot',
        'etiqueta': 'Sub-OT',
        'actual': actual['sub_ot'],
        'detectado': propuesta['sub_ot'],
        'estado': _estado_comparacion(
            actual['sub_ot'] or None, propuesta['sub_ot'] or None,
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
    for posicion, fila in enumerate(filas, 1):
        if not isinstance(fila, dict):
            raise OriginDocumentError(f'La Sub-OT {posicion} no es válida.')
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


#: Razones que Drive devuelve en un 403 cuando el problema es cuota o espacio,
#: no permiso. El mensaje humano de Drive para estas ("The user does not have
#: sufficient permissions for this file") suena a permiso aunque no lo sea, así
#: que la razón estructurada manda, no el texto. Un límite de tasa
#: (rateLimitExceeded) queda fuera a propósito: es transitorio, no falta de
#: espacio, y etiquetarlo como cuota sería otra adivinanza incorrecta.
_DRIVE_QUOTA_REASONS = {
    'storageQuotaExceeded', 'quotaExceeded', 'teamDriveFileLimitExceeded',
    'dailyLimitExceeded',
}
#: Razones de un 401/403 que sí son, de manera inequívoca, falta de permiso.
_DRIVE_PERMISSION_REASONS = {
    'insufficientFilePermissions', 'insufficientPermissions', 'forbidden',
    'appNotAuthorizedToFile',
}
_DRIVE_NOT_FOUND_REASONS = {'notFound', 'fileNotFound'}


def _drive_error_payload(error):
    """``(razon, mensaje)`` del cuerpo JSON que devolvió Drive, si se pudo leer.

    ``HttpError.content`` es JSON con la forma
    ``{"error": {"message": "...", "errors": [{"reason": "...", ...}]}}``.
    Si el error no trae ese cuerpo (por ejemplo, no vino de la API de Drive),
    no se inventa nada: se devuelve ``(None, None)`` y quien llama cae al
    mensaje de Python.
    """
    raw = getattr(error, 'content', None)
    if not raw:
        return None, None
    try:
        payload = json.loads(raw)
    except (TypeError, ValueError):
        return None, None
    body = payload.get('error') if isinstance(payload, dict) else None
    if not isinstance(body, dict):
        return None, None
    errors = body.get('errors')
    reason = errors[0].get('reason') if errors and isinstance(errors[0], dict) else None
    return reason, body.get('message')


def _drive_storage_error(step, error):
    """Traduce un fallo de Drive al mensaje más específico que se pueda sostener.

    Un 403 de Drive no siempre es falta de permiso en la carpeta: cuota de
    almacenamiento agotada y límite de tasa también llegan como 403, y con un
    mensaje que en inglés suena igual de "permission". Afirmar "permiso de
    Editor" para cualquier 401/403 ocultaba la causa real, así que se lee la
    razón estructurada del cuerpo de Drive y sólo se habla de permiso cuando
    la razón lo confirma; en cualquier otro caso se muestra lo que Drive
    realmente dijo, no una adivinanza.
    """
    status = int(getattr(getattr(error, 'resp', None), 'status', 0) or 0)
    reason, drive_message = _drive_error_payload(error)
    detail = drive_message or reason or str(error) or 'sin detalle'

    if status == 404 or reason in _DRIVE_NOT_FOUND_REASONS:
        return OriginDocumentStorageError(
            f'No se encontró la carpeta de Drive al intentar {step} ({detail}).', 404,
        )
    if reason in _DRIVE_QUOTA_REASONS:
        return OriginDocumentStorageError(
            f'Google Drive no tiene cuota o espacio disponible para {step} ({detail}).', 507,
        )
    if status in (401, 403) and reason in _DRIVE_PERMISSION_REASONS:
        return OriginDocumentStorageError(
            'La cuenta de servicio necesita permiso de Editor en la carpeta de Drive.',
            403,
        )
    if status in (401, 403):
        return OriginDocumentStorageError(
            f'Google Drive rechazó la operación al intentar {step} ({detail}).', 403,
        )
    return OriginDocumentStorageError(f'No fue posible {step} ({detail}).', 502)


def store_in_drive(ot_code, filename, content):
    """Sube el PDF a la carpeta de documentos de la OT. Devuelve sus metadatos.

    Se aísla aquí para que la confirmación no dependa de cómo se habla con
    Drive, y para que las pruebas puedan sustituirlo sin red.
    """
    from controllers.reporte_fotografico_controller import (
        drive_unavailable_message,
        ensure_ot_category_folder,
        get_drive_service,
        invalidate_drive_listing_cache,
        upload_drive_file,
    )

    service = get_drive_service()
    if service is None:
        raise OriginDocumentStorageError(
            drive_unavailable_message(), 503,
        )
    try:
        folder = ensure_ot_category_folder(service, ot_code, CARPETA_DRIVE)
    except OriginDocumentStorageError:
        raise
    except Exception as error:
        raise _drive_storage_error('crear la carpeta de la OT en Drive', error) from error
    try:
        uploaded = upload_drive_file(
            service, folder['category_folder_id'], filename, 'application/pdf', content,
        )
    except OriginDocumentStorageError:
        raise
    except Exception as error:
        raise _drive_storage_error('subir el PDF a Drive', error) from error
    invalidate_drive_listing_cache(ot_code)
    return {
        'id': uploaded['id'],
        'name': uploaded.get('name') or filename,
        'mime_type': uploaded.get('mimeType') or 'application/pdf',
        'size': int(uploaded.get('size') or len(content)),
        'folder_id': folder['category_folder_id'],
        'folder_name': folder['category_folder_name'],
    }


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
    """Guarda lo revisado, sube el PDF y lo relaciona con la OT.

    ``documento`` es ``{'analisis_id': ..., 'datos': {...}}``. Los datos son
    los que la persona revisó; la propuesta del analizador sólo se usa para
    dejar constancia de qué corrigió.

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
    sub_ot_antes = [
        fila.to_dict() for fila in OTSubOT.query.filter_by(ot_id=order.item)
        .order_by(OTSubOT.orden)
    ]
    antes = _instantanea(origin, sub_ot_antes)

    conservados = []
    for nombre in CAMPOS:
        valor = limpio[nombre]
        if nombre == 'doc_fecha_termino':
            # En el alta ya llega aquí fijado con el término del documento
            # (ver ``documentary_commitment``), así que sólo difiere en una OT
            # que ya existía.
            vigente = origin.comp_termino_original
            if vigente is None:
                origin.comp_termino_original = valor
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

    OTSubOT.query.filter_by(ot_id=order.item).delete(synchronize_session=False)
    for orden, fila in enumerate(limpio['sub_ot'], 1):
        db.session.add(OTSubOT(ot_id=order.item, orden=orden, **fila))

    # Drive al final: todo lo que podía rechazarse ya se validó.
    subido = store_in_drive(
        str(order.ot).strip(), analisis.nombre_archivo, analisis.contenido,
    )
    registro = DocumentoSeguimiento(
        ot_id=order.item,
        categoria=CATEGORIA,
        drive_file_id=subido['id'],
        drive_folder_id=subido['folder_id'],
        nombre=subido['name'][:255],
        mime_type=subido['mime_type'],
        tamano=subido['size'],
        carpeta_nombre=subido['folder_name'],
        actualizado_por_id=getattr(actor, 'id', None),
    )
    db.session.add(registro)
    db.session.flush()

    anterior_id = origin.documento_id
    nombre_actor = getattr(actor, 'nombre', None)
    origin.documento_id = registro.id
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
            'documento_id': registro.id,
            'documento_anterior_id': anterior_id,
            'archivo': analisis.nombre_archivo,
            'sha256': analisis.sha256,
            'estado_analisis': analisis.estado,
            'analizador_version': origin.analizador_version,
            'corregidos_antes_de_confirmar': corregidos,
            'conservados': conservados,
            'alta': bool(is_new),
        },
    )
    db.session.delete(analisis)
    db.session.flush()
    return {'documento_id': registro.id, 'conservados': conservados}
