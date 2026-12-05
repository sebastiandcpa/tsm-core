"""app.tsmcore.com (dominio anterior del MES) redirige a mes.tsmcore.com."""

from utils.host_redirect import legacy_redirect_url

LEGACY = frozenset({'app.tsmcore.com'})
TARGET = 'mes.tsmcore.com'


def _url(host, method='GET', path='/'):
    return legacy_redirect_url(host, method, path, legacy=LEGACY, target=TARGET)


def test_navigation_keeps_path_and_query():
    assert _url('app.tsmcore.com', path='/ordenes/12?tab=avance') == (
        'https://mes.tsmcore.com/ordenes/12?tab=avance'
    )


def test_flask_trailing_question_mark_is_dropped():
    assert _url('app.tsmcore.com', path='/login?') == 'https://mes.tsmcore.com/login'


def test_host_with_port_and_uppercase_still_matches():
    assert _url('APP.tsmcore.com:443', 'HEAD', '/') == 'https://mes.tsmcore.com/'


def test_mutations_are_not_redirected():
    assert _url('app.tsmcore.com', 'POST', '/api/v1/auth/login?') is None


def test_other_hosts_are_untouched():
    for host in ('mes.tsmcore.com', 'tsmcore.com', 'erp.tsmcore.com', 'localhost:5000'):
        assert _url(host) is None


def test_app_wires_the_redirect():
    from app import app

    client = app.test_client()
    response = client.get('/ordenes?x=1', headers={'Host': 'app.tsmcore.com'})
    assert response.status_code == 301
    assert response.headers['Location'] == 'https://mes.tsmcore.com/ordenes?x=1'
