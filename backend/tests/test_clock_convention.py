"""Un solo reloj en la aplicación (TSM-DB-001).

Había ocho copias de ``utc_now``, unas con zona y otras sin ella, y un
``date.today()`` que en el contenedor UTC adelantaba un día el informe en PDF
del turno tarde. El código de la aplicación toma la hora de ``utils.clock`` y
el día de planta de ``utils.plant_time.plant_day``; esta prueba impide que
reaparezca un reloj propio.
"""
import ast
from datetime import timezone
from pathlib import Path

from utils.clock import utc_now_aware, utc_now_naive

BACKEND = Path(__file__).resolve().parents[1]
# Pruebas, migraciones y scripts de operación corren fuera de la aplicación
# web; las migraciones, además, no deben cambiar con el código vivo.
EXCLUDED = {'tests', 'migrations', 'scripts', 'static', '.venv', 'venv'}
CLOCK = BACKEND / 'utils' / 'clock.py'


def _application_sources():
    for path in BACKEND.rglob('*.py'):
        relative = path.relative_to(BACKEND)
        if relative.parts[0] in EXCLUDED or path == CLOCK:
            continue
        yield path


def _clock_calls(tree):
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Attribute):
            continue
        method = node.func.attr
        owner = node.func.value
        owner_name = owner.attr if isinstance(owner, ast.Attribute) else getattr(owner, 'id', None)
        if (owner_name, method) in {
                ('datetime', 'now'), ('datetime', 'utcnow'), ('date', 'today'),
        }:
            yield node.lineno, f'{owner_name}.{method}()'


def test_la_aplicacion_no_tiene_relojes_propios():
    offenders = []
    for path in _application_sources():
        tree = ast.parse(path.read_text(encoding='utf-8'), filename=str(path))
        for line, call in _clock_calls(tree):
            offenders.append(f'{path.relative_to(BACKEND)}:{line} {call}')

    assert offenders == [], (
        'Usa utils.clock.utc_now_aware/utc_now_naive o utils.plant_time.plant_day'
    )


def test_los_dos_relojes_dan_el_mismo_instante_utc():
    aware = utc_now_aware()
    naive = utc_now_naive()

    assert aware.tzinfo is timezone.utc
    assert naive.tzinfo is None
    assert abs((naive - aware.replace(tzinfo=None)).total_seconds()) < 5
