"""Read-only work-order access by named invitation, separate from plant writes."""
from datetime import timedelta
from hashlib import sha256
from ipaddress import ip_address
from secrets import token_urlsafe
from unicodedata import category, normalize

from flask import current_app
from itsdangerous import BadSignature, URLSafeSerializer

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.order_progress_access import OrderProgressLink, OrderProgressSession
from models.packing_progress import PackingProgress
from models.produccion import PackingList, utc_now
from services import packing_progress_sharing as sharing
from services.packing_progress_service import ProgressError


LINK_DURATION = timedelta(days=3)
SESSION_DURATION = timedelta(hours=12)
EXPIRED_LINK = 'Este enlace de la OT venció. Solicita uno nuevo al administrador.'


def _expires_at(link):
    return link.created_at + LINK_DURATION


def _order(order_id, *, lock=False):
    order = db.session.get(CatalogoOT, order_id, with_for_update=lock, populate_existing=lock)
    if not order or order.archivado:
        raise ProgressError(sharing.UNAVAILABLE, 404)
    return order


def _serializer():
    return URLSafeSerializer(current_app.secret_key, salt='tsm-order-progress-link-v1')


def _name(value):
    if not isinstance(value, str) or len(value) > 500:
        return None
    name = ' '.join(normalize('NFKC', value).split())
    if (not 2 <= len(name) <= 120 or len(name.casefold()) > 200
            or not any(c.isalpha() for c in name)
            or any(c not in " -.'’" and category(c)[0] not in ('L', 'M') for c in name)):
        return None
    return name


def _name_key(name):
    # Accept accent-free typing on phones while preserving the distinct letter ñ.
    return normalize('NFC', normalize('NFD', name.casefold()).replace('\u0301', ''))


def _packings(order_id):
    return (PackingList.query.join(PackingProgress, PackingProgress.pl_id == PackingList.id)
            .filter(PackingList.ot_id == order_id, PackingList.archivado.is_(False))
            .order_by(PackingList.orden, PackingList.id))


def settings(order_id):
    _order(order_id)
    link = db.session.get(OrderProgressLink, order_id)
    expires_at = _expires_at(link) if link else None
    expired = bool(expires_at and expires_at <= utc_now() and link.revoked_at is None)
    active = bool(link and link.revoked_at is None and not expired)
    return dict(active=active, expired=expired, expires_at=_iso(expires_at), names=link.names if link else [],
                token=_serializer().dumps([order_id, link.nonce]) if active else None)


def manage(order_id, payload, actor):
    _order(order_id, lock=True)
    if not isinstance(payload, dict):
        raise ProgressError('Solicitud inválida.')
    link = db.session.get(OrderProgressLink, order_id)
    now = utc_now()
    active_sessions = OrderProgressSession.query.filter_by(ot_id=order_id, ended_at=None).filter(OrderProgressSession.expires_at > now)
    if payload.get('action') == 'revoke':
        if link and link.revoked_at is None:
            link.revoked_at = now
            active_sessions.update({'ended_at': now}, synchronize_session=False)
        return
    if payload.get('action') != 'save':
        raise ProgressError('Acción de acceso inválida.')
    raw_names = payload.get('names')
    if not isinstance(raw_names, list) or not 1 <= len(raw_names) <= 100:
        raise ProgressError('Agrega entre 1 y 100 nombres autorizados.')
    names = [_name(value) for value in raw_names]
    if any(name is None for name in names):
        raise ProgressError('Revisa los nombres. Se admiten letras, espacios, puntos, guiones y apóstrofes.')
    keys = [_name_key(name) for name in names]
    if len(keys) != len(set(keys)):
        raise ProgressError('Quita los nombres repetidos de la lista.')
    renew = not link or link.revoked_at is not None or _expires_at(link) <= now
    if renew:
        if _packings(order_id).first() is None:
            raise ProgressError('Crea al menos un control de avance en esta OT antes de generar el enlace.', 409)
        if not link:
            link = OrderProgressLink(ot_id=order_id)
            db.session.add(link)
        link.nonce = token_urlsafe(24)
        link.created_by = actor.id
        link.created_at = now
        link.revoked_at = None
    link.names = names
    if not renew:
        active_sessions = active_sessions.filter(OrderProgressSession.name_key.not_in(keys))
    active_sessions.update({'ended_at': now}, synchronize_session=False)


def _iso(value):
    return value.isoformat() + 'Z' if value else None


def audit(order_id):
    _order(order_id)
    return [dict(id=row.id, name=row.name, ip=row.ip, user_agent=row.user_agent,
                 started_at=_iso(row.started_at), expires_at=_iso(row.expires_at), ended_at=_iso(row.ended_at))
            for row in OrderProgressSession.query.filter_by(ot_id=order_id)
            .order_by(OrderProgressSession.started_at.desc(), OrderProgressSession.id.desc()).limit(100)]


def start(invitation, payload, remote_addr, user_agent):
    try:
        order_id, nonce = _serializer().loads(invitation)
        if type(order_id) is not int or not isinstance(nonce, str):
            raise ValueError
    except (BadSignature, TypeError, ValueError):
        raise ProgressError(sharing.UNAVAILABLE, 404) from None
    _order(order_id, lock=True)
    link = db.session.get(OrderProgressLink, order_id)
    if not link or link.revoked_at is not None or link.nonce != nonce:
        raise ProgressError(sharing.UNAVAILABLE, 404)
    now = utc_now()
    expires_at = _expires_at(link)
    if expires_at <= now:
        raise ProgressError(EXPIRED_LINK, 410)
    name = _name(payload.get('name')) if isinstance(payload, dict) else None
    name_key = _name_key(name) if name is not None else ''
    allowed = {_name_key(value): value for value in link.names}
    if name_key not in allowed:
        raise ProgressError('Ese nombre no está autorizado para esta OT.', 403)
    try:
        ip = str(ip_address(remote_addr)).split('%', 1)[0]
    except ValueError:
        ip = None
    token = token_urlsafe(32)
    db.session.add(OrderProgressSession(ot_id=order_id, token_digest=sha256(token.encode()).hexdigest(),
        link_nonce=link.nonce, name_key=name_key, name=allowed[name_key], ip=ip,
        user_agent=user_agent[:400], started_at=now, expires_at=min(now + SESSION_DURATION, expires_at)))
    return token


def authorize(token):
    if sharing.TOKEN_PATTERN.fullmatch(token):
        visitor = OrderProgressSession.query.filter_by(token_digest=sha256(token.encode()).hexdigest(), ended_at=None).first()
        now = utc_now()
        if visitor and visitor.expires_at > now:
            link = db.session.get(OrderProgressLink, visitor.ot_id)
            if link and link.revoked_at is None and link.nonce == visitor.link_nonce and _expires_at(link) > now:
                return visitor, _order(visitor.ot_id)
    raise ProgressError('Ingresa tu nombre para consultar el avance.', 401)


def consult(visitor, order, packing_id=None, as_of=None):
    packings = _packings(order.item).all()
    selected = next((p for p in packings if str(p.id) == packing_id), None) if packing_id is not None else next(iter(packings), None)
    if selected is None:
        raise ProgressError('El packing list no está disponible en esta OT.', 404)
    reports = {(report['date'], report['url']): report for packing in packings for report in sharing.reports(packing.id, as_of)}
    return dict(name=visitor.name, order=order.ot, selected_id=selected.id,
                packings=[dict(id=packing.id, name=packing.nombre) for packing in packings],
                progress=sharing.shared_control('view', order, selected, as_of),
                reports=sorted(reports.values(), key=lambda report: report['date'], reverse=True))
