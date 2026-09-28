"""El arreglo de la hora de verano: sólo mueve lo que tiene la hora equivocada."""
from datetime import datetime

from sqlalchemy import create_engine, text

from scripts import fix_attendance_dst_20260925 as fix


def _db(tmp_path):
    url = f'sqlite:///{tmp_path / "fix.sqlite"}'
    engine = create_engine(url)
    with engine.begin() as db:
        db.execute(text('CREATE TABLE attendance_devices (id INTEGER PRIMARY KEY, name TEXT)'))
        db.execute(text('CREATE TABLE attendance_events (id INTEGER PRIMARY KEY, device_id INT, '
                        'hikvision_event_id INT, occurred_at DATETIME, source TEXT)'))
        db.execute(text("INSERT INTO attendance_devices VALUES (1, 'Puerta principal')"))
        rows = [
            (1, 104501, '2026-09-25 23:31:52.000000'),  # equivocada
            (2, 105220, '2026-09-28 13:14:04.000000'),  # ya correcta
            (3, 104600, '2026-09-26 10:00:00.000000'),  # otra hora: no se toca
        ]
        for event_id, serial, at in rows:
            db.execute(text("INSERT INTO attendance_events VALUES (:i, 1, :s, :a, 'DEVICE')"),
                       {'i': event_id, 's': serial, 'a': at})
    return url, engine


def _times(engine):
    with engine.connect() as db:
        return dict(db.execute(text('SELECT id, occurred_at FROM attendance_events ORDER BY id')).all())


def test_simulation_writes_nothing_and_commit_is_idempotent(tmp_path, capsys):
    url, engine = _db(tmp_path)
    before = _times(engine)
    assert fix.main(['--database-url', url]) == 0
    assert _times(engine) == before
    assert 'A corregir      : 1' in capsys.readouterr().out

    assert fix.main(['--database-url', url, '--commit']) == 0
    after = _times(engine)
    assert str(after[1]).startswith('2026-09-25 22:31:52')
    assert after[2] == before[2] and after[3] == before[3]

    assert fix.main(['--database-url', url, '--commit']) == 0
    assert _times(engine) == after


def test_second_list_returns_marks_made_after_the_clock_was_fixed(tmp_path):
    url, engine = _db(tmp_path)
    # La primera pasada dejó el evento 105220 una hora antes (13:14 UTC).
    assert fix.main(['--database-url', url, '--data', 'attendance_clock_fix_20260928.json', '--commit']) == 0
    assert str(_times(engine)[2]).startswith('2026-09-28 14:14:04')
    # Y la primera lista ya no lo incluye: repetirla no lo vuelve a mover.
    assert fix.main(['--database-url', url, '--commit']) == 0
    assert str(_times(engine)[2]).startswith('2026-09-28 14:14:04')
