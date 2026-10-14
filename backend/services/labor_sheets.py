"""Receive originals and review drafts without creating hours, costs or photos."""
import hashlib
import io
import re
import warnings
from copy import deepcopy

from PIL import Image, UnidentifiedImageError
from werkzeug.utils import secure_filename

from db_config import db
from models.labor_sheets import LaborSheet, LaborSheetRevision
from models.produccion import PersonalProduccion, ProcesoProduccion
from models.catalogo_ot import CatalogoOT
from services.production_labor_intervals import interval_times
from services.production_labor_service import (
    COST_CENTERS, ProductionLaborError, decimal_input, integer_input, work_date_input,
)
from utils.schema_capabilities import get_schema_capabilities

MAX_BYTES = 8 * 1024 * 1024
REVISION = '20261009_0092'


def available():
    return bool(getattr(get_schema_capabilities(), 'supports_labor_sheets', False))


def require_schema():
    if not available():
        raise ProductionLaborError(f'Las hojas de tareo requieren la revisión {REVISION}.', code='SCHEMA_REQUIRED')


def selected_date(raw):
    if not isinstance(raw, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', raw):
        raise ProductionLaborError('Elige la fecha completa de la jornada (YYYY-MM-DD).')
    return work_date_input(raw)


def receive(filename, content, day, *, actor_id):
    require_schema()
    day = selected_date(day)
    if not content or len(content) > MAX_BYTES:
        raise ProductionLaborError('Selecciona una fotografía de hasta 8 MB.')
    digest = hashlib.sha256(content).hexdigest()
    existing = LaborSheet.query.filter_by(fecha_trabajo=day, sha256=digest).first()
    if existing:
        return existing, False
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(content)) as image:
                mime = {'JPEG': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp'}.get(image.format)
                if mime is None or image.width * image.height > 40_000_000:
                    raise ProductionLaborError('Usa una fotografía JPG, PNG o WebP de hasta 40 megapíxeles.')
                image.verify()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        if isinstance(error, ProductionLaborError):
            raise
        raise ProductionLaborError('No se pudo abrir la fotografía. Prueba con una nueva captura JPG, PNG o WebP.') from None
    sheet = LaborSheet(fecha_trabajo=day, sha256=digest,
        nombre=(secure_filename(filename or '') or 'hoja-tareo')[:200], mime_type=mime,
        original=content, tamano=len(content), origen='MES', remitente_id=actor_id,
        estado='RECIBIDA', borrador={}, version=1)
    db.session.add(sheet)
    db.session.flush()
    db.session.add(LaborSheetRevision(hoja_id=sheet.id, version=sheet.version, actor_id=actor_id,
        motivo='Recepción de hoja', antes=None, despues=snapshot(sheet)))
    return sheet, True


def snapshot(sheet):
    return {'estado': sheet.estado, 'borrador': deepcopy(sheet.borrador)}


def _text(value, field, limit=1000):
    if value is None:
        return None
    if not isinstance(value, str) or len(value.strip()) > limit:
        raise ProductionLaborError(f'{field} debe ser texto de hasta {limit} caracteres.')
    return value.strip() or None


def normalize_draft(raw):
    if not isinstance(raw, dict) or set(raw) - {'personal_id', 'codigo_trabajador', 'nombre_escrito', 'fecha_escrita', 'filas', 'observaciones'}:
        raise ProductionLaborError('Revisa los campos del borrador de la hoja.')
    result = {field: _text(raw.get(field), field, limit) for field, limit in (
        ('codigo_trabajador', 20), ('nombre_escrito', 120), ('observaciones', 1000))}
    # Codes remain text; no position or process is inferred from a worker.
    result['personal_id'] = integer_input(raw['personal_id'], 'personal_id') if raw.get('personal_id') is not None else None
    result['fecha_escrita'] = selected_date(raw['fecha_escrita']).isoformat() if raw.get('fecha_escrita') else None
    rows = raw.get('filas', [])
    if not isinstance(rows, list) or len(rows) > 100:
        raise ProductionLaborError('La hoja admite hasta 100 tramos.')
    result['filas'] = []
    for row in rows:
        if not isinstance(row, dict) or set(row) - {'ot_id', 'proceso_id', 'centro_costo', 'hora_inicio', 'hora_fin', 'fin_dia_siguiente', 'horas_trabajadas', 'tipo_hora', 'nota'}:
            raise ProductionLaborError('Revisa los campos de cada tramo del borrador.')
        item = {field: _text(row.get(field), field, limit) for field, limit in (
            ('centro_costo', 20), ('hora_inicio', 5), ('hora_fin', 5), ('tipo_hora', 12), ('nota', 1000))}
        for field in ('ot_id', 'proceso_id'):
            item[field] = integer_input(row[field], field) if row.get(field) is not None else None
        overnight = row.get('fin_dia_siguiente', False)
        if type(overnight) is not bool:
            raise ProductionLaborError('Indica si el tramo termina al día siguiente.')
        item['fin_dia_siguiente'] = overnight
        hours = row.get('horas_trabajadas')
        item['horas_trabajadas'] = format(decimal_input(hours, 'horas_trabajadas', positive=True), '.3f') if hours not in (None, '') else None
        result['filas'].append(item)
    return result


def observations(sheet):
    draft = sheet.borrador
    if not draft:
        return ['Hoja recibida; pendiente de transcripción y revisión.']
    issues = []
    person = db.session.get(PersonalProduccion, draft['personal_id']) if draft.get('personal_id') else None
    if person is None:
        issues.append('Identifica al trabajador de la hoja.')
    elif not person.activo:
        issues.append('El trabajador está inactivo; requiere tratamiento histórico.')
    if person and draft.get('codigo_trabajador') and draft['codigo_trabajador'] != person.codigo_trabajador:
        issues.append('El código escrito no coincide con el trabajador seleccionado.')
    if not draft.get('fecha_escrita'):
        issues.append('Confirma la fecha escrita en la hoja.')
    elif draft['fecha_escrita'] != sheet.fecha_trabajo.isoformat():
        issues.append('La fecha escrita no coincide con la jornada seleccionada.')
    if not draft.get('filas'):
        issues.append('La hoja aún no tiene tramos transcritos.')
    intervals = []
    for index, row in enumerate(draft.get('filas', []), 1):
        prefix = f'Tramo {index}: '
        if row.get('centro_costo'):
            if row['centro_costo'] not in COST_CENTERS or row.get('ot_id') or row.get('proceso_id'):
                issues.append(prefix + 'revisa el centro de costo; no se combina con OT o proceso.')
        else:
            order = db.session.get(CatalogoOT, row['ot_id']) if row.get('ot_id') else None
            process = db.session.get(ProcesoProduccion, row['proceso_id']) if row.get('proceso_id') else None
            if order is None or process is None:
                issues.append(prefix + 'confirma OT y proceso; no se deducen del puesto.')
        if row.get('tipo_hora') not in {'JORNAL', 'H.S.'}:
            issues.append(prefix + 'confirma el tipo de hora.')
        try:
            _, start, end, _ = interval_times({**row, 'fecha_trabajo': sheet.fecha_trabajo.isoformat()})
            if any(start < other_end and end > other_start for other_start, other_end in intervals):
                issues.append(prefix + 'se solapa con otro tramo de la hoja.')
            intervals.append((start, end))
            if not row['fin_dia_siguiente'] and row['hora_inicio'] < '13:00' and row['hora_fin'] > '12:00':
                issues.append(prefix + 'cruza el descanso de 12:00 a 13:00; separa o aclara el horario.')
        except ProductionLaborError as exc:
            issues.append(prefix + str(exc))
    if draft.get('observaciones'):
        issues.append('La hoja tiene observaciones del revisor pendientes de resolver.')
    return issues


def edit(sheet_id, values, *, actor_id):
    require_schema()
    if not isinstance(values, dict) or set(values) - {'version', 'motivo', 'borrador'}:
        raise ProductionLaborError('Se requieren versión, motivo y borrador.')
    sheet = db.session.get(LaborSheet, sheet_id, with_for_update=True, populate_existing=True)
    if sheet is None:
        raise ProductionLaborError('La hoja no existe.', code='NOT_FOUND')
    if integer_input(values.get('version'), 'version') != sheet.version:
        raise ProductionLaborError('Otra persona cambió esta hoja. Recarga antes de corregir.', code='SHEET_VERSION_CONFLICT')
    reason = _text(values.get('motivo'), 'motivo')
    if not reason:
        raise ProductionLaborError('Escribe el motivo de esta revisión.')
    before = snapshot(sheet)
    with db.session.no_autoflush:
        sheet.borrador = normalize_draft(values.get('borrador'))
        sheet.estado = 'CON_OBSERVACIONES' if observations(sheet) else 'BORRADOR'
        # Catalog lookups above must not flush an intermediate draft revision.
        # An explicit increment also records reviews of identical data.
        sheet.version += 1
    db.session.flush()
    db.session.add(LaborSheetRevision(hoja_id=sheet.id, version=sheet.version, actor_id=actor_id,
        motivo=reason, antes=before, despues=snapshot(sheet)))
    return sheet


def serialize(sheet):
    from services.photo_dates import to_utc_iso
    return {'id': sheet.id, 'fecha_trabajo': sheet.fecha_trabajo.isoformat(),
        'nombre': sheet.nombre, 'mime_type': sheet.mime_type, 'tamano': sheet.tamano,
        'origen': sheet.origen, 'remitente_id': sheet.remitente_id, 'estado': sheet.estado,
        'version': sheet.version, 'borrador': sheet.borrador, 'observaciones': observations(sheet),
        'original_url': f'/api/v1/production/labor/sheets/{sheet.id}/original',
        'fecha_creacion': to_utc_iso(sheet.fecha_creacion),
        'fecha_actualizacion': to_utc_iso(sheet.fecha_actualizacion)}
