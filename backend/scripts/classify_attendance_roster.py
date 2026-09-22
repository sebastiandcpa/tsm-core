"""Asigna el área de cada persona del padrón de asistencia, por nombre.

Por qué existe
--------------
El terminal sólo sabe número de empleado y nombre: no conoce las áreas. La
distribución real —obreros de grating, obreros de planta, administrativos—
vive en la planilla, y la diferencia importa porque **cada área tiene otro
horario**, y de ahí salen el jornal y las horas suplementarias.

Este script toma esa distribución en un CSV y la aplica al padrón, emparejando
por nombre. Es el complemento de `--sync-roster` del agente, que trae a la
gente pero no puede saber de qué área es.

El CSV lleva tres columnas: ``grupo,area,nombre``. ``area`` es sólo
documentación —el nombre que usa la planilla— y no se guarda; sirve para que
el archivo se pueda leer y mantener sin adivinar.

Emparejar por nombre es frágil por naturaleza, así que el script **no adivina
nunca**: informa a quién no encontró en cada lado y no toca a nadie más. Con
``--dry-run`` no escribe nada.

Uso
---
    set TSM_API_BASE=http://127.0.0.1:5000
    set TSM_USER=seba
    set TSM_PASSWORD=...

    python classify_attendance_roster.py roster_groups.csv --dry-run
    python classify_attendance_roster.py roster_groups.csv
"""

import argparse
import csv
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.request
from http.cookiejar import CookieJar
from pathlib import Path


GROUPS = ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING')


def use_utf8_console():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):  # pragma: no cover
            pass


#: Tokens mínimos para arriesgar un emparejamiento. Con dos —un apellido y un
#: nombre— dos hermanos se confundirían.
MIN_TOKENS = 3

#: Longitud mínima para aceptar un token abreviado como prefijo. La planilla
#: recorta («CRISTOPHER GUI» por GUILLERMO, «MARCO AN» por ANDRES) y sin esto
#: esas filas no emparejan con nadie.
MIN_PREFIX = 3


def tokens(value):
    """Palabras del nombre, sin tildes, sin signos y en minúscula.

    Se devuelve un conjunto porque el orden no sirve: la planilla escribe
    «APELLIDOS NOMBRES» y el terminal «Nombres Apellidos».
    """
    normalized = unicodedata.normalize('NFKD', str(value or ''))
    without_accents = ''.join(
        character for character in normalized
        if not unicodedata.combining(character)
    )
    cleaned = re.sub(r'[^a-zA-Z0-9ñÑ ]', ' ', without_accents)
    return frozenset(part for part in cleaned.lower().split() if part)


def _same_token(one, other):
    if one == other:
        return True
    shorter, longer = (one, other) if len(one) <= len(other) else (other, one)
    return len(shorter) >= MIN_PREFIX and longer.startswith(shorter)


def same_person(left, right):
    """¿Son la misma persona escrita de dos formas?

    Regla: **todas** las palabras del nombre más corto tienen que aparecer en
    el más largo. Exigir la cobertura completa del corto es lo que separa a
    «Ricardo Tacuri Torres» de «TACURI TORRES JOSUE DANIEL»: comparten los dos
    apellidos, pero «ricardo» no está en el otro, así que no emparejan.

    Lo que sí se tolera es que el largo traiga palabras de más —un segundo
    nombre que el terminal no registró— y que una palabra venga recortada.
    """
    small, large = (left, right) if len(left) <= len(right) else (right, left)
    if len(small) < MIN_TOKENS:
        return False
    return all(
        any(_same_token(part, other) for other in large)
        for part in small
    )


class Core:
    """Cliente de la API con sesión, que es lo que exige leer el padrón."""

    def __init__(self, base, user, password):
        self.base = base.rstrip('/')
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(CookieJar())
        )
        self._login(user, password)

    def _call(self, method, path, payload=None):
        data = json.dumps(payload).encode('utf-8') if payload is not None else None
        headers = {'Accept': 'application/json'}
        if data is not None:
            headers['Content-Type'] = 'application/json'
        request = urllib.request.Request(
            f'{self.base}{path}', data=data, headers=headers, method=method,
        )
        try:
            with self.opener.open(request, timeout=30) as response:
                return json.loads(response.read().decode('utf-8', 'replace'))
        except urllib.error.HTTPError as error:
            body = error.read().decode('utf-8', 'replace')
            raise SystemExit(f'TSM Core respondió {error.code} a {path}: {body}') from None

    def _login(self, user, password):
        self._call('POST', '/api/v1/auth/login',
                   {'username': user, 'password': password})

    def people(self):
        return self._call('GET', '/api/v1/attendance/people')['data']

    def apply(self, person_id, values):
        return self._call('PATCH', f'/api/v1/attendance/people/{person_id}', values)


class DirectCore:
    """Acceso directo a la base, sin API ni sesion.

    Existe para la puesta en marcha: pedir usuario y contrasena de una persona
    para una tarea de instalacion obliga a que esa credencial pase por un
    script, y eso es peor que abrir el contexto de la aplicacion. Escribe en la
    base a la que apunte DATABASE_URL, e imprime cual es antes de tocar nada.
    """

    def __init__(self):
        from pathlib import Path as _Path
        import sys as _sys
        root = _Path(__file__).resolve().parents[1]
        if str(root) not in _sys.path:
            _sys.path.insert(0, str(root))
        from app import app
        from db_config import db
        from models.asistencia import AttendancePerson
        from urllib.parse import urlsplit
        self._app = app
        self._db = db
        self._model = AttendancePerson
        self._ctx = app.app_context()
        self._ctx.push()
        target = urlsplit(str(db.engine.url))
        print(f'Base de datos: {target.hostname or "(local)"}{target.path}')

    def people(self):
        rows = self._model.query.order_by(self._model.name).all()
        return [{
            'id': p.id,
            'hikvision_person_id': p.hikvision_person_id,
            'name': p.name,
            'group': p.attendance_group,
            'active': bool(p.active),
        } for p in rows]

    def apply(self, person_id, values):
        person = self._db.session.get(self._model, person_id)
        if person is None:
            return
        if 'attendance_group' in values:
            person.attendance_group = values['attendance_group']
        self._db.session.commit()


def read_csv(path):
    rows = []
    with path.open(encoding='utf-8-sig', newline='') as handle:
        for line, row in enumerate(csv.DictReader(handle), start=2):
            group = (row.get('grupo') or '').strip().upper()
            name = (row.get('nombre') or '').strip()
            area = (row.get('area') or '').strip()
            if not group and not name:
                continue
            if group not in GROUPS:
                raise SystemExit(
                    f'Fila {line}: grupo {group!r} desconocido. '
                    f'Usa uno de: {", ".join(GROUPS)}.'
                )
            if not name:
                raise SystemExit(f'Fila {line}: falta el nombre.')
            rows.append({'group': group, 'name': name, 'area': area, 'line': line})
    return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('archivo', help='CSV con grupo,area,nombre')
    parser.add_argument('--dry-run', action='store_true',
                        help='mostrar el emparejamiento sin escribir nada')
    parser.add_argument('--direct', action='store_true',
                        help='escribir en la base sin pasar por la API ni pedir '
                             'usuario; util en la puesta en marcha')
    args = parser.parse_args(argv)
    use_utf8_console()

    path = Path(args.archivo)
    if not path.is_file():
        raise SystemExit(f'No encuentro {path}.')
    wanted = read_csv(path)

    core = DirectCore() if args.direct else Core(
        os.environ.get('TSM_API_BASE', 'http://localhost:5000'),
        os.environ.get('TSM_USER') or sys.exit('Falta TSM_USER.'),
        os.environ.get('TSM_PASSWORD') or sys.exit('Falta TSM_PASSWORD.'),
    )
    padron = core.people()
    for person in padron:
        person['_tokens'] = tokens(person['name'])

    matched, changed, missing, ambiguous = [], [], [], []
    taken = set()
    for row in wanted:
        row_tokens = tokens(row['name'])
        hits = [p for p in padron if same_person(row_tokens, p['_tokens'])]
        if not hits:
            missing.append(row)
            continue
        if len(hits) > 1:
            # Dos candidatos es un empate que nadie debería romper a ciegas.
            ambiguous.append((row, hits))
            continue
        person = hits[0]
        taken.add(person['id'])
        matched.append((row, person))
        if person['group'] != row['group']:
            changed.append((row, person))

    unlisted = [p for p in padron if p['id'] not in taken]

    print(f'CSV: {len(wanted)} · padrón: {len(padron)}')
    print(f'  emparejados      : {len(matched)}')
    print(f'  cambian de área  : {len(changed)}')
    print(f'  en el CSV, no en el terminal : {len(missing)}')
    print(f'  en el terminal, no en el CSV : {len(unlisted)}')

    if ambiguous:
        print()
        print('Ambiguos: no los toco, resuelvelos a mano.')
        for row, hits in ambiguous:
            candidates = ' | '.join(
                f'{h["hikvision_person_id"]} {h["name"]}' for h in hits
            )
            print(f'  {row["name"]}  ->  {candidates}')
    if missing:
        print('\nEn la planilla pero sin registrar en el terminal:')
        for row in missing:
            print(f'  {row["group"]:12} {row["name"]}  ({row["area"]})')
    if unlisted:
        print('\nMarcan en el terminal pero no están en la planilla:')
        for person in unlisted:
            print(f'  {person["hikvision_person_id"]}  {person["name"]}  '
                  f'[queda en {person["group"]}]')

    if not changed:
        print('\nNada que cambiar.')
        return 0
    if args.dry_run:
        print('\n--dry-run: no se escribió nada. Cambiarían:')
        for row, person in changed[:40]:
            print(f'  {person["name"]:40} {person["group"]:12} -> {row["group"]}')
        if len(changed) > 40:
            print(f'  … y {len(changed) - 40} más')
        return 0

    for row, person in changed:
        core.apply(person['id'], {'attendance_group': row['group']})
    print(f'\nÁrea actualizada en {len(changed)} persona(s).')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
