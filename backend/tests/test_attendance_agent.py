"""Regresiones del agente; sin red, terminal ni base de datos reales."""
import io
import urllib.error
from unittest.mock import Mock

import pytest
from scripts import attendance_hikvision_agent as agent


def test_server_error_is_retryable_and_body_is_not_logged(monkeypatch):
    def fail(*args, **kwargs):
        raise urllib.error.HTTPError('https://example.invalid', 503, 'down', {}, io.BytesIO(b'private token'))
    monkeypatch.setattr(agent.urllib.request, 'urlopen', fail)
    with pytest.raises(agent.ApiError) as caught:
        agent.CoreApi('https://example.invalid', 'secret').session()
    assert caught.value.status == 503
    assert 'private' not in str(caught.value)


def test_startup_failure_retries_and_delivers(monkeypatch):
    api = Mock()
    api.session.side_effect = [agent.ApiError(503), {'data': {'device': {}}}]
    monkeypatch.setattr(agent, 'CoreApi', lambda *args: api)
    monkeypatch.setattr(agent, 'Terminal', Mock())
    monkeypatch.setattr(agent, 'inspect_clock', lambda *args: ('ok', {}))
    run = Mock()
    monkeypatch.setattr(agent, 'run_once', run)
    for key in ('TSM_ATTENDANCE_TOKEN', 'HIK_HOST', 'HIK_PASSWORD'):
        monkeypatch.setenv(key, 'test')
    sleeps = []
    def sleep(seconds):
        sleeps.append(seconds)
        if len(sleeps) == 2:
            raise KeyboardInterrupt
    monkeypatch.setattr(agent.time, 'sleep', sleep)
    with pytest.raises(KeyboardInterrupt):
        agent.main(['--interval', '5'])
    assert api.session.call_count == 2
    assert run.call_count == 1
    assert sleeps == [5, 5]


def test_check_fails_if_terminal_cannot_authenticate(monkeypatch):
    api = Mock()
    api.session.return_value = {'data': {'device': {}}}
    terminal = Mock()
    terminal.search_users.side_effect = urllib.error.HTTPError('http://test', 401, '', {}, None)
    monkeypatch.setattr(agent, 'CoreApi', lambda *args: api)
    monkeypatch.setattr(agent, 'Terminal', lambda *args, **kwargs: terminal)
    monkeypatch.setattr(agent, 'inspect_clock', lambda *args: ('unknown', {}))
    for key in ('TSM_ATTENDANCE_TOKEN', 'HIK_HOST', 'HIK_PASSWORD'):
        monkeypatch.setenv(key, 'test')
    assert agent.main(['--check']) == 1
    api.status.assert_called_once_with('AUTH_FAILED')


def test_failed_delivery_preserves_cursor(monkeypatch):
    monkeypatch.setattr(agent, 'load_state', lambda: {'last_event_time': '2026-09-22T07:00:00-05:00'})
    monkeypatch.setattr(agent, 'collect', lambda *args: [{'time': '2026-09-22T08:00:00-05:00'}])
    save = Mock()
    monkeypatch.setattr(agent, 'save_state', save)
    api = Mock()
    api.deliver.side_effect = agent.ApiError(503)
    with pytest.raises(agent.ApiError):
        agent.run_once(Mock(), api)
    save.assert_not_called()


def test_query_converts_corrected_cursor_back_to_terminal_clock(monkeypatch):
    from datetime import timedelta, timezone
    monkeypatch.setattr(agent, 'load_state', lambda: {'last_event_time': '2026-09-22T17:44:00-05:00'})
    collect = Mock(return_value=[])
    monkeypatch.setattr(agent, 'collect', collect)
    agent.run_once(Mock(), Mock(), relabel=True, skew=435, query_offset=timezone(timedelta(hours=8)))
    start = collect.call_args.args[1]
    assert start.isoformat() == '2026-09-22T17:50:15+08:00'


def test_relabel_brings_daylight_saving_events_to_the_declared_clock():
    """El 25/09/2026 el equipo quedó en una zona con horario de verano: el reloj
    declara -04:30 y marca la hora de Lima, pero los eventos salen -03:30 con
    una hora de más. La entrada real de las 06:53 no puede llegar como 07:53."""
    from datetime import timedelta, timezone
    events = [{'time': '2026-09-28T07:53:44-03:30'}]
    fixed = agent.retime_to_plant(events, relabel=True, clock_offset=timezone(timedelta(hours=-4, minutes=-30)))
    assert fixed[0]['time'] == '2026-09-28T06:53:44-05:00'


def test_relabel_keeps_wall_clock_when_events_match_the_declared_clock():
    from datetime import timedelta, timezone
    events = [{'time': '2026-09-22T07:03:00+08:00'}]
    fixed = agent.retime_to_plant(events, relabel=True, clock_offset=timezone(timedelta(hours=8)))
    assert fixed[0]['time'] == '2026-09-22T07:03:00-05:00'
