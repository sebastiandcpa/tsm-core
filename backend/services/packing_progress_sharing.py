"""Revocable links scoped to a single control and explicit Drive report dates."""
from hashlib import sha256
import re
from secrets import token_urlsafe
from urllib.parse import urlsplit

from db_config import db
from models.packing_progress import PackingProgress, PackingProgressLink, PackingProgressPhotoReport
from models.produccion import PackingList, utc_now
from services import packing_progress_service as progress
from services.production_lifecycle import LifecycleError, assert_production_writable, is_closed_state, lifecycle_state
from utils.plant_time import plant_day


UNAVAILABLE = 'El enlace de avance no está disponible.'
TOKEN_PATTERN = re.compile(r'[A-Za-z0-9_-]{43}')
DRIVE_FILE = re.compile(r'/file/d/[A-Za-z0-9_-]+(?:/(?:view|preview|edit))?/?')


def _link_info(link):
    return dict(id=link.id, mode=link.mode, label=link.label,
                active=link.revoked_at is None, created_at=link.created_at.isoformat() + 'Z')


def reports(pl_id, as_of=None):
    query = PackingProgressPhotoReport.query.filter_by(pl_id=pl_id)
    if as_of:
        query = query.filter(PackingProgressPhotoReport.report_date <= progress.parse_date(as_of))
    return [dict(date=r.report_date.isoformat(), url=r.url)
            for r in query.order_by(PackingProgressPhotoReport.report_date.desc())]


def settings(order_id, pl_id):
    progress.context(order_id, pl_id)
    links = PackingProgressLink.query.filter_by(pl_id=pl_id, mode='plant').order_by(PackingProgressLink.id.desc())
    return dict(links=[_link_info(link) for link in links], reports=reports(pl_id))


def manage(order_id, pl_id, payload, actor):
    if not isinstance(payload, dict):
        raise progress.ProgressError('Solicitud inválida.')
    order, packing = progress.context(order_id, pl_id, lock=True)
    action = payload.get('action')
    if (order.archivado or packing.archivado) and action not in ('revoke', 'remove_report'):
        raise progress.ProgressError('La OT o el packing list está archivado.', 409)
    if not db.session.get(PackingProgress, pl_id):
        raise progress.ProgressError('Crea el control de avance antes de compartirlo.', 409)
    if action == 'create':
        mode, label = payload.get('mode'), payload.get('label')
        if mode != 'plant' or not isinstance(label, str) or not 1 <= len(label.strip()) <= 100:
            raise progress.ProgressError('Indica el tipo de enlace y el nombre de su destinatario.')
        token = token_urlsafe(32)
        db.session.add(PackingProgressLink(pl_id=pl_id, token_digest=sha256(token.encode()).hexdigest(),
            mode=mode, label=label.strip(), created_by=actor.id))
        return token
    if action == 'revoke':
        link_id = payload.get('link_id')
        if type(link_id) is not int:
            raise progress.ProgressError('Selecciona un enlace válido.')
        link = PackingProgressLink.query.filter_by(id=link_id, pl_id=pl_id).one_or_none()
        if link is None:
            raise progress.ProgressError(UNAVAILABLE, 404)
        if link.revoked_at is None:
            link.revoked_at = utc_now()
        return None
    if action in ('save_report', 'remove_report'):
        day = progress.parse_date(payload.get('date'))
        report = db.session.get(PackingProgressPhotoReport, (pl_id, day))
        if action == 'remove_report':
            if report:
                db.session.delete(report)
            return None
        url = payload.get('url')
        if not isinstance(url, str) or not 1 <= len(url.strip()) <= 2048:
            raise progress.ProgressError('Pega un enlace de archivo de Google Drive.')
        url = url.strip()
        try:
            parts = urlsplit(url)
        except ValueError:
            raise progress.ProgressError('Pega un enlace de archivo de Google Drive.') from None
        if (parts.scheme != 'https' or parts.netloc.lower() != 'drive.google.com'
                or not DRIVE_FILE.fullmatch(parts.path) or any(c.isspace() for c in url)):
            raise progress.ProgressError('Pega un enlace de archivo de Google Drive (drive.google.com/file/d/…).')
        if report:
            report.url = url
        else:
            db.session.add(PackingProgressPhotoReport(pl_id=pl_id, report_date=day, url=url))
        return None
    raise progress.ProgressError('Acción de enlaces inválida.')


def authorize(token):
    if not TOKEN_PATTERN.fullmatch(token):
        raise progress.ProgressError(UNAVAILABLE, 404)
    link = PackingProgressLink.query.filter_by(token_digest=sha256(token.encode()).hexdigest(), revoked_at=None, mode='plant').one_or_none()
    if not link:
        raise progress.ProgressError(UNAVAILABLE, 404)
    packing = db.session.get(PackingList, link.pl_id)
    order, packing = progress.context(packing.ot_id, link.pl_id)
    if order.archivado or packing.archivado:
        raise progress.ProgressError(UNAVAILABLE, 404)
    return link, order, packing


def _daily_changes(events):
    days = {}
    for event in reversed(events):
        day = days.setdefault(event['date'], dict(date=event['date'], entries=0, before=event['before']))
        day['entries'] += 1
        day['after'] = event['after']
    result = []
    for day in reversed(days.values()):
        before = {r['id']: r for r in (day['before'] or {}).get('rows', []) if r['included']}
        after = {r['id']: r for r in day['after']['rows'] if r['included']}
        changes = []
        for row_id in dict.fromkeys([*after, *before]):
            old, new = before.get(row_id), after.get(row_id)
            delta = {s: (new['counts'][s] if new else 0) - (old['counts'][s] if old else 0) for s in progress.STATES}
            if any(delta.values()):
                changes.append(dict(id=row_id, code=(new or old)['code'], location=(new or old)['location'], delta=delta))
        result.append(dict(date=day['date'], entries=day['entries'], changes=changes))
    return result


def shared_control(mode, order, packing, as_of=None, *, label=None):
    internal = progress.read(order.item, packing.id, as_of, include_source=mode == 'plant')
    history = internal['history']
    started_on = packing.fecha_inicio_real or order.fecha_iniciado
    start = started_on.isoformat() if started_on else (history[-1]['date'] if history else None)
    if as_of:
        cutoff = progress.parse_date(as_of).isoformat()
        history = [event for event in history if event['date'] <= cutoff]
    data = {key: internal[key] for key in ('order', 'packing_name', 'site', 'summary', 'version', 'exists_at_date', 'structures')}
    data.update(mode=mode, client=internal['client'], start_date=start,
                updated_at=history[0]['registered_at'] + 'Z' if history else None,
                rows=[{**{key: row[key] for key in ('id', 'code', 'description', 'location', 'profile', 'quantity', 'weight', 'counts')},
                       'section': row.get('section')}
                      for row in internal['rows'] if row['included']],
                days=_daily_changes(history), reports=reports(packing.id, as_of),
                last_saved={
                    'published': {key: value for key, value in (internal['last_saved']['published'] or {}).items()
                                  if key != 'user'} or None,
                    # Del borrador, sólo la hora: sus movimientos no se publican hasta cerrar la jornada.
                    'draft': {key: value for key, value in (internal['last_saved']['draft'] or {}).items()
                              if key != 'change'} or None,
                })
    if mode == 'plant':
        data.update(label=label, packing_version=packing.version,
                    can_edit=not as_of and not internal['reconciliation'] and not is_closed_state(lifecycle_state(order.item)))
    return data


def record(token, payload):
    link, order, packing = authorize(token)
    try:
        assert_production_writable(order.item)
    except LifecycleError as error:
        raise progress.ProgressError(str(error), 409) from None
    # Recheck revocation after taking the same packing lock as the manager.
    progress.context(order.item, packing.id, lock=True)
    db.session.refresh(link)
    if link.revoked_at is not None:
        raise progress.ProgressError(UNAVAILABLE, 404)
    fields = {'action', 'expected_version', 'packing_version', 'retry_key', 'observation', 'rows', 'move'}
    if not isinstance(payload, dict) or set(payload) - fields or payload.get('action') not in ('save', 'move'):
        raise progress.ProgressError('El enlace de planta solo permite actualizar distribuciones y observaciones.')
    rows = payload.get('rows', [])
    if not isinstance(rows, list) or any(not isinstance(row, dict) or set(row) != {'id', 'counts'} for row in rows):
        raise progress.ProgressError('El enlace de planta solo permite actualizar distribuciones y observaciones.')
    progress.execute(order.item, packing.id, {**payload, 'date': plant_day().isoformat()}, share_link=link)
