"""Agente de enlace entre un terminal Hikvision DS-K1T342 y TSM Core.

Por qué existe
--------------
El terminal vive en la red de la planta y TSM Core puede vivir fuera de ella.
El equipo no puede alcanzar al servidor, pero un PC de la planta alcanza a los
dos. Este agente corre en ese PC: consulta las marcaciones al terminal por
ISAPI y las entrega a la API.

La otra ruta —configurar la notificación HTTP del propio equipo apuntando a
``/api/v1/attendance/events``— también funciona y la API la acepta tal cual.
Sirve cuando el servidor es alcanzable desde la planta. El agente es preferible
porque conserva un cursor: si el servidor estuvo caído una hora, al volver
recupera la hora perdida; una notificación perdida se pierde para siempre.

Sólo biblioteca estándar, a propósito: se instala copiando un archivo en el PC
de planta, sin entorno virtual ni ``pip``.

Uso
---
    set TSM_API_BASE=http://10.0.0.20:5000
    set TSM_ATTENDANCE_TOKEN=<token emitido al dar de alta el terminal>
    set HIK_HOST=10.0.0.50
    set HIK_USER=admin
    set HIK_PASSWORD=<clave del terminal>
    python attendance_hikvision_agent.py

    python attendance_hikvision_agent.py --once          # una pasada y sale
    python attendance_hikvision_agent.py --since 2026-09-20  # recupera atrás
    python attendance_hikvision_agent.py --check         # sólo valida conexión

El cursor se guarda junto al script (``attendance_agent_state.json``). Borrarlo
hace que la siguiente pasada relea desde el inicio del día: la API deduplica
por ``(terminal, serialNo)``, así que releer nunca duplica.
"""

import argparse
import base64
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path


STATE_FILE = Path(__file__).resolve().parent / 'attendance_agent_state.json'

#: Cuánto retrocede la primera consulta cuando no hay cursor. Un día basta:
#: la jornada en curso se recupera entera.
COLD_START_HOURS = 24

#: Tamaño de página de la búsqueda ISAPI. El equipo no admite páginas grandes.
PAGE_SIZE = 50

#: Solapamiento al reanudar. El reloj del terminal y el del PC pueden diferir
#: en segundos; releer un minuto evita perder una marcación en el borde.
OVERLAP_SECONDS = 60


def env(name, default=None, required=False):
    value = os.environ.get(name, default)
    if required and not value:
        raise SystemExit(f'Falta la variable de entorno {name}.')
    return value


def plant_offset():
    try:
        hours = float(os.environ.get('PLANT_UTC_OFFSET_HOURS', '-5'))
    except (TypeError, ValueError):
        hours = -5.0
    return timezone(timedelta(hours=hours))


def isapi_time(moment):
    """ISO 8601 con desfase, que es lo único que acepta el equipo."""
    return moment.isoformat(timespec='seconds')


# ---------------------------------------------------------------------------
# Terminal (ISAPI)
# ---------------------------------------------------------------------------

class Terminal:
    """Cliente ISAPI mínimo con autenticación Digest.

    ``urllib`` trae el manejador Digest; basta registrarlo con las credenciales
    del equipo. Algunos firmware admiten Basic, que se usa como respaldo.
    """

    def __init__(self, host, user, password, scheme='http', timeout=15):
        self.base = f'{scheme}://{host}'
        self.user = user
        self.password = password
        self.timeout = timeout
        manager = urllib.request.HTTPPasswordMgrWithDefaultRealm()
        manager.add_password(None, self.base, user, password)
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPDigestAuthHandler(manager),
            urllib.request.HTTPBasicAuthHandler(manager),
        )

    def _request(self, path, payload, preemptive_basic):
        headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }
        if preemptive_basic:
            headers['Authorization'] = 'Basic ' + base64.b64encode(
                f'{self.user}:{self.password}'.encode('utf-8')
            ).decode('ascii')
        return urllib.request.Request(
            f'{self.base}{path}',
            data=json.dumps(payload).encode('utf-8'),
            headers=headers,
            method='POST',
        )

    def post_json(self, path, payload):
        """Primero Digest, y sólo si falla, Basic.

        El orden importa: mandar una cabecera Basic por adelantado impide que
        el manejador Digest de ``urllib`` negocie el desafío, y el equipo
        —que usa Digest— responde 401 aunque las credenciales sean correctas.
        Basic queda como respaldo para el firmware que sí lo admite.
        """
        try:
            with self.opener.open(
                self._request(path, payload, preemptive_basic=False),
                timeout=self.timeout,
            ) as response:
                return json.loads(response.read().decode('utf-8', 'replace'))
        except urllib.error.HTTPError as error:
            if error.code != 401:
                raise
        with self.opener.open(
            self._request(path, payload, preemptive_basic=True),
            timeout=self.timeout,
        ) as response:
            return json.loads(response.read().decode('utf-8', 'replace'))

    def get_json(self, path):
        request = urllib.request.Request(
            f'{self.base}{path}',
            headers={'Accept': 'application/xml, application/json, */*'},
            method='GET',
        )
        with self.opener.open(request, timeout=self.timeout) as response:
            return response.read().decode('utf-8', 'replace')

    def clock(self):
        """Hora y zona que declara el equipo, o ``None`` si no responde.

        Existe por un fallo real y silencioso: un terminal recién sacado de
        caja viene en la zona de fábrica (UTC+8). Su pantalla muestra la hora
        correcta porque alguien la puso a mano, pero **declara** un desfase
        que no es el suyo, y cada marcación entra corrida varias horas. Nada
        falla de forma visible: los datos sólo quedan mal.
        """
        try:
            body = self.get_json('/ISAPI/System/time')
        except (urllib.error.URLError, OSError):
            return None
        local = re.search(r'<localTime>([^<]+)</localTime>', body)
        zone = re.search(r'<timeZone>([^<]+)</timeZone>', body)
        return {
            'local_time': local.group(1).strip() if local else None,
            'time_zone': zone.group(1).strip() if zone else None,
        }

    def search_users(self, position):
        """Una página de ``/ISAPI/AccessControl/UserInfo/Search``.

        Es el padrón tal como lo tiene el equipo: número de empleado y nombre.
        No trae el área —el terminal no la conoce—, y por eso la clasificación
        la resuelve el servidor contra el directorio de producción.
        """
        body = {'UserInfoSearchCond': {
            'searchID': 'tsm-core-roster',
            'searchResultPosition': position,
            'maxResults': PAGE_SIZE,
        }}
        payload = self.post_json(
            '/ISAPI/AccessControl/UserInfo/Search?format=json', body,
        )
        block = payload.get('UserInfoSearch', {})
        return (
            block.get('UserInfo') or [],
            block.get('responseStatusStrg', 'OK'),
            int(block.get('numOfMatches', 0) or 0),
        )

    def search_events(self, start, end, position):
        """Una página de ``/ISAPI/AccessControl/AcsEvent``.

        ``major=5`` es «evento»; ``minor=0`` pide todos los subtipos y deja que
        TSM Core decida cuáles son marcaciones. Filtrar aquí obligaría a
        mantener la misma lista en dos sitios.
        """
        search_id = hashlib.md5(
            f'tsm-core-{start.isoformat()}'.encode('utf-8')
        ).hexdigest()
        body = {'AcsEventCond': {
            'searchID': search_id,
            'searchResultPosition': position,
            'maxResults': PAGE_SIZE,
            'major': 5,
            'minor': 0,
            'startTime': isapi_time(start),
            'endTime': isapi_time(end),
        }}
        payload = self.post_json('/ISAPI/AccessControl/AcsEvent?format=json', body)
        block = payload.get('AcsEvent', {})
        return (
            block.get('InfoList') or [],
            block.get('responseStatusStrg', 'OK'),
            int(block.get('numOfMatches', 0) or 0),
        )


# ---------------------------------------------------------------------------
# TSM Core
# ---------------------------------------------------------------------------

class ApiError(RuntimeError):
    def __init__(self, status):
        self.status = status
        hint = 'Revisa el token del agente.' if status in (401, 403) else 'Se reintentará la conexión.'
        message = f'TSM Core respondió HTTP {status}.' if status else 'TSM Core no responde.'
        super().__init__(f'{message} {hint}')


class CoreApi:
    #: Generoso a propósito: una importación histórica manda lotes de cientos
    #: de marcaciones y, contra una base remota, veinte segundos se agotan a
    #: mitad de un lote que iba bien.
    def __init__(self, base_url, token, timeout=180):
        self.base = base_url.rstrip('/')
        self.token = token
        self.timeout = timeout

    def _call(self, method, path, payload=None):
        data = json.dumps(payload).encode('utf-8') if payload is not None else None
        headers = {
            'Accept': 'application/json',
            # Cloudflare rechaza el nombre por defecto «Python-urllib» (error 1010).
            'User-Agent': 'TSM-Agente-Marcaciones/1.0',
            # El token va en cabecera: una URL queda en logs y proxies.
            'X-TSM-Attendance-Token': self.token,
        }
        if data is not None:
            headers['Content-Type'] = 'application/json'
        request = urllib.request.Request(
            f'{self.base}{path}', data=data, headers=headers, method=method,
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return json.loads(response.read().decode('utf-8', 'replace'))
        except urllib.error.HTTPError as error:
            # Nunca imprimir el cuerpo: un proxy puede devolver credenciales.
            raise ApiError(error.code) from None
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            raise ApiError(0) from None

    def session(self):
        return self._call('GET', '/api/v1/attendance/agent/session')

    def deliver(self, events):
        return self._call('POST', '/api/v1/attendance/events', {'events': events})

    def status(self, status):
        return self._call('POST', '/api/v1/attendance/agent/status', {'status': status})

    def sync_roster(self, people, office_group, sync_request=None):
        return self._call('POST', '/api/v1/attendance/people/sync', {
            'people': people,
            'infer_group': True,
            'office_group': office_group,
            'sync_request': sync_request,
        })


# ---------------------------------------------------------------------------
# Cursor
# ---------------------------------------------------------------------------

def load_state():
    if not STATE_FILE.is_file():
        return {}
    try:
        return json.loads(STATE_FILE.read_text(encoding='utf-8'))
    except (ValueError, OSError):
        return {}


def save_state(state):
    try:
        temporary = STATE_FILE.with_suffix('.tmp')
        temporary.write_text(
            json.dumps(state, indent=2, ensure_ascii=False), encoding='utf-8',
        )
        temporary.replace(STATE_FILE)
    except OSError as error:  # pragma: no cover - disco del PC de planta
        print(f'[aviso] no se pudo guardar el cursor: {error}', file=sys.stderr)


# ---------------------------------------------------------------------------
# Pasada
# ---------------------------------------------------------------------------

def collect(terminal, start, end):
    """Todos los eventos del rango, paginando hasta que el equipo diga basta."""
    events = []
    position = 0
    while True:
        page, status, matched = terminal.search_events(start, end, position)
        events.extend(page)
        if status != 'MORE' or not page:
            break
        position += matched or len(page)
        if position > 20000:  # pragma: no cover - cota de seguridad
            print('[aviso] demasiados eventos en el rango; corta el --since.')
            break
    return events


#: Tolerancia entre el reloj del terminal y el de la planta. Un equipo bien
#: puesto en hora deriva minutos, no horas.
CLOCK_DRIFT_TOLERANCE_MINUTES = 20


def inspect_clock(terminal):
    """Cómo está la hora del terminal respecto de la planta.

    Devuelve uno de:

    - ``'ok'``          el equipo declara el desfase de la planta.
    - ``'relabel'``     su reloj de pared marca la hora de la planta, pero
                        declara otro desfase. Es el caso del terminal recién
                        sacado de caja, que conserva la zona de fábrica
                        (UTC+8) aunque alguien le puso la hora correcta a
                        mano. Se corrige aquí, sin tocar el equipo.
    - ``'wrong'``       el reloj de pared tampoco coincide: hay que ponerlo en
                        hora de verdad.
    - ``'unknown'``     no se pudo leer.

    Importa distinguirlos porque el síntoma no se parece a un error: las
    marcaciones entran, pero con la hora corrida, y nadie se entera hasta que
    alguien mira un reporte y no le cuadra.
    """
    clock = terminal.clock()
    if not clock or not clock.get('local_time'):
        return 'unknown', {}

    declared = clock['local_time']
    try:
        moment = datetime.fromisoformat(declared.replace('Z', '+00:00'))
    except ValueError:
        return 'unknown', {'local_time': declared}

    plant = plant_offset()
    detail = {'local_time': declared, 'time_zone': clock.get('time_zone')}
    if moment.tzinfo is None:
        return 'ok', detail

    labelled_right = moment.utcoffset() == plant.utcoffset(None)
    # El adelanto se mide siempre, declare la zona que declare. Va aparte de la
    # etiqueta de zona a propósito: si algún día alguien corrige la zona del
    # equipo, el reloj seguirá derivando y la corrección tiene que seguir
    # aplicándose. Atarlas sería dejar de restar el adelanto sin que se note.
    reference = moment if labelled_right else moment.replace(tzinfo=plant)
    skew = (reference - datetime.now(plant)).total_seconds()
    detail['skew_seconds'] = round(skew)
    detail['drift_minutes'] = round(abs(skew) / 60)
    detail['declared_offset'] = moment.utcoffset()

    if abs(skew) / 60 > CLOCK_DRIFT_TOLERANCE_MINUTES:
        return 'wrong', detail
    return 'ok' if labelled_right else 'relabel', detail


def _announce_skew(detail):
    skew = detail.get('skew_seconds', 0)
    if abs(skew) < MIN_SKEW_SECONDS:
        return
    sense = 'adelantado' if skew > 0 else 'atrasado'
    print(
        f'[hora] El reloj del terminal va {sense} {abs(skew) // 60} min '
        f'{abs(skew) % 60} s: se resta de cada marcacion.',
        file=sys.stderr,
    )


def announce_clock(status, detail):
    if status == 'ok':
        _announce_skew(detail)
        return
    if status == 'unknown':
        print('[aviso] no pude leer la hora del terminal.', file=sys.stderr)
        return
    if status == 'relabel':
        zone = detail.get('time_zone')
        skew = detail.get('skew_seconds', 0)
        print(
            f'[hora] El terminal declara la zona {zone}, que no es la de la '
            f'planta. Las marcaciones se reinterpretan en hora de planta; no '
            f'se toca nada en el equipo.',
            file=sys.stderr,
        )
        _announce_skew(detail)
        return
    print('', file=sys.stderr)
    print('=' * 70, file=sys.stderr)
    print('  LA HORA DEL TERMINAL NO ES LA DE LA PLANTA', file=sys.stderr)
    print('=' * 70, file=sys.stderr)
    print(f'  El equipo declara : {detail.get("local_time")}', file=sys.stderr)
    print(f'  Zona              : {detail.get("time_zone")}', file=sys.stderr)
    print(f'  Diferencia        : {detail.get("drift_minutes")} minutos', file=sys.stderr)
    print('', file=sys.stderr)
    print('  No es sólo la etiqueta de zona: el reloj está mal puesto.', file=sys.stderr)
    print('  Ponlo en hora antes de continuar.', file=sys.stderr)
    print('=' * 70, file=sys.stderr)
    print('', file=sys.stderr)


#: Adelanto mínimo que se corrige. Por debajo de un minuto es ruido de red y
#: de redondeo, y corregirlo sólo añadiría movimiento sin precisión.
MIN_SKEW_SECONDS = 60


def retime_to_plant(events, skew_seconds=0, relabel=True):
    """Reescribe la hora de cada evento en hora de planta.

    Dos correcciones distintas, y conviene no confundirlas:

    1. **La etiqueta de zona.** Se conserva el reloj de pared del equipo y se
       sustituye el desfase que declara por el de la planta. El evento no se
       mueve: se le pone la etiqueta que le corresponde.
    2. **El adelanto del reloj.** Si el terminal va adelantado, se resta esa
       diferencia para que la hora registrada sea la real.

    El adelanto se mide contra el reloj del PC en cada arranque, no se fija a
    mano: estos equipos derivan solos y alguien los pone en hora cada tanto,
    así que un número escrito en el código envejecería mal.

    Aviso sobre el histórico: la diferencia se mide **ahora**. Aplicarla a
    eventos de hace semanas es una aproximación —el reloj derivó hasta llegar
    aquí—, buena para lo reciente y menos fina cuanto más atrás se mire.
    """
    plant = plant_offset()
    shift = timedelta(seconds=skew_seconds) if abs(skew_seconds) >= MIN_SKEW_SECONDS else timedelta(0)
    retimed = []
    for event in events:
        copy = dict(event)
        for field in ('time', 'dateTime'):
            value = copy.get(field)
            if not value:
                continue
            try:
                moment = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
            except ValueError:
                continue
            base = moment.replace(tzinfo=plant) if relabel else moment
            corrected = base - shift
            copy[field] = corrected.isoformat(timespec='seconds')
        retimed.append(copy)
    return retimed


def sync_roster(terminal, api, office_group, sync_request=None):
    """Lleva el padrón del terminal a TSM Core.

    El área no viaja en el evento ni la sabe el equipo. Con un servidor al día
    la persona nueva llega «Sin asignar» y RR. HH. la ubica; con uno anterior,
    el servidor la deduce contra el directorio de producción y a quien no esté
    ahí lo deja en oficina.
    """
    users = []
    position = 0
    while True:
        page, status, matched = terminal.search_users(position)
        users.extend(page)
        if status != 'MORE' or not page:
            break
        position += matched or len(page)
        if position > 20000:  # pragma: no cover - cota de seguridad
            break

    people = []
    for user in users:
        employee = str(user.get('employeeNo') or '').strip()
        name = str(user.get('name') or '').strip()
        if not employee or not name:
            print(
                f'[omitido] usuario sin número o sin nombre: {user!r}',
                file=sys.stderr,
            )
            continue
        people.append({'hikvision_person_id': employee, 'name': name})

    result = api.sync_roster(people, office_group, sync_request)['data']
    print(f'Personal: {result["created"]} nueva(s), {result["updated"]} actualizada(s).')
    if result.get('unassigned'):
        print(f'  sin asignar, para que RR. HH. las ubique: {result["unassigned"]}')
    if result.get('inferred_from_production') or result.get('inferred_as_office'):
        print(f'  clasificadas por producción: {result["inferred_from_production"]}')
        print(f'  a {office_group} por descarte: {result["inferred_as_office"]}')
    return result['total']


#: Pausa mínima entre dos sincronizaciones del padrón pedidas por una marcación
#: desconocida. Sin ella, un usuario del terminal sin nombre —que la
#: sincronización omite— dispararía una lectura del padrón cada 30 segundos.
ROSTER_RESYNC_SECONDS = 600
_last_roster_resync = None


def roster_on_demand(terminal, api, office_group):
    global _last_roster_resync
    now = time.monotonic()
    if _last_roster_resync is not None and now - _last_roster_resync < ROSTER_RESYNC_SECONDS:
        raise RuntimeError('el padrón se sincronizó hace menos de 10 minutos')
    _last_roster_resync = now
    return sync_roster(terminal, api, office_group)


def run_once(terminal, api, since=None, verbose=True, relabel=False, skew=0, query_offset=None,
             resync=None):
    offset = plant_offset()
    state = load_state()
    now = datetime.now(offset)

    if since is not None:
        start = since
    elif state.get('last_event_time'):
        start = datetime.fromisoformat(state['last_event_time']) - timedelta(
            seconds=OVERLAP_SECONDS
        )
    else:
        start = now - timedelta(hours=COLD_START_HOURS)

    # El cursor está corregido a hora de planta; ISAPI filtra usando el reloj
    # y la zona declarados por el terminal. Deshacer ambas correcciones al
    # consultar evita dejar fuera las marcaciones posteriores al cursor.
    query_start = start + timedelta(seconds=skew)
    query_end = now + timedelta(seconds=skew)
    if relabel and query_offset is not None:
        query_start = query_start.replace(tzinfo=query_offset)
        query_end = query_end.replace(tzinfo=query_offset)
    raw = collect(terminal, query_start, query_end)
    if relabel or abs(skew) >= MIN_SKEW_SECONDS:
        # `relabel` arregla la etiqueta de zona; el adelanto se resta aunque la
        # etiqueta ya sea correcta.
        raw = retime_to_plant(raw, skew, relabel=relabel)
    if not raw:
        api.deliver([])  # latido: el tablero necesita saber que el agente vive
        if verbose:
            print(f'{now:%H:%M:%S} · sin marcaciones nuevas desde {start:%Y-%m-%d %H:%M}')
        return 0

    # Se entrega el evento ISAPI tal cual: la traducción vive en el servidor,
    # así que corregir una regla no obliga a reinstalar el agente.
    accepted = 0
    latest = state.get('last_event_time')
    # Lotes de 250: una importación de un mes son miles de eventos, y trocear
    # de cien en cien acercaría el número de peticiones al límite de la API sin
    # ganar nada. El tope del servidor es 500.
    for index in range(0, len(raw), 250):
        chunk = raw[index:index + 250]
        result = api.deliver(chunk)['data']
        accepted += result['accepted']
        rejected = result['rejected']
        # Alguien marcó y TSM Core no lo conoce: se acaba de registrar en el
        # terminal. Se trae el padrón y se vuelve a entregar el lote, así su
        # primera marcación no se pierde ni hace falta darlo de alta a mano.
        # Lo ya aceptado no se duplica: el servidor deduplica por serialNo.
        if resync is not None and any(item.get('code') == 'PERSON_NOT_REGISTERED' for item in rejected):
            try:
                resync()
            except Exception as error:  # pragma: no cover - red de planta
                print(f'[aviso] No se pudo traer el personal nuevo: {error}', file=sys.stderr)
            else:
                retry = api.deliver(chunk)['data']
                accepted += retry['accepted']
                rejected = retry['rejected']
        for rejection in rejected:
            print(
                f'[rechazado] empleado {rejection["hikvision_person_id"]}: '
                f'{rejection["message"]}',
                file=sys.stderr,
            )
        for event in chunk:
            moment = event.get('time') or event.get('dateTime')
            if moment and (latest is None or moment > latest):
                latest = moment

    if latest:
        state['last_event_time'] = latest
        state['updated_at'] = now.isoformat()
        save_state(state)
    if verbose:
        print(
            f'{now:%H:%M:%S} · {len(raw)} evento(s) leídos, {accepted} registrado(s)'
        )
    return accepted


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--once', action='store_true', help='una pasada y salir')
    parser.add_argument('--env-file', help='archivo privado de configuración; se recarga al reintentar')
    parser.add_argument('--check', action='store_true',
                        help='validar el token y la conexión, sin leer eventos')
    parser.add_argument('--since', help='recuperar desde una fecha (AAAA-MM-DD)')
    parser.add_argument('--sync-roster', action='store_true',
                        help='traer el padrón del terminal y clasificarlo, sin leer eventos')
    parser.add_argument('--raw-time', action='store_true',
                        help='no corregir el adelanto del reloj del terminal')
    parser.add_argument('--force', action='store_true',
                        help='continuar aunque la zona horaria del equipo no cuadre')
    parser.add_argument('--office-group', default='OFFICE_SAC',
                        choices=('OFFICE_SAC', 'OFFICE_GROUP'),
                        help='grupo para quien no esté en el directorio de producción')
    parser.add_argument('--interval', type=int,
                        default=int(os.environ.get('TSM_ATTENDANCE_INTERVAL', '30')),
                        help='segundos entre pasadas (por defecto 30)')
    args = parser.parse_args(argv)

    since = None
    if args.since:
        since = datetime.fromisoformat(args.since).replace(tzinfo=plant_offset())

    single = args.once or args.check or args.sync_roster
    failures = 0
    announced = False
    print(f'Entregando cada {max(5, args.interval)} s. Ctrl+C para detener.')
    while True:
        api = None
        try:
            if args.env_file:
                load_config(args.env_file)
            api = CoreApi(env('TSM_API_BASE', 'http://localhost:5000'), env('TSM_ATTENDANCE_TOKEN', required=True))
            session = api.session()['data']
            terminal = Terminal(env('HIK_HOST', required=True), env('HIK_USER', 'admin'),
                                env('HIK_PASSWORD', required=True), scheme=env('HIK_SCHEME', 'http'))
            clock_status, detail = inspect_clock(terminal)
            if not announced or failures:
                announce_clock(clock_status, detail)
                announced = True
            if clock_status == 'wrong' and not args.force:
                api.status('CLOCK_ERROR')
                raise RuntimeError('El reloj del terminal requiere corrección. Se volverá a comprobar.')
            # Leer usuarios prueba también la autenticación: clock() puede devolver
            # None por firmware sin endpoint de reloj, o por una caída de red.
            if args.check:
                terminal.search_users(0)
                api.status('CONNECTED')
                print('Conexión con TSM Core y Hikvision comprobada.')
                return 0
            device = session['device']
            sync_failed = False
            pending = device.get('sync_requested_at')
            if pending and device.get('sync_completed_at') and device['sync_completed_at'] >= pending:
                pending = None
            if args.sync_roster or pending:
                try:
                    sync_roster(terminal, api, args.office_group, pending)
                except ApiError:
                    sync_failed = True
                    api.status('SYNC_ERROR')
                    if args.sync_roster:
                        raise
                    # Una validación de personal no debe detener las marcaciones.
                    print('[aviso] Sincronización pendiente; se reintentará.', file=sys.stderr)
            if not args.sync_roster:
                run_once(terminal, api, since, relabel=clock_status == 'relabel',
                         skew=0 if args.raw_time else detail.get('skew_seconds', 0),
                         query_offset=timezone(detail['declared_offset']) if detail.get('declared_offset') is not None else None,
                         resync=lambda: roster_on_demand(terminal, api, args.office_group))
            api.status('SYNC_ERROR' if sync_failed else 'CONNECTED')
            since = None  # el --since sólo aplica a la primera pasada
            failures = 0
            if single:
                return 0
        except KeyboardInterrupt:
            print('\nDetenido.')
            return 0
        except Exception as error:  # pragma: no cover - red de planta
            failures += 1
            if isinstance(error, urllib.error.HTTPError):
                code = 'AUTH_FAILED' if error.code in (401, 403) else 'UNREACHABLE'
                message = 'Hikvision rechazó las credenciales.' if code == 'AUTH_FAILED' else 'Hikvision no responde correctamente.'
            elif isinstance(error, (urllib.error.URLError, OSError)):
                code, message = 'UNREACHABLE', 'No se pudo conectar. Revisa la red y la alimentación del terminal.'
            else:
                code, message = None, str(error) if isinstance(error, (ApiError, RuntimeError)) else 'No se pudo completar la lectura.'
            if api and code:
                try:
                    api.status(code)
                except Exception:
                    pass
            print(f'[error] {message}', file=sys.stderr)
            if single:
                return 1
        delay = max(5, args.interval) if not failures else min(300, max(5, args.interval) * 2 ** min(failures - 1, 4))
        time.sleep(delay)


def load_config(path):
    """Formato KEY=value, sin ejecutar comandos ni imprimir secretos."""
    allowed = {'TSM_API_BASE', 'TSM_ATTENDANCE_TOKEN', 'HIK_HOST', 'HIK_USER', 'HIK_PASSWORD', 'HIK_SCHEME', 'PLANT_UTC_OFFSET_HOURS'}
    for line in Path(path).read_text(encoding='utf-8-sig').splitlines():
        key, separator, value = line.partition('=')
        if separator and key.strip() in allowed:
            os.environ[key.strip()] = value.strip().strip('\"\'')


if __name__ == '__main__':
    raise SystemExit(main())
