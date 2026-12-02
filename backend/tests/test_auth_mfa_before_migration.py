"""Antes de la migración 20261202_0107 el ingreso sigue con la contraseña.

La imagen nueva puede quedar publicada antes de migrar la base: no debe
consultar ``auth_mfa_factors`` ni dejar a nadie fuera.
"""
from db_config import db
from models.auth_security import AuthMfaFactor
from services import mfa_service


def test_login_works_and_mfa_reports_unavailable_without_the_migration(client, app, monkeypatch):
    monkeypatch.setenv('MFA_REQUIRED_FOR_ADMINS', 'true')
    with app.app_context():
        assert not mfa_service.available()
        # Ni siquiera con la tabla vacía de create_all() se consulta: la capacidad manda.
        assert db.session.query(AuthMfaFactor).count() == 0

    login = client.post('/api/v1/auth/login', json={'username': 'admin', 'password': 'valid-password'})
    assert login.status_code == 200, login.get_json()
    assert login.get_json()['data']['authenticated'] is True
    assert not login.get_json()['data'].get('mfa_enrollment_required')

    status = client.get('/api/v1/auth/mfa')
    assert status.status_code == 200
    assert status.get_json()['data']['available'] is False
    assert client.post('/api/v1/auth/mfa/setup').status_code == 503
    assert client.post('/api/v1/auth/mfa/confirm', json={'code': '123456'}).status_code == 503
