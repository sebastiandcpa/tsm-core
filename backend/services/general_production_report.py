"""Read-only, multi-OT production evidence and printable general reports.

Registration timestamps are never expanded into invented daily production.
Only explicitly selected columns leave this service; labor rates/costs do not.
"""
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from hashlib import sha256

from flask import current_app

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AvanceElementoProceso, ComponenteOT, EventoProduccion, FotoSeguimientoCaptura,
    ProcesoProduccion, RegistroTareoProduccion,
)
from models.simple_production import SimpleProductionEvent
from services.written_report_builder import _env, _css, _ROOT
from utils.plant_time import PLANT_UTC_OFFSET, plant_day
from utils.schema_capabilities import get_schema_capabilities

KINDS = {'daily': 'Parte diario de producción', 'period': 'Informe de avance de producción'}
MAX_ACTIVITIES = 1000


def report_dates(start, end):
    try:
        first, last = date.fromisoformat(start), date.fromisoformat(end)
        if first.isoformat() != start or last.isoformat() != end:
            raise ValueError()
    except (ValueError, TypeError):
        raise ValueError('Selecciona fechas válidas en formato AAAA-MM-DD.') from None
    if last < first or (last - first).days > 366:
        raise ValueError('Selecciona un período ordenado de hasta 367 días.')
    return first, last


def _bounded(query, limit=MAX_ACTIVITIES):
    rows = query.limit(limit + 1).all()
    if len(rows) > limit:
        raise ValueError('Hay demasiados registros. Reduce el período o selecciona menos OTs.')
    return rows


def general_report_source(start, end, order_ids=None):
    first, last = report_dates(start, end)
    since = datetime.combine(first, time.min) - PLANT_UTC_OFFSET
    until = datetime.combine(last + timedelta(days=1), time.min) - PLANT_UTC_OFFSET
    caps = get_schema_capabilities()
    orders = _bounded(db.session.query(CatalogoOT.item, CatalogoOT.ot, CatalogoOT.descripcion).order_by(CatalogoOT.ot), 10000)
    catalog = {o.item: {'id': o.item, 'number': o.ot, 'project': o.descripcion or ''} for o in orders}
    if order_ids is not None and (not order_ids or any(i not in catalog for i in order_ids)):
        raise ValueError('Selecciona al menos una OT válida.')
    activities, photos, notices = [], [], []

    def scoped(query, column):
        return query.filter(column.in_(order_ids)) if order_ids is not None else query

    def add(key, ot_id, day, process, detail, status, observations='', basis='work'):
        if ot_id not in catalog:
            return
        activities.append(dict(id=key, orderId=ot_id, date=day.isoformat(), process=process or '',
            work=detail or '', status=status, observations=observations or '', dateBasis=basis, origin=key.split(':')[0]))

    if caps.supports_v5_production_execution:
        query = db.session.query(EventoProduccion, ComponenteOT.marca, ProcesoProduccion.nombre).join(
            AvanceElementoProceso, AvanceElementoProceso.id == EventoProduccion.avance_id).join(
            ComponenteOT, ComponenteOT.id == AvanceElementoProceso.componente_id).join(
            ProcesoProduccion, ProcesoProduccion.id == AvanceElementoProceso.proceso_id).filter(
            EventoProduccion.fecha_hora >= since, EventoProduccion.fecha_hora < until)
        labels = {'PROCESS_STARTED': 'Inicio registrado', 'PRODUCTION_PROGRESS_RECORDED': 'Avance registrado',
                  'PRODUCTION_ADJUSTED': 'Ajuste registrado', 'PROCESS_COMPLETED': 'Término registrado',
                  'PROCESS_PAUSED': 'Pausa registrada', 'PROCESS_RESUMED': 'Reanudación registrada'}
        for event, mark, process in _bounded(scoped(query, EventoProduccion.ot_id).filter(
                EventoProduccion.tipo_evento.in_(labels)).order_by(EventoProduccion.id)):
            payload = event.payload_json or {}
            # Team/session administration does not establish manufacturing work.
            if event.tipo_evento not in labels:
                continue
            detail = f'{mark}: {labels.get(event.tipo_evento, "Declaración de ejecución")}.'
            if event.cantidad_delta is not None:
                detail += f' Variación registrada: {event.cantidad_delta.normalize():f} unidades.'
            observations = event.motivo or payload.get('observation') or ''
            if payload.get('entry_mode'):
                detail += ' Fechas declaradas; sin distribución diaria de cantidades.'
                for field, label in [('real_start', 'Inicio'), ('real_end', 'Término')]:
                    value = payload.get(field) or (payload.get('after') or {}).get(field)
                    if value:
                        observations += f' {label}: {value}.'
            add(f'event:{event.id}', event.ot_id, plant_day(event.fecha_hora), process, detail,
                labels.get(event.tipo_evento, 'Declarado'), observations, 'registration')
    else:
        notices.append('Los eventos de ejecución no están disponibles en esta versión de la base.')

    if caps.supports_simple_production:
        query = SimpleProductionEvent.query.filter(SimpleProductionEvent.registered_at >= since,
                                                     SimpleProductionEvent.registered_at < until,
                                                     SimpleProductionEvent.command.in_(['record', 'note', 'details']))
        for event in _bounded(scoped(query, SimpleProductionEvent.ot_id).order_by(SimpleProductionEvent.id)):
            payload = event.payload or {}
            before, after = payload.get('before') or {}, payload.get('after') or {}
            if event.command == 'record':
                old = {str(x['id']): x for x in before.get('items', [])}
                for item in after.get('items', []):
                    previous = old.get(str(item['id']))
                    if previous is None:
                        continue
                    delta = Decimal(str(item['completed'])) - Decimal(str(previous['completed']))
                    if delta:
                        add(f'simple:{event.id}:{item["id"]}', event.ot_id, plant_day(event.registered_at), '',
                            f'{item["description"]}. Variación registrada: {delta.normalize():f} {item["unit"]}.',
                            'Avance registrado' if delta > 0 else 'Corrección registrada', payload.get('reason', ''), 'registration')
            elif event.command == 'note' and payload.get('reason'):
                add(f'simple:{event.id}', event.ot_id, plant_day(event.registered_at), '', payload['reason'],
                    'Nota registrada', basis='registration')
            elif event.command == 'details':
                add(f'simple:{event.id}', event.ot_id, plant_day(event.registered_at), '',
                    'Actualización de responsable o fechas de fabricación; revisar antes de informar trabajo.',
                    'Revisar', payload.get('reason', ''), 'registration')

    if caps.supports_v6_production_labor:
        # Do not select the labor model: it contains payroll and cost snapshots.
        query = db.session.query(RegistroTareoProduccion.ot_id, RegistroTareoProduccion.fecha_trabajo,
            ProcesoProduccion.nombre, RegistroTareoProduccion.nota).outerjoin(
            ProcesoProduccion, ProcesoProduccion.id == RegistroTareoProduccion.proceso_id).filter(
            RegistroTareoProduccion.activo.is_(True), RegistroTareoProduccion.ot_id.isnot(None),
            RegistroTareoProduccion.fecha_trabajo.between(first, last)).distinct()
        for ot_id, day, process, note in _bounded(scoped(query, RegistroTareoProduccion.ot_id).order_by(
                RegistroTareoProduccion.fecha_trabajo, RegistroTareoProduccion.ot_id, ProcesoProduccion.nombre, RegistroTareoProduccion.nota)):
            fingerprint = sha256(f'{process}\0{note}'.encode('utf-8')).hexdigest()[:16]
            key = f'labor:{ot_id}:{day}:{fingerprint}'
            add(key, ot_id, day, process, note or '', 'Actividad declarada' if note else 'Completar descripción',
                'Nota de tareo; no acredita cantidad fabricada.')

    if caps.supports_tracking_photo_capture_date:
        query = db.session.query(FotoSeguimientoCaptura).filter(FotoSeguimientoCaptura.fecha_captura >= since,
            FotoSeguimientoCaptura.fecha_captura < until)
        published = _bounded(scoped(query, FotoSeguimientoCaptura.ot_id).order_by(
            FotoSeguimientoCaptura.orden, FotoSeguimientoCaptura.id))
        processes = {}
        if caps.supports_photo_inbox and published:
            from models.photo_inbox import PhotoInbox
            entries = _bounded(db.session.query(PhotoInbox.drive_file_id, ProcesoProduccion.nombre,
                ProcesoProduccion.orden).join(ProcesoProduccion, ProcesoProduccion.id == PhotoInbox.proceso_id).filter(
                PhotoInbox.drive_file_id.in_([photo.drive_file_id for photo in published]),
                PhotoInbox.estado == 'PUBLICADA'), 1000)
            processes = {p[0]: (p[1], p[2]) for p in entries}
        for photo in published:
            name, rank = processes.get(photo.drive_file_id, ('', 999))
            photos.append(dict(id=f'published:{photo.id}', imageId=photo.drive_file_id, orderId=photo.ot_id,
                date=plant_day(photo.fecha_captura).isoformat(), process=name, processOrder=rank,
                name=photo.nombre, title='', description='', hidden=True,
                source=f'/reporte/api/fotos/{photo.ot_id}/drive/{photo.drive_file_id}', origin='published'))
    if len(activities) > MAX_ACTIVITIES:
        raise ValueError('Hay demasiadas actividades. Reduce el período o selecciona menos OTs.')
    active = {a['orderId'] for a in activities} | {p['orderId'] for p in photos}
    for order in catalog.values():
        order['hasActivity'] = order['id'] in active
    activities.sort(key=lambda a: (a['date'], catalog[a['orderId']]['number'], a['process'], a['id']))
    photos.sort(key=lambda p: (p['date'], catalog[p['orderId']]['number'], p['processOrder'], p['id']))
    notices.append('Las fechas de registro se identifican para revisión. El acumulado actual de una OT no se distribuye entre días. Las fotos sin fecha de captura no se incorporan automáticamente.')
    return dict(orders=list(catalog.values()), activities=activities, photos=photos, notices=notices,
                example=current_app.config.get('GENERAL_REPORT_DEMO') is True)


def validate_general_report(value, *, preview=False):
    if not isinstance(value, dict) or value.get('kind') not in KINDS:
        raise ValueError('Selecciona una plantilla válida.')
    first, last = report_dates(value.get('start'), value.get('end'))
    if value['kind'] == 'daily' and first != last:
        raise ValueError('El parte diario debe corresponder a un solo día.')
    result = dict(kind=value['kind'], start=first.isoformat(), end=last.isoformat())
    def text(row, key, maximum):
        val = row.get(key, '')
        if not isinstance(val, str) or len(val) > maximum:
            raise ValueError(f'Revisa {key}: admite hasta {maximum} caracteres.')
        return val.strip()
    for key, size in [('title', 160), ('summary', 4000), ('notes', 3000), ('preparedBy', 150)]:
        result[key] = text(value, key, size)
    result['title'] = result['title'] or KINDS[result['kind']]
    if result['kind'] == 'period' and result['title'] == 'Informe de producción por período':
        result['title'] = KINDS['period']
    result['example'] = value.get('example') is True
    scope = value.get('scope', 'all')
    ids = value.get('orderIds', [])
    if scope not in ('all', 'selected') or not isinstance(ids, list) or len(ids) > 1000 or any(type(i) is not int or i <= 0 for i in ids):
        raise ValueError('La selección de OTs no es válida.')
    if scope == 'selected' and not ids:
        raise ValueError('Selecciona al menos una OT.')
    result.update(scope=scope, orderIds=list(dict.fromkeys(ids)))
    known = {r.item: r for r in db.session.query(CatalogoOT).filter(CatalogoOT.item.in_(ids)).all()} if ids else {}
    if len(known) != len(set(ids)):
        raise ValueError('Una de las OTs seleccionadas ya no existe.')
    result['activities'], result['photos'] = [], []
    seen = set()
    for collection, limit in [('activities', MAX_ACTIVITIES), ('photos', 40)]:
        rows = value.get(collection, [])
        if not isinstance(rows, list) or len(rows) > limit:
            raise ValueError(f'El informe admite hasta {limit} registros en {collection}.')
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError('Hay un registro inválido en el informe.')
            key = text(row, 'id', 200)
            if not key or (collection, key) in seen:
                raise ValueError('Cada registro debe tener una identidad única.')
            seen.add((collection, key))
            day = text(row, 'date', 10)
            report_dates(day, day)
            ot_id = row.get('orderId')
            if not first.isoformat() <= day <= last.isoformat() or type(ot_id) is not int or ot_id <= 0:
                raise ValueError('Cada registro necesita una fecha del período y una OT válida.')
            if scope == 'selected' and ot_id not in ids:
                raise ValueError('Un registro pertenece a una OT fuera de la selección.')
            if ot_id not in known:
                known[ot_id] = db.session.get(CatalogoOT, ot_id)
            order = known[ot_id]
            if order is None:
                raise ValueError('La OT de un registro ya no existe.')
            clean = dict(id=key, date=day, orderId=ot_id, order=order.ot,
                         project=text(row, 'project', 500) if 'project' in row else (order.descripcion or '')[:500],
                         process=text(row, 'process', 100))
            if collection == 'activities':
                clean.update(work=text(row, 'work', 1500), status=text(row, 'status', 100),
                    observations=text(row, 'observations', 1000), dateBasis=row.get('dateBasis', 'manual'))
                if clean['dateBasis'] not in ('registration', 'work', 'manual'):
                    raise ValueError('La procedencia de la fecha no es válida.')
                if not preview and not clean['work']:
                    raise ValueError('Completa el trabajo realizado o retira las filas vacías antes de generar.')
            else:
                hidden = row.get('hidden', False)
                if not isinstance(hidden, bool):
                    raise ValueError('La visibilidad de la fotografía no es válida.')
                clean.update(title=text(row, 'title', 150), description=text(row, 'description', 600),
                             imageId=text(row, 'imageId', 150), hidden=hidden)
            result[collection].append(clean)
    if not preview and not result['activities'] and not any(not p['hidden'] for p in result['photos']):
        raise ValueError('Agrega al menos un trabajo o una fotografía antes de generar.')
    return result


def build_general_report_html(report, logo, *, images=None, preview=False):
    groups = defaultdict(lambda: dict(activities=[], photos=[]))
    for item in report['activities']:
        groups[item['orderId']]['activities'].append(item)
    for item in report['photos']:
        if not item['hidden']:
            groups[item['orderId']]['photos'].append(item)
    rows = []
    def day_label(value):
        return date.fromisoformat(value).strftime('%d/%m/%Y')

    for order_id, content in sorted(groups.items(), key=lambda kv: (kv[1]['activities'] or kv[1]['photos'])[0]['order']):
        identity = (content['activities'] or content['photos'])[0]
        photos = [dict(photo, number=index + 1, date_label=day_label(photo['date']))
                  for index, photo in enumerate(content['photos'])]
        activities = []
        for item in sorted(content['activities'], key=lambda row: row['date']):
            references = [photo['number'] for photo in photos if item['process'].strip()
                          and photo['date'] == item['date']
                          and photo['process'].strip().casefold() == item['process'].strip().casefold()]
            activities.append(dict(item, date_label=day_label(item['date']), photo_refs=references))
        days = [item['date'] for item in content['activities'] + content['photos']]
        since, until = min(days), max(days)
        rows.append(dict(orderId=order_id, order=identity['order'], project=identity['project'],
                         since=day_label(since), until=day_label(until), activities=activities, photos=photos))
    return _env.get_template('general_production.html').render(report=report, groups=rows, preview=preview,
        logo=logo if str(logo).startswith('data:image/') else f'data:image/png;base64,{logo}',
        images=images or {}, css=_css() + (_ROOT / 'general_production.css').read_text(encoding='utf-8'))
