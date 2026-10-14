"""Reviewable historical ledger. Never creates official intervals or wage snapshots."""
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import hashlib
import json
from pathlib import PurePath

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PersonalProduccion, ProcesoProduccion, RegistroTareoProduccion, utc_now
from models.labor_history import LaborHistoryFile, LaborHistoryBatch, LaborHistoryRow
from services.labor_history_excel import FIELDS, inspect_excel, source_rows, key
from services.production_labor_service import COST_CENTERS, ProductionLaborError, ProductionLaborService
from utils.schema_capabilities import get_schema_capabilities
from utils.plant_time import plant_day


def require_schema():
    if not get_schema_capabilities().supports_labor_history:
        raise ProductionLaborError('La base histórica requiere actualizar la base de datos a la revisión 20261009_0093.', code='SCHEMA_REQUIRED')


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()


def find(model, identifier):
    row = db.session.get(model, identifier)
    if row is None:
        raise ProductionLaborError('La carga no existe.', code='NOT_FOUND')
    return row


def receive(filename, content, actor):
    name = str(filename or '').replace('\\', '/').split('/')[-1][:200]
    if PurePath(name).suffix.lower() not in {'.xlsx', '.xlsm'}:
        raise ProductionLaborError('Selecciona un Excel .xlsx o .xlsm.')
    sha = hashlib.sha256(content).hexdigest()
    existing = LaborHistoryFile.query.filter_by(sha256=sha).first()
    if existing:
        return existing, False
    sheets = inspect_excel(content)
    row = LaborHistoryFile(nombre=name, sha256=sha, original=content, tamano=len(content), hojas=sheets, creado_por_id=actor)
    db.session.add(row)
    db.session.flush()
    return row, True


def file_payload(row, details=True):
    result = {'id': row.id, 'nombre': row.nombre, 'tamano': row.tamano,
        'hojas': row.hojas if details else [{'nombre': s['nombre'], 'filas': s['filas']} for s in row.hojas],
        'lotes': [batch_payload(b, rows=False) for b in LaborHistoryBatch.query.filter_by(archivo_id=row.id).order_by(LaborHistoryBatch.id).all()]}
    return result


def configuration(file, body):
    if not isinstance(body, dict):
        raise ProductionLaborError('Revisa las columnas de la hoja.')
    sheet = next((s for s in file.hojas if s['nombre'] == body.get('hoja')), None)
    header = body.get('encabezado')
    mapping = body.get('columnas')
    if sheet is None or type(header) is not int or not 1 <= header <= 30 or header >= sheet['filas']:
        raise ProductionLaborError('Elige una hoja con datos y su fila de encabezados (1 a 30).')
    if not isinstance(mapping, dict) or any(f not in FIELDS or type(c) is not int or not 0 <= c < sheet['columnas'] for f, c in mapping.items()):
        raise ProductionLaborError('La relación de columnas no es válida.')
    if len(set(mapping.values())) != len(mapping):
        raise ProductionLaborError('Cada columna del Excel debe corresponder a un solo campo.')
    if 'fecha' not in mapping or not ({'codigo', 'trabajador'} & mapping.keys()) or not ({'ot', 'centro_costo'} & mapping.keys()) or not ({'horas', 'costo'} & mapping.keys()):
        raise ProductionLaborError('Relaciona fecha, trabajador, OT o centro de costo, y horas o costo.')
    mode, raw_currency = body.get('modo_costo', 'SIN_CONFIRMAR'), body.get('moneda')
    if not isinstance(mode, str) or (raw_currency is not None and not isinstance(raw_currency, str)):
        raise ProductionLaborError('Revisa el significado del costo y la moneda.')
    currency = raw_currency or None
    if mode not in {'SIN_CONFIRMAR', 'IMPORTE', 'TARIFA'} or currency not in {None, 'PEN', 'USD'}:
        raise ProductionLaborError('Revisa el significado del costo y la moneda.')
    return {'hoja': sheet['nombre'], 'encabezado': header, 'columnas': mapping, 'modo_costo': mode, 'moneda': currency}


def number(value, label, scale, maximum):
    if value in (None, ''):
        return None
    text = str(value).strip()
    # One decimal separator; ambiguous thousands notation must be corrected in Excel.
    if ',' in text and '.' not in text:
        text = text.replace(',', '.')
    try:
        result = Decimal(text)
        if isinstance(value, bool) or not result.is_finite() or result < 0 or result > maximum:
            raise InvalidOperation
        rounded = result.quantize(Decimal(scale), rounding=ROUND_HALF_UP)
        if rounded != result:
            raise InvalidOperation
        return rounded
    except (InvalidOperation, ValueError):
        raise ValueError(f'{label}: valor inválido o demasiados decimales.') from None


def day(value):
    text = str(value or '').strip()
    for pattern in ('%Y-%m-%d', '%Y-%m-%dT%H:%M:%S', '%d/%m/%Y', '%d-%m-%Y'):
        try:
            result = datetime.strptime(text, pattern).date()
            if result.year < 1900 or result > plant_day():
                break
            return result
        except ValueError:
            pass
    raise ValueError('Fecha inválida. Usa una fecha de Excel o dd/mm/aaaa.')


def evaluate(file, config, batch_id=None):
    people = PersonalProduccion.query.all()
    by_code = {str(p.codigo_trabajador).upper(): p for p in people if p.codigo_trabajador}
    by_name = defaultdict(list)
    for person in people:
        by_name[key(person.nombre)].append(person)
    orders = {str(o.ot).upper(): o for o in CatalogoOT.query.all()}
    processes = defaultdict(set)
    for process in ProcesoProduccion.query.all():
        processes[key(process.codigo)].add(process.id)
        processes[key(process.nombre)].add(process.id)
    existing = db.session.query(LaborHistoryRow.firma, LaborHistoryRow.personal_id, LaborHistoryRow.fecha_trabajo, LaborHistoryRow.ot_id, LaborHistoryRow.centro_costo).join(LaborHistoryBatch, LaborHistoryRow.lote_id == LaborHistoryBatch.id).filter(LaborHistoryBatch.estado == 'IMPORTADO', LaborHistoryRow.estado == 'IMPORTADA').all()
    imported = {r.firma for r in existing}
    imported_destinations = {(r.personal_id, str(r.fecha_trabajo), r.ot_id, r.centro_costo) for r in existing}
    official = {(r.personal_id, str(r.fecha_trabajo), r.ot_id, r.centro_costo) for r in RegistroTareoProduccion.query.filter_by(activo=True).all()}
    result = []
    for row_number, cells in source_rows(file.original, config['hoja'], config['encabezado']):
        values, issues, warnings = {}, [], []
        for field, column in config['columnas'].items():
            cell = cells[column] if column < len(cells) else {'valor': None}
            values[field] = cell['valor']
            if cell.get('error') or cell.get('sin_cache'):
                issues.append(f'{field}: fórmula sin resultado disponible o con error. Recalcula y guarda el Excel.')
        row = {'fila_origen': row_number, 'original': cells, 'datos_origen': values,
            'pendientes': issues, 'advertencias': warnings, 'fecha_trabajo': None,
            'personal_id': None, 'ot_id': None, 'centro_costo': None, 'proceso_id': None,
            'tipo_hora': None, 'horas': None, 'importe': None, 'moneda': config['moneda']}
        try:
            row['fecha_trabajo'] = day(values.get('fecha'))
        except ValueError as error:
            issues.append(str(error))
        code, name = str(values.get('codigo') or '').strip().upper(), str(values.get('trabajador') or '').strip()
        candidates = [by_code[code]] if code in by_code else by_name.get(key(name), []) if not code else []
        if len(candidates) == 1:
            person = candidates[0]
            row['personal_id'] = person.id
            if name and key(person.nombre) != key(name):
                issues.append('El nombre no coincide con el código del trabajador.')
            if not person.activo:
                warnings.append('Trabajador inactivo; se conserva como histórico.')
        else:
            issues.append('Trabajador sin coincidencia única en el directorio.')
        ot, cc = str(values.get('ot') or '').strip().upper(), str(values.get('centro_costo') or '').strip().upper()
        if ot in COST_CENTERS and not cc:
            cc, ot = ot, ''
        if ot and cc:
            issues.append('La fila contiene OT y centro de costo; elige un destino.')
        elif ot in orders:
            row['ot_id'] = orders[ot].item
        elif cc in COST_CENTERS:
            row['centro_costo'] = cc
        else:
            issues.append('OT o centro de costo sin coincidencia en el catálogo.')
        process = str(values.get('proceso') or '').strip()
        if process:
            matches = processes[key(process)]
            if len(matches) == 1:
                row['proceso_id'] = next(iter(matches))
            else:
                issues.append('Proceso sin coincidencia única.')
        else:
            warnings.append('Proceso no informado.')
        hour_type = key(values.get('tipo_hora'))
        if hour_type:
            row['tipo_hora'] = {'jornal': 'JORNAL', 'h s': 'H.S.', 'hs': 'H.S.'}.get(hour_type)
            if row['tipo_hora'] is None:
                issues.append('Tipo de hora desconocido; usa JORNAL o H.S.')
        try:
            row['horas'] = number(values.get('horas'), 'Horas', '.001', Decimal('24'))
            cost = number(values.get('costo'), 'Costo', '.0001' if config['modo_costo'] == 'TARIFA' else '.01', Decimal('9999999999'))
            if cost is not None:
                if config['modo_costo'] == 'SIN_CONFIRMAR':
                    issues.append('Confirma si el costo es importe de la fila o tarifa por hora.')
                elif not config['moneda']:
                    issues.append('Confirma la moneda del costo.')
                elif config['modo_costo'] == 'TARIFA' and row['horas'] is None:
                    issues.append('Faltan horas para calcular el importe con la tarifa histórica.')
                else:
                    row['importe'] = (cost * row['horas'] if config['modo_costo'] == 'TARIFA' else cost).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
            if row['horas'] is None and cost is None:
                issues.append('La fila no tiene horas ni costo.')
            if cost is None:
                warnings.append('Costo no informado; pendiente de valorizar.')
        except ValueError as error:
            issues.append(str(error))
        row['firma'] = digest({f: row[f] for f in ('fecha_trabajo', 'personal_id', 'ot_id', 'centro_costo', 'proceso_id', 'tipo_hora', 'horas', 'importe', 'moneda')})
        if row['firma'] in imported:
            issues.append('Posible duplicado de una carga histórica confirmada.')
        elif (row['personal_id'], str(row['fecha_trabajo']), row['ot_id'], row['centro_costo']) in imported_destinations:
            issues.append('Otra carga histórica contiene horas para este trabajador, fecha y destino. Revisa la coincidencia.')
        if (row['personal_id'], str(row['fecha_trabajo']), row['ot_id'], row['centro_costo']) in official:
            issues.append('Existe tareo diario para este trabajador, fecha y destino. Revisa la coincidencia.')
        result.append(row)
    counts = Counter(r['firma'] for r in result)
    for row in result:
        if counts[row['firma']] > 1:
            row['pendientes'].append('Posible duplicado dentro de esta hoja.')
        row['estado'] = 'PENDIENTE' if row['pendientes'] else 'LISTA'
    if not result:
        raise ProductionLaborError('No hay filas de datos después del encabezado seleccionado.')
    return result


def summary(rows):
    ready = [r for r in rows if not r['pendientes']]
    dates = sorted(str(r['fecha_trabajo']) for r in rows if r['fecha_trabajo'])
    return {'filas': len(rows), 'listas': len(ready), 'pendientes': len(rows) - len(ready),
        'horas_origen': str(sum((r['horas'] for r in rows if r['horas'] is not None), Decimal(0))),
        'horas_listas': str(sum((r['horas'] for r in ready if r['horas'] is not None), Decimal(0))),
        'importe_origen': str(sum((r['importe'] for r in rows if r['importe'] is not None), Decimal(0))),
        'importe_listo': str(sum((r['importe'] for r in ready if r['importe'] is not None), Decimal(0))),
        'sin_costo': sum(r['importe'] is None for r in ready),
        'desde': dates[0] if dates else None, 'hasta': dates[-1] if dates else None}


def preview(file_id, body, actor):
    file = find(LaborHistoryFile, file_id)
    config = configuration(file, body)
    batch = LaborHistoryBatch.query.filter_by(archivo_id=file.id, hoja=config['hoja']).with_for_update().first()
    if batch and (batch.estado != 'BORRADOR' or body.get('version') != batch.version):
        raise ProductionLaborError('Esta hoja ya fue confirmada o cambió. Abre su revisión actual.', code='HISTORY_CONFLICT')
    rows = evaluate(file, config)
    totals, fingerprint = summary(rows), digest(rows)
    if not batch:
        batch = LaborHistoryBatch(archivo_id=file.id, hoja=config['hoja'], creado_por_id=actor)
        db.session.add(batch)
    else:
        LaborHistoryRow.query.filter_by(lote_id=batch.id).delete(synchronize_session=False)
    batch.configuracion, batch.resumen, batch.huella_revision = config, totals, fingerprint
    batch.auditoria = [* (batch.auditoria or []), {'accion': 'REVISION', 'actor_id': actor, 'fecha': utc_now().isoformat(), 'configuracion': config, 'resumen': totals}]
    db.session.flush()
    db.session.execute(db.insert(LaborHistoryRow), [{**row, 'lote_id': batch.id} for row in rows])
    return batch


def confirm(batch_id, body, actor):
    batch = LaborHistoryBatch.query.filter_by(id=batch_id).with_for_update().first()
    if batch is None:
        raise ProductionLaborError('La revisión no existe.', code='NOT_FOUND')
    if batch.estado == 'IMPORTADO':
        return batch
    if not isinstance(body, dict) or batch.estado != 'BORRADOR' or body.get('version') != batch.version or body.get('revisado') is not True:
        raise ProductionLaborError('Revisa los totales y confirma la versión actual.', code='HISTORY_CONFLICT')
    # Serialize against daily captures and other imports for the same people.
    person_ids = sorted({r[0] for r in db.session.query(LaborHistoryRow.personal_id).filter_by(lote_id=batch.id).all() if r[0]})
    for person_id in person_ids:
        ProductionLaborService._person(person_id, active_required=False, writable=True)
    current = evaluate(find(LaborHistoryFile, batch.archivo_id), batch.configuracion)
    if digest(current) != batch.huella_revision:
        raise ProductionLaborError('Las coincidencias cambiaron desde la revisión. Vuelve a revisar las columnas y los totales.', code='HISTORY_CONFLICT')
    if not batch.resumen['listas']:
        raise ProductionLaborError('No hay filas listas para importar. Corrige el Excel y vuelve a cargarlo.')
    LaborHistoryRow.query.filter_by(lote_id=batch.id, estado='LISTA').update({'estado': 'IMPORTADA'}, synchronize_session=False)
    batch.estado, batch.confirmado_por_id, batch.fecha_confirmacion = 'IMPORTADO', actor, utc_now()
    batch.auditoria = [*batch.auditoria, {'accion': 'IMPORTACION', 'actor_id': actor, 'fecha': utc_now().isoformat(), 'resumen': batch.resumen}]
    db.session.flush()
    return batch


def batch_payload(batch, rows=True, offset=0, pending=False):
    result = {'id': batch.id, 'archivo_id': batch.archivo_id, 'hoja': batch.hoja, 'estado': batch.estado,
        'version': batch.version, 'configuracion': batch.configuracion, 'resumen': batch.resumen}
    if rows:
        query = LaborHistoryRow.query.filter_by(lote_id=batch.id)
        if pending:
            query = query.filter_by(estado='PENDIENTE')
        total = query.count()
        values = query.order_by(LaborHistoryRow.fila_origen).offset(offset).limit(100).all()
        result.update({'filas': [{ 'fila': r.fila_origen, 'estado': r.estado, 'origen': r.datos_origen,
            'fecha': str(r.fecha_trabajo) if r.fecha_trabajo else None,
            'horas': str(r.horas) if r.horas is not None else None,
            'importe': str(r.importe) if r.importe is not None else None,
            'pendientes': r.pendientes, 'advertencias': r.advertencias} for r in values],
            'total': total, 'offset': offset, 'next_offset': offset + len(values) if offset + len(values) < total else None})
    return result
