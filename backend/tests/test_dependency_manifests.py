"""Los tres manifiestos de Python dicen lo mismo.

requirements.txt declara qué usa TSM Core, constraints.txt fija la versión
exacta que instala el build y pyproject.toml repite la lista para las
herramientas que la leen. Dependabot sólo actualiza el primero: si el pin de
constraints.txt se queda atrás, el build instala la versión vieja sin avisar.
"""

import re
import tomllib
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
PIN = re.compile(r'^([A-Za-z0-9_.\-]+)==([^\s;#]+)')


def _normalize(name):
    return re.sub(r'[-_.]+', '-', name).lower()


def _pins(lines):
    pins = {}
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith(('#', '-r', '-c')):
            continue
        match = PIN.match(line)
        assert match, f'Dependencia sin versión exacta: {line!r}'
        pins[_normalize(match.group(1))] = match.group(2)
    return pins


def _read(name):
    return _pins((BACKEND / name).read_text(encoding='utf-8').splitlines())


def test_pyproject_lista_lo_mismo_que_requirements():
    project = tomllib.loads((BACKEND / 'pyproject.toml').read_text(encoding='utf-8'))
    assert _pins(project['project']['dependencies']) == _read('requirements.txt')


def test_constraints_fija_la_misma_version_que_requirements():
    constraints = _read('constraints.txt')
    differing = {
        name: (version, constraints.get(name))
        for name, version in _read('requirements.txt').items()
        if constraints.get(name) != version
    }
    assert differing == {}


def test_herramientas_de_desarrollo_fijadas():
    dev = _read('requirements-dev.txt')
    assert set(dev) >= {'pytest', 'pip-audit'}
