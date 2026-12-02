"""Purga de datos de seguridad vencidos (TSM-DB-002)."""
from datetime import datetime, timedelta, timezone

from db_config import db
from models.auth_security import AuthPasswordResetRequest, AuthSecurityEvent, AuthSession
from models.order_progress_access import OrderProgressLink, OrderProgressSession
from services.auth_security_service import last_successful_logins
from services.data_retention import purge

NOW = datetime(2027, 6, 1, 12, 0, tzinfo=timezone.utc)
OLD = NOW - timedelta(days=400)
RECENT = NOW - timedelta(days=10)


def _event(user_id, event_type, moment):
    return AuthSecurityEvent(
        user_id=user_id, normalized_username='viewer', ip_address='192.0.2.1',
        event_type=event_type, created_at=moment,
    )


def _seed(ids):
    viewer = ids['users']['viewer']
    admin = ids['users']['admin']
    db.session.add_all([
        _event(viewer, 'LOGIN_SUCCESS', OLD - timedelta(days=1)),
        _event(viewer, 'LOGIN_SUCCESS', OLD),  # último acceso: se conserva
        _event(viewer, 'LOGIN_FAILED', OLD),
        _event(viewer, 'LOGIN_FAILED', RECENT),
        AuthSession(token_hash='a' * 64, user_id=viewer, created_at=OLD,
                    revoked_at=NOW - timedelta(days=31)),
        AuthSession(token_hash='b' * 64, user_id=viewer, created_at=OLD,
                    revoked_at=NOW - timedelta(days=5)),
        AuthSession(token_hash='c' * 64, user_id=viewer, created_at=OLD),
        AuthPasswordResetRequest(user_id=viewer, normalized_username='viewer',
                                 status='COMPLETED', requested_at=OLD, completed_at=OLD),
        AuthPasswordResetRequest(user_id=viewer, normalized_username='viewer',
                                 status='PENDING', requested_at=OLD),
    ])
    db.session.add(OrderProgressLink(
        ot_id=ids['ot'], nonce='n' * 43, names=['Ana'], created_by=admin,
        created_at=OLD.replace(tzinfo=None),
    ))
    db.session.flush()
    naive_old = OLD.replace(tzinfo=None)
    db.session.add_all([
        OrderProgressSession(ot_id=ids['ot'], token_digest='d' * 64, link_nonce='n' * 43,
                             name_key='ana', name='Ana', user_agent='x',
                             started_at=naive_old, expires_at=naive_old,
                             ended_at=naive_old),
        OrderProgressSession(ot_id=ids['ot'], token_digest='e' * 64, link_nonce='n' * 43,
                             name_key='ana', name='Ana', user_agent='x',
                             started_at=RECENT.replace(tzinfo=None),
                             expires_at=RECENT.replace(tzinfo=None)),
    ])
    db.session.commit()


def test_la_simulacion_cuenta_y_no_borra(app, ids):
    with app.app_context():
        _seed(ids)

        results = dict(purge(db.session, NOW))
        db.session.rollback()

        assert list(results.values()) == [2, 1, 1, 1]
        assert AuthSecurityEvent.query.count() == 4
        assert AuthSession.query.count() == 3


def test_el_borrado_conserva_lo_vigente_y_el_ultimo_acceso(app, ids):
    with app.app_context():
        _seed(ids)
        viewer = ids['users']['viewer']

        purge(db.session, NOW, apply=True)
        db.session.commit()

        remaining = {(event.event_type, event.created_at.replace(tzinfo=None))
                     for event in AuthSecurityEvent.query}
        assert remaining == {
            ('LOGIN_SUCCESS', OLD.replace(tzinfo=None)),
            ('LOGIN_FAILED', RECENT.replace(tzinfo=None)),
        }
        assert last_successful_logins([viewer])[viewer].replace(tzinfo=None) == OLD.replace(tzinfo=None)
        assert {session.token_hash[0] for session in AuthSession.query} == {'b', 'c'}
        assert [request.status for request in AuthPasswordResetRequest.query] == ['PENDING']
        assert [visit.token_digest[0] for visit in OrderProgressSession.query] == ['e']
