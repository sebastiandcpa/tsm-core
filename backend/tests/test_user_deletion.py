"""Deleting an account is not the same as deactivating it.

These cover the boundary: accounts that never touched operations can be
erased, anything carrying attribution cannot, and no admin can erase
themselves or the last active administrator.
"""

from werkzeug.security import generate_password_hash

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.usuario import RolSistema, Usuario


def _make_user(username, role_key='comercial'):
    user = Usuario(
        username=username,
        nombre=username.title(),
        password_hash=generate_password_hash('temporal-123'),
        rol='viewer',
        activo=True,
    )
    role = RolSistema.query.filter_by(clave=role_key).first()
    if role:
        user.roles = [role]
    db.session.add(user)
    db.session.commit()
    return user.id


def test_deletes_untouched_account(app, login):
    with app.app_context():
        target = _make_user('descartable')

    client = login('admin')
    preview = client.get(f'/api/v1/users/{target}/deletion-preview')
    assert preview.status_code == 200, preview.get_json()
    assert preview.get_json()['data']['deletable'] is True

    response = client.delete(f'/api/v1/users/{target}')
    assert response.status_code == 200, response.get_json()
    with app.app_context():
        assert db.session.get(Usuario, target) is None


def test_refuses_account_with_operational_history(app, login, ids):
    with app.app_context():
        target = _make_user('conhistoria')
        work_order = db.session.get(CatalogoOT, ids['ot'])
        work_order.archivado_por_id = target
        db.session.commit()

    client = login('admin')
    preview = client.get(f'/api/v1/users/{target}/deletion-preview').get_json()['data']
    assert preview['deletable'] is False
    assert preview['reference_count'] >= 1

    response = client.delete(f'/api/v1/users/{target}')
    assert response.status_code == 409, response.get_json()
    assert response.get_json()['error']['code'] == 'USER_HAS_HISTORY'
    with app.app_context():
        assert db.session.get(Usuario, target) is not None


def test_refuses_self_deletion(login, ids):
    client = login('admin')
    response = client.delete(f"/api/v1/users/{ids['users']['admin']}")
    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'SELF_DELETE'


def test_requires_users_manage(login, app):
    with app.app_context():
        target = _make_user('sinpermiso')
    client = login('viewer')
    assert client.delete(f'/api/v1/users/{target}').status_code in (401, 403)
