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


def test_relabel_keeps_the_terminal_wall_clock():
    events = [{'time': '2026-09-22T07:03:00+08:00'}]
    fixed = agent.retime_to_plant(events, relabel=True)
    assert fixed[0]['time'] == '2026-09-22T07:03:00-05:00'
    # Con la zona de verano el sello dice -03:30 pero el reloj de pared es el
    # de la planta: se conserva tal cual (lo que se corrió una hora fue el
    # reloj, no la etiqueta).
    assert agent.retime_to_plant([{'time': '2026-09-28T09:14:04-03:30'}], relabel=True)[0]['time'] == '2026-09-28T09:14:04-05:00'


def test_unknown_person_triggers_a_roster_sync_and_the_mark_is_delivered_again(monkeypatch):
    monkeypatch.setattr(agent, 'load_state', lambda: {'last_event_time': '2026-09-28T08:00:00-05:00'})
    monkeypatch.setattr(agent, 'collect', lambda *args: [{'time': '2026-09-28T08:55:51-05:00', 'serialNo': 105207}])
    monkeypatch.setattr(agent, 'save_state', Mock())
    api = Mock()
    api.deliver.side_effect = [
        {'data': {'accepted': 0, 'rejected': [{'hikvision_person_id': '4', 'code': 'PERSON_NOT_REGISTERED',
                                               'message': 'no registrada'}]}},
        {'data': {'accepted': 1, 'rejected': []}},
    ]
    resync = Mock()
    assert agent.run_once(Mock(), api, verbose=False, resync=resync) == 1
    resync.assert_called_once()
    assert api.deliver.call_count == 2


def test_known_people_do_not_trigger_a_roster_sync(monkeypatch):
    monkeypatch.setattr(agent, 'load_state', lambda: {})
    monkeypatch.setattr(agent, 'collect', lambda *args: [{'time': '2026-09-28T08:55:51-05:00', 'serialNo': 1}])
    monkeypatch.setattr(agent, 'save_state', Mock())
    api = Mock()
    api.deliver.return_value = {'data': {'accepted': 1, 'rejected': []}}
    resync = Mock()
    agent.run_once(Mock(), api, verbose=False, resync=resync)
    resync.assert_not_called()


def test_on_demand_roster_sync_is_throttled(monkeypatch):
    monkeypatch.setattr(agent, '_last_roster_resync', None)
    sync = Mock(return_value=3)
    monkeypatch.setattr(agent, 'sync_roster', sync)
    assert agent.roster_on_demand(Mock(), Mock(), 'OFFICE_SAC') == 3
    with pytest.raises(RuntimeError):
        agent.roster_on_demand(Mock(), Mock(), 'OFFICE_SAC')
    assert sync.call_count == 1
