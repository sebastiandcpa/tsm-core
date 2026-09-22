"""Revisa el padrón de asistencia y da de baja a quien ya no marca.

Por qué existe
--------------
El terminal acumula usuarios: nadie los borra cuando alguien deja la empresa.
Esa gente queda en el tablero como «sin registro hoy» para siempre, y acaba
tapando el caso que sí importa —quien debía venir hoy y no vino.

La señal de que alguien ya no trabaja es que lleva semanas sin marcar. Este
script la mide y propone las bajas.

**No borra a nadie.** Marca `active = false`, que conserva todo el historial de
marcaciones y sólo retira a la persona del tablero del día. Si vuelve, se
reactiva y su historial sigue ahí.

**No decide solo.** Sin `--apply` no escribe nada: imprime la lista para que
alguien la mire. Una persona de vacaciones tres semanas se parece mucho a una
que renunció, y esa diferencia no está en los datos.

Uso
---
    set TSM_API_BASE=http://127.0.0.1:5000
    set TSM_USER=seba
    set TSM_PASSWORD=...

    python review_attendance_roster.py                 # sólo mira
    python review_attendance_roster.py --days 30       # otro umbral
    python review_attendance_roster.py --apply         # da de baja
    python review_attendance_roster.py --reactivate    # revive a quien volvió
"""

import argparse
import csv
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http.cookiejar import CookieJar
from pathlib import Path

from classify_attendance_roster import same_person, tokens


#: Días sin marcar a partir de los cuales se propone la baja. Tres semanas
#: pasan por encima de unas vacaciones normales sin llegar a un mes muerto.
DEFAULT_DAYS = 21


def use_utf8_console():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):  # pragma: no cover
            pass


class Core:
    def __init__(self, base, user, password):
        self.base = base.rstrip('/')
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(CookieJar())
        )
        self._call('POST', '/api/v1/auth/login',
                   {'username': user, 'password': password})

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

    def people(self):
        return self._call('GET', '/api/v1/attendance/people')['data']

    def set_active(self, person_id, active):
        return self._call(
            'PATCH', f'/api/v1/attendance/people/{person_id}', {'active': active},
        )


def read_roster(path):
    """Nombres de la planilla vigente, como conjuntos de palabras."""
    names = []
    with path.open(encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            name = (row.get('nombre') or '').strip()
            if name and not name.startswith('#'):
                names.append(tokens(name))
    return names


def days_since(value, now):
    if not value:
        return None
    try:
        moment = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
    except ValueError:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return (now - moment).days


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--days', type=int, default=DEFAULT_DAYS,
                        help=f'días sin marcar para proponer la baja (por defecto {DEFAULT_DAYS})')
    parser.add_argument('--apply', action='store_true',
                        help='ejecutar las bajas propuestas')
    parser.add_argument('--reactivate', action='store_true',
                        help='reactivar a quien esté inactivo pero haya vuelto a marcar')
    parser.add_argument('--roster',
                        help='CSV de la planilla vigente. Quien figure ahi NO '
                             'se propone para baja aunque no marque: no marcar '
                             'es incumplimiento, no haberse ido.')
    args = parser.parse_args(argv)
    use_utf8_console()

    core = Core(
        os.environ.get('TSM_API_BASE', 'http://localhost:5000'),
        os.environ.get('TSM_USER') or sys.exit('Falta TSM_USER.'),
        os.environ.get('TSM_PASSWORD') or sys.exit('Falta TSM_PASSWORD.'),
    )
    now = datetime.now(timezone.utc)
    padron = core.people()

    roster = []
    if args.roster:
        roster_path = Path(args.roster)
        if not roster_path.is_file():
            raise SystemExit(f'No encuentro {roster_path}.')
        roster = read_roster(roster_path)

    stale, never, fine, returning = [], [], [], []
    for person in padron:
        gap = days_since(person.get('last_event_at'), now)
        person['_days'] = gap
        if not person['active']:
            if gap is not None and gap <= args.days:
                returning.append(person)
            continue
        if gap is None:
            never.append(person)
        elif gap >= args.days:
            stale.append(person)
        else:
            fine.append(person)

    stale.sort(key=lambda p: p['_days'], reverse=True)
    never.sort(key=lambda p: p['name'])

    print(f'Padrón: {len(padron)} · umbral: {args.days} días sin marcar')
    print(f'  marcando al día        : {len(fine)}')
    print(f'  candidatos a baja      : {len(stale)}')
    print(f'  nunca marcaron         : {len(never)}')
    print(f'  inactivos que volvieron: {len(returning)}')

    if stale:
        print(f'\nSin marcar hace {args.days} días o más:')
        for person in stale:
            print(f'  {person["hikvision_person_id"]}  {person["name"]:42} '
                  f'{person["_days"]} días  [{person["group"]}]')
    if never:
        print('\nNunca marcaron (registrados en el equipo, sin una sola marca):')
        for person in never:
            print(f'  {person["hikvision_person_id"]}  {person["name"]:42} [{person["group"]}]')
    if returning:
        print('\nInactivos que volvieron a marcar:')
        for person in returning:
            print(f'  {person["hikvision_person_id"]}  {person["name"]:42} '
                  f'hace {person["_days"]} días')

    if args.reactivate and returning:
        for person in returning:
            core.set_active(person['id'], True)
        print(f'\nReactivadas: {len(returning)}')

    candidates = stale + never
    if roster:
        # Estar en la planilla vigente manda sobre la falta de marcaciones:
        # quien trabaja pero no marca es un problema de cumplimiento, no una
        # baja, y darlo de baja lo borraria del tablero justo cuando hay que
        # perseguirlo.
        protected = [
            person for person in candidates
            if any(same_person(tokens(person['name']), entry) for entry in roster)
        ]
        shielded = {person['id'] for person in protected}
        candidates = [p for p in candidates if p['id'] not in shielded]
        if protected:
            print()
            print(f'En la planilla vigente, NO se dan de baja ({len(protected)}):')
            for person in protected:
                gap = person['_days']
                when = f'{gap} dias' if gap is not None else 'nunca marco'
                print(f'  {person["hikvision_person_id"]}  {person["name"]:42} {when}')

    if not candidates:
        print('\nNada que dar de baja.')
        return 0
    if not args.apply:
        print(f'\nSin --apply no se escribió nada. Se darían de baja {len(candidates)}.')
        print('Revisa la lista: vacaciones o descanso médico se parecen a una baja.')
        return 0

    for person in candidates:
        core.set_active(person['id'], False)
    print(f'\nDadas de baja: {len(candidates)}. Su historial queda intacto.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
