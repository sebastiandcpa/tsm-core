"""Read-only work-order access by named invitation, separate from plant writes."""
from datetime import timedelta
from hashlib import sha256
from ipaddress import ip_address
import re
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
INVITATION_CODE = re.compile(r'[A-Za-z0-9_-]{32}')


def _expires_at(link):
    return link.created_at + LINK_DURATION


def _order(order_id, *, lock=False):
    order = db.session.get(CatalogoOT, order_id, with_for_update=lock, populate_existing=lock)
    if not order or order.archivado:
        raise ProgressError(sharing.UNAVAILABLE, 404)
    return order


def _serializer():
    return URLSafeSerializer(current_app.secret_key, salt='tsm-order-progress-link-v1')


def _invitation_claim(invitation):
    if INVITATION_CODE.fullmatch(invitation):
        return None, invitation
    if len(invitation) > 200:
        raise ValueError
    order_id, nonce = _serializer().loads(invitation)
    if type(order_id) is not int or not isinstance(nonce, str):
        raise ValueError
    return order_id, nonce


def cookie_name(invitation):
    return 'tsm_ot_guest_' + sha256(invitation.encode()).hexdigest()[:24]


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
                token=link.nonce if active else None)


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
        order_id, nonce = _invitation_claim(invitation)
    except (BadSignature, TypeError, ValueError):
        raise ProgressError(sharing.UNAVAILABLE, 404) from None
    if order_id is None:
        order_id = db.session.scalar(db.select(OrderProgressLink.ot_id).where(OrderProgressLink.nonce == nonce))
        if order_id is None:
            raise ProgressError(sharing.UNAVAILABLE, 404)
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
        raise ProgressError('Ese nombre no tiene autorización para ver los detalles de esta OT.', 403)
    try:
        ip = str(ip_address(remote_addr)).split('%', 1)[0]
    except ValueError:
        ip = None
    token = token_urlsafe(32)
    session_expiry = min(now + SESSION_DURATION, expires_at)
    db.session.add(OrderProgressSession(ot_id=order_id, token_digest=sha256(token.encode()).hexdigest(),
        link_nonce=link.nonce, name_key=name_key, name=allowed[name_key], ip=ip,
        user_agent=user_agent[:400], started_at=now, expires_at=session_expiry))
    return token, max(1, int((session_expiry - now).total_seconds()))


def authorize(invitation, token):
    error = ProgressError('Ingresa tu nombre para consultar el avance.', 401)
    try:
        order_id, nonce = _invitation_claim(invitation)
    except (BadSignature, TypeError, ValueError):
        raise error from None
    if token and sharing.TOKEN_PATTERN.fullmatch(token):
        visitor = OrderProgressSession.query.filter_by(token_digest=sha256(token.encode()).hexdigest(), ended_at=None).first()
        now = utc_now()
        if (visitor and visitor.expires_at > now and visitor.link_nonce == nonce
                and (order_id is None or visitor.ot_id == order_id)):
            link = db.session.get(OrderProgressLink, visitor.ot_id)
            if link and link.revoked_at is None and link.nonce == visitor.link_nonce and _expires_at(link) > now:
                return visitor, _order(visitor.ot_id)
    raise error


def consult(visitor, order, packing_id=None, as_of=None):
    packings = _packings(order.item).all()
    selected = next((p for p in packings if str(p.id) == packing_id), None) if packing_id is not None else next(iter(packings), None)
    if selected is None and packing_id is not None:
        raise ProgressError('El packing list no está disponible en esta OT.', 404)
    reports = {(report['date'], report['url']): report for packing in packings for report in sharing.reports(packing.id, as_of)}
    return dict(name=visitor.name, order=order.ot, selected_id=selected.id if selected else None,
                packings=[dict(id=packing.id, name=packing.nombre) for packing in packings],
                progress=sharing.shared_control('view', order, selected, as_of) if selected else None,
                reports=sorted(reports.values(), key=lambda report: report['date'], reverse=True))


def _summary_view(order):
    from read_models.order_read_model import get_order_summary
    summary = get_order_summary(order.item) or {}
    keys = ('description', 'client', 'site', 'origin', 'fechas', 'nota', 'dates')
    return {key: summary.get(key) for key in keys}


def detail(order):
    """Only the read-only fields published through the invitation to this OT."""
    from controllers.gestion_ot_controller import _build_tracking_summary
    from models.documento_seguimiento import DocumentoSeguimiento
    from models.notificacion import MensajeOTImportante
    from read_models.execution_read_model import order_incidents
    from services.ot_header_photo_service import cover_payload
    from services.packing_progress_service import order_packing_metrics
    from services.production_labor_service import labor_metrics
    from utils.schema_capabilities import get_schema_capabilities

    order_id = order.item
    tracking = _build_tracking_summary(order_id)
    schema = get_schema_capabilities()
    cover = cover_payload(order_id)
    labor = labor_metrics(order_id=order_id) if schema.supports_v6_production_labor else None
    documents = DocumentoSeguimiento.query.filter_by(ot_id=order_id).order_by(
        DocumentoSeguimiento.fecha_actualizacion.desc(), DocumentoSeguimiento.id.desc(),
    ).all() if schema.supports_tracking_documents_v2 else []

    from models.usuario import Usuario
    uploader_ids = {document.actualizado_por_id for document in documents if document.actualizado_por_id}
    uploaders = {user.id: user.nombre for user in Usuario.query.filter(Usuario.id.in_(uploader_ids))} if uploader_ids else {}

    messages = tracking['manual_messages']
    important = set()
    if messages and getattr(schema, 'supports_notifications', False):
        important = {row.bitacora_id for row in MensajeOTImportante.query.filter(
            MensajeOTImportante.bitacora_id.in_([event['id'] for event in messages]),
        )}

    def event_view(event):
        return dict(id=event['id'], text=event['mensaje'], date=event.get('fecha_creacion') or event.get('fecha'),
                    author=event.get('usuario_nombre'), important=event['id'] in important)

    return dict(
        number=order.ot, description=order.descripcion, client=order.cliente, status=order.estado,
        start=order.fecha_iniciado.isoformat() if order.fecha_iniciado else None,
        end=order.fecha_termino.isoformat() if order.fecha_termino else None,
        progress=tracking['overall_progress'], lots=tracking['lot_count'], completed=tracking['completed_count'],
        total=tracking['component_count'], packing=order_packing_metrics(order_id),
        cover={key: cover[key] for key in ('x', 'y', 'zoom', 'version')} if cover and cover['kind'] == 'photo' else None,
        personnel=[dict(name=person['name'], processes=person['processes']) for person in tracking['personnel']],
        labor=dict(days=labor['effective_days'], hours=float(labor['man_hours'])) if labor else None,
        # Sin enlaces a Drive: el enlace del personal ve y descarga todo dentro de TSM Core.
        photos=[dict(id=photo['id'], name=photo['name'], date=photo.get('effective_date'),
                     uploaded_by=photo.get('uploaded_by'),
                     updated_at=photo.get('updated_at'), capture_date=photo.get('capture_date'),
                     date_source=photo.get('date_source'))
                for photo in tracking['photos']],
        # El mismo expediente que ve el personal con sesión (Suministro y entrega, Fechas, Documento de origen).
        order=_summary_view(order),
        documents=[dict(id=document.id, name=document.nombre, category=document.categoria,
                        previewable=bool(document.es_previsualizable), mime_type=document.mime_type,
                        uploaded_by=uploaders.get(document.actualizado_por_id),
                        updated_at=document.fecha_actualizacion.isoformat() if document.fecha_actualizacion else None)
                   for document in documents],
        incidents=[{key: item[key] for key in ('id', 'description', 'state', 'reported_at', 'component_code')}
                   for item in order_incidents(order_id)] if schema.supports_v5_production_execution else [],
        history=[event_view(event) for event in tracking['audit_events']],
        messages=[event_view(event) for event in messages],
    )
