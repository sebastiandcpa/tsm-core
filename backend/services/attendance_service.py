"""Control de asistencia — reglas del módulo.

Aquí vive lo que no puede vivir en el controlador: el corte de la jornada, la
traducción de un evento ISAPI de Hikvision a una marcación de TSM Core y la
idempotencia de la entrega.

Sobre el sentido de la marcación
--------------------------------
El DS-K1T342 puede o no estar configurado en modo asistencia. Cuando lo está,
cada evento trae ``attendanceStatus`` (``checkIn``/``checkOut``/``breakIn``/
``breakOut``) y esa es la verdad: la persona eligió el sentido en el teclado
del equipo. Cuando no lo está, el evento llega con ``undefined`` y el sentido
hay que deducirlo, porque el terminal sólo sabe que alguien autenticó.

La deducción es la alternancia dentro de la jornada de la persona: si la
última marcación de la jornada fue un ingreso, la siguiente es una salida; si
no hubo ninguna, es un ingreso. La jornada la decide su horario, no la
medianoche (ver ``services.attendance_schedules``): la salida de las 04:00 de
un turno noche cierra la jornada del día anterior. Es la misma regla con la
que el tablero y los reportes leen las marcaciones, así que no pueden
discrepar.

Sobre la hora
-------------
El terminal marca en hora local. La API guarda UTC como todo el sistema. Un
evento con desfase explícito (``2026-09-22T07:12:03-05:00``) se convierte; uno
sin desfase se interpreta en hora de planta (``utils.plant_time``), que es lo
que el equipo tiene configurado.
"""

import os
import re
import secrets
import unicodedata
from datetime import datetime, time, timedelta, timezone

from werkzeug.security import check_password_hash, generate_password_hash

from db_config import db
from models.asistencia import (
    ATTENDANCE_EVENT_TYPES,
    ATTENDANCE_GROUPS,
    ATTENDANCE_JUSTIFICATION_REASONS,
    ATTENDANCE_WORKED_ELSEWHERE,
    AttendanceDevice,
    AttendanceEvent,
    AttendanceJustification,
    AttendancePerson,
    utc_now,
)
from services.attendance_schedules import (
    ScheduleBook,
    attribute_marks,
    events_window,
)
from utils.plant_time import PLANT_UTC_OFFSET, plant_day


class AttendanceError(Exception):
    """Fallo esperado del módulo, con el código que verá el cliente."""

    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


#: Subtipos ISAPI (``subEventType``) que representan una autenticación
#: concedida en los terminales de la serie DS-K1T3xx. Un evento cuyo subtipo no
#: esté aquí —rostro no reconocido, tarjeta ilegal, huella que no coincide— no
#: es una marcación y no entra al histórico.
#:
#: 1 tarjeta válida · 21 huella coincide · 38 huella + tarjeta ·
#: 75 rostro válido · 76 autenticación combinada · 977 código válido.
#: Se puede ampliar sin tocar código con ATTENDANCE_GRANTED_SUBEVENTS.
DEFAULT_GRANTED_SUBEVENTS = (1, 21, 38, 75, 76, 977)

#: ``majorEventType`` 5 = «evento» en ISAPI. Alarmas (1) y excepciones (2) no
#: son marcaciones.
ISAPI_EVENT_MAJOR = 5

#: Tope de eventos por entrega. El agente pagina; una entrega enorme sólo
#: alarga la transacción y el bloqueo.
MAX_EVENTS_PER_BATCH = 500


def granted_subevents():
    raw = os.environ.get('ATTENDANCE_GRANTED_SUBEVENTS', '')
    if not raw.strip():
        return set(DEFAULT_GRANTED_SUBEVENTS)
    values = set()
    for chunk in raw.replace(';', ',').split(','):
        chunk = chunk.strip()
        if chunk.isdigit():
            values.add(int(chunk))
    return values or set(DEFAULT_GRANTED_SUBEVENTS)


# --------------------------------------------------------------------------
# Jornada
# --------------------------------------------------------------------------

def day_bounds(day):
    """Rango UTC ``[inicio, fin)`` del día de planta ``day``."""
    start = datetime.combine(day, time.min) - PLANT_UTC_OFFSET
    return start, start + timedelta(days=1)


def to_plant_day(instant):
    """Día de planta al que pertenece un instante UTC ingenuo."""
    return plant_day(instant)


def parse_device_time(value):
    """Convierte la hora del terminal a UTC ingenuo.

    Acepta ISO 8601 con o sin desfase. Sin desfase se asume hora de planta,
    que es como viene configurado el equipo.
    """
    if isinstance(value, datetime):
        moment = value
    else:
        text = str(value or '').strip()
        if not text:
            raise AttendanceError('EVENT_TIME_MISSING', 'El evento no trae hora.', 422)
        if text.endswith(('Z', 'z')):
            text = f'{text[:-1]}+00:00'
        try:
            moment = datetime.fromisoformat(text)
        except ValueError:
            raise AttendanceError(
                'EVENT_TIME_INVALID',
                f'Hora de evento no reconocida: {value!r}.',
                422,
            ) from None
    if moment.tzinfo is None:
        return moment - PLANT_UTC_OFFSET
    return moment.astimezone(timezone.utc).replace(tzinfo=None)


# --------------------------------------------------------------------------
# Lectura del día
# --------------------------------------------------------------------------

def list_people(include_inactive=False):
    query = AttendancePerson.query
    if not include_inactive:
        query = query.filter(AttendancePerson.active.is_(True))
    return query.order_by(AttendancePerson.name.asc()).all()


def active_on(person, day, changes=()):
    """Whether a scheduled day belongs to the person's active periods."""
    ordered = sorted(changes, key=lambda item: (item.effective_on, item.created_at, item.id or 0))
    if not ordered:
        return bool(person.active)
    active = True
    for change in ordered:
        if change.effective_on > day:
            break
        active = bool(change.active)
    return active


def events_between(start, end, person_ids=None):
    query = AttendanceEvent.query.filter(
        AttendanceEvent.occurred_at >= start,
        AttendanceEvent.occurred_at < end,
    )
    if person_ids is not None:
        if not person_ids:
            return []
        query = query.filter(AttendanceEvent.person_id.in_(person_ids))
    return query.order_by(AttendanceEvent.occurred_at.asc()).all()


def last_event_by_person():
    """``{person_id: instante}`` de la marcación más reciente de cada persona.

    Una sola consulta agrupada en vez de una por persona: el padrón entero se
    revisa de golpe, y esa revisión es la que distingue a quien está de baja
    de quien simplemente no vino hoy.
    """
    rows = db.session.query(
        AttendanceEvent.person_id,
        db.func.max(AttendanceEvent.occurred_at),
    ).group_by(AttendanceEvent.person_id).all()
    return {person_id: last for person_id, last in rows}


def day_snapshot(day, include_inactive=False, now=None):
    """Padrón, marcaciones y terminales de una jornada.

    Cada persona se muestra en la jornada que está viviendo: la de ``day``,
    salvo que ``day`` sea hoy y siga, de madrugada, en el turno noche que
    empezó ayer. Las marcaciones llegan leídas en su jornada (``Mark``), con el
    sentido que les corresponde en ella.

    Devuelve ``(people, marks, devices, windows)``; ``windows`` es el horario
    de cada persona en la jornada mostrada.
    """
    now = now or utc_now()
    people = list_people(include_inactive=include_inactive)
    ids = [person.id for person in people]
    book = ScheduleBook(ids, day - timedelta(days=2), day + timedelta(days=1))
    today = plant_day(now)
    workdays = {
        person.id: book.current_workday(person, now) if day == today else day
        for person in people
    }
    lower, upper = events_window(min(workdays.values(), default=day), day)
    grouped = {}
    for event in events_between(lower, upper, ids):
        grouped.setdefault(event.person_id, []).append(event)
    marks = []
    for person in people:
        marks.extend(
            mark for mark in attribute_marks(person, grouped.get(person.id, []), book, now=now)
            if mark.workday == workdays[person.id]
        )
    windows = {person.id: book.window(person, workdays[person.id]) for person in people}
    devices = AttendanceDevice.query.order_by(AttendanceDevice.name.asc()).all()
    return people, marks, devices, windows


def person_history(person, until_day, days=5):
    """Últimas jornadas de una persona, la más reciente primero.

    Se recorre hacia atrás desde el día anterior a ``until_day`` y se devuelven
    las jornadas programadas, con o sin registro: una jornada sin marcaciones
    es información —faltó, o marcó en otra puerta—, no una fila que se
    esconde. Un día sin jornada programada sólo aparece si trabajó.
    """
    if days <= 0:
        return []
    first_day = until_day - timedelta(days=days * 2)
    book = ScheduleBook([person.id], first_day - timedelta(days=2), until_day)
    lower, upper = events_window(first_day, until_day - timedelta(days=1))
    rows = AttendanceEvent.query.filter(
        AttendanceEvent.person_id == person.id,
        AttendanceEvent.occurred_at >= lower,
        AttendanceEvent.occurred_at < upper,
    ).all()

    by_day = {}
    # Son jornadas anteriores a ``until_day``: ya cerradas.
    for mark in attribute_marks(person, rows, book, now=utc_now()):
        by_day.setdefault(mark.workday, []).append(mark)

    history = []
    cursor = until_day
    while len(history) < days and cursor > first_day:
        cursor -= timedelta(days=1)
        day_marks = by_day.get(cursor, [])
        if not day_marks and not book.window(person, cursor).scheduled:
            continue
        first_in = next(
            (item for item in day_marks if item.event_type == 'IN'), None
        )
        last_out = next(
            (item for item in reversed(day_marks) if item.event_type == 'OUT'),
            None,
        )
        history.append({
            'date': cursor.isoformat(),
            'first_in': first_in.occurred_at if first_in else None,
            'last_out': last_out.occurred_at if last_out else None,
            'event_count': len(day_marks),
        })
    return history


# --------------------------------------------------------------------------
# Terminales
# --------------------------------------------------------------------------

def issue_ingest_token(device):
    """Emite un token nuevo para el agente y guarda sólo su hash."""
    token = secrets.token_urlsafe(32)
    device.ingest_token_hash = generate_password_hash(token)
    return token


def device_from_token(token):
    """Terminal activo al que pertenece el token, o ``None``.

    Se recorren los terminales porque son unidades —una puerta, dos— y un
    índice por token exigiría guardarlo en claro o truncado.
    """
    if not token:
        return None
    candidates = AttendanceDevice.query.filter(
        AttendanceDevice.active.is_(True),
        AttendanceDevice.ingest_token_hash.isnot(None),
    ).all()
    for device in candidates:
        if check_password_hash(device.ingest_token_hash, token):
            return device
    return None


def touch_device(device, event_at=None):
    """Registra que el agente habló, con o sin eventos que entregar."""
    device.last_seen_at = utc_now()
    if event_at and (device.last_event_at is None or event_at > device.last_event_at):
        device.last_event_at = event_at


# --------------------------------------------------------------------------
# Ingesta
# --------------------------------------------------------------------------

def _clean(value):
    return str(value).strip() if value is not None else ''


def normalize_isapi_event(payload):
    """Traduce un evento ISAPI de Hikvision al contrato interno.

    Acepta tanto el sobre completo que publica la notificación HTTP del equipo
    —``{"eventType": ..., "AccessControllerEvent": {...}}``— como el bloque
    ``AccessControllerEvent`` suelto, que es lo que devuelve la búsqueda
    ``/ISAPI/AccessControl/AcsEvent``.

    Devuelve ``None`` cuando el evento no es una marcación (autenticación
    denegada, evento de puerta, latido del equipo).
    """
    if not isinstance(payload, dict):
        return None
    inner = payload.get('AccessControllerEvent')
    if not isinstance(inner, dict):
        inner = payload if 'employeeNoString' in payload or 'employeeNo' in payload else None
    if not isinstance(inner, dict):
        return None

    major = inner.get('majorEventType', inner.get('major'))
    minor = inner.get('subEventType', inner.get('minor'))
    if major is not None and int(major) != ISAPI_EVENT_MAJOR:
        return None
    if minor is not None and int(minor) not in granted_subevents():
        return None

    person_key = _clean(inner.get('employeeNoString') or inner.get('employeeNo'))
    if not person_key:
        return None

    occurred_at = (
        payload.get('dateTime')
        or inner.get('dateTime')
        or inner.get('time')
        or payload.get('time')
    )
    serial = inner.get('serialNo', payload.get('serialNo'))
    return {
        'hikvision_person_id': person_key,
        'occurred_at': occurred_at,
        'hikvision_event_id': int(serial) if str(serial or '').lstrip('-').isdigit() else None,
        'event_type': _attendance_status_to_type(inner.get('attendanceStatus')),
    }


def _attendance_status_to_type(status):
    """``attendanceStatus`` del terminal → sentido de la marcación.

    ``breakOut``/``breakIn`` se pliegan a OUT/IN: la jornada ya cuenta el
    almuerzo como una salida y un reingreso. Cuando exista la pantalla de
    descansos se separarán sin tocar lo ya registrado, porque el evento
    original conserva su hora y su sentido.
    """
    value = _clean(status).lower()
    if value in {'checkin', 'breakin'}:
        return 'IN'
    if value in {'checkout', 'breakout'}:
        return 'OUT'
    return None


def normalize_payload(body):
    """Lista de marcaciones normalizadas a partir del cuerpo recibido.

    Tres formas admitidas, en este orden:

    1. ``{"events": [...]}`` — entrega en lote del agente local.
    2. Un evento ISAPI completo — notificación HTTP del propio terminal.
    3. Un evento ya normalizado — integración propia o corrección puntual.
    """
    if not isinstance(body, dict):
        raise AttendanceError(
            'PAYLOAD_INVALID', 'El cuerpo debe ser un objeto JSON.', 400
        )
    raw_events = body.get('events')
    if raw_events is None:
        raw_events = [body]
    if not isinstance(raw_events, list):
        raise AttendanceError(
            'PAYLOAD_INVALID', '«events» debe ser una lista.', 400
        )
    if len(raw_events) > MAX_EVENTS_PER_BATCH:
        raise AttendanceError(
            'BATCH_TOO_LARGE',
            f'Máximo {MAX_EVENTS_PER_BATCH} marcaciones por entrega.',
            413,
        )

    normalized = []
    for index, item in enumerate(raw_events):
        if not isinstance(item, dict):
            raise AttendanceError(
                'PAYLOAD_INVALID', f'La marcación {index} no es un objeto.', 400
            )
        # Un evento ISAPI se reconoce por su sobre o por su tipo mayor. La
        # búsqueda ``AcsEvent`` devuelve también eventos sin persona —puerta
        # forzada, coacción—: los descarta el normalizador, no el remitente.
        if any(key in item for key in (
            'AccessControllerEvent', 'employeeNoString', 'majorEventType', 'major',
        )):
            parsed = normalize_isapi_event(item)
            if parsed is None:
                continue  # No es una marcación: se descarta en silencio.
            normalized.append(parsed)
            continue
        person_key = _clean(
            item.get('hikvision_person_id') or item.get('employee_no')
        )
        if not person_key:
            raise AttendanceError(
                'PERSON_KEY_MISSING',
                f'La marcación {index} no identifica a la persona.',
                422,
            )
        event_type = _clean(item.get('event_type')).upper() or None
        if event_type and event_type not in ATTENDANCE_EVENT_TYPES:
            raise AttendanceError(
                'EVENT_TYPE_INVALID',
                f'Sentido de marcación no reconocido: {event_type}.',
                422,
            )
        serial = item.get('hikvision_event_id', item.get('serial_no'))
        normalized.append({
            'hikvision_person_id': person_key,
            'occurred_at': item.get('occurred_at') or item.get('time'),
            'hikvision_event_id': (
                int(serial) if str(serial or '').lstrip('-').isdigit() else None
            ),
            'event_type': event_type,
        })
    return normalized


def _already_registered(device_id, person_id, occurred_at):
    """¿Existe ya esa marcación exacta? Respaldo para eventos sin serial."""
    return AttendanceEvent.query.filter_by(
        device_id=device_id, person_id=person_id, occurred_at=occurred_at
    ).first() is not None


def _infer_directions(new_events, people):
    """Sentido de las marcaciones que el terminal no declaró.

    Se lee cada persona en su jornada —con la misma regla que el tablero y los
    reportes (``services.attendance_schedules``)— junto con lo que ya tenía
    guardado alrededor. Una sola consulta por persona, no por marcación: en una
    importación histórica son miles de eventos contra una base remota.
    """
    by_person = {}
    for event in new_events:
        by_person.setdefault(event.person_id, []).append(event)
    pending = {
        person_id: items for person_id, items in by_person.items()
        if any(item.direction_inferred for item in items)
    }
    if not pending:
        return
    days = [plant_day(event.occurred_at) for items in pending.values() for event in items]
    book = ScheduleBook(list(pending), min(days) - timedelta(days=2), max(days) + timedelta(days=1))
    lower, _ = events_window(min(days), max(days))
    upper = max(event.occurred_at for items in pending.values() for event in items)
    for person_id, items in pending.items():
        stored = AttendanceEvent.query.filter(
            AttendanceEvent.person_id == person_id,
            AttendanceEvent.occurred_at >= lower,
            AttendanceEvent.occurred_at <= upper,
        ).all()
        incoming = {id(event) for event in items}
        for mark in attribute_marks(people[person_id], stored + items, book):
            if id(mark.event) in incoming and mark.event.direction_inferred:
                mark.event.event_type = mark.event_type


def ingest(device, payload):
    """Registra una entrega del agente. Idempotente por ``(device, serial)``.

    Devuelve el recuento de lo aceptado, lo repetido y lo rechazado. Un evento
    de una persona que no está en el padrón **no se inventa**: se rechaza con
    su ``employeeNo`` para que el administrador la registre y el agente pueda
    reenviar el rango.
    """
    events = normalize_payload(payload)
    accepted = []
    duplicated = 0
    rejected = []
    inactive_marked = set()

    known = {
        person.hikvision_person_id: person
        for person in AttendancePerson.query.all()
    }
    seen_serials = set()
    seen_moments = set()
    # Los seriales que este terminal ya tiene, resueltos de una vez. Preguntar
    # por cada evento costaba un viaje a la base por marcación: contra una base
    # remota, eso convierte una importación de un mes en una espera de veinte
    # minutos.
    batch_serials = {
        item['hikvision_event_id'] for item in events
        if item['hikvision_event_id'] is not None
    }
    known_serials = set()
    if batch_serials:
        known_serials = {
            row[0] for row in db.session.query(AttendanceEvent.hikvision_event_id)
            .filter(
                AttendanceEvent.device_id == device.id,
                AttendanceEvent.hikvision_event_id.in_(batch_serials),
            ).all()
        }

    for item in events:
        person = known.get(item['hikvision_person_id'])
        if person is None:
            rejected.append({
                'hikvision_person_id': item['hikvision_person_id'],
                'code': 'PERSON_NOT_REGISTERED',
                'message': 'La persona no está registrada en control de asistencia.',
            })
            continue
        occurred_at = parse_device_time(item['occurred_at'])
        serial = item['hikvision_event_id']
        if serial is not None:
            if serial in seen_serials:
                duplicated += 1
                continue
            if serial in known_serials:
                duplicated += 1
                continue
            seen_serials.add(serial)
        elif (person.id, occurred_at) in seen_moments or _already_registered(
            device.id, person.id, occurred_at,
        ):
            # Sin ``serialNo`` la llave natural no existe y la restricción de
            # la tabla no puede proteger nada. Un reintento del agente tras un
            # tiempo de espera agotado duplicaría la marcación, así que el
            # mismo instante y la misma persona en la misma puerta se tratan
            # como la misma marcación.
            duplicated += 1
            continue
        else:
            seen_moments.add((person.id, occurred_at))

        declared = item['event_type']
        # La marcación es evidencia, no una orden para cambiar una baja manual.
        if not person.active:
            inactive_marked.add(person.hikvision_person_id)
        accepted.append(AttendanceEvent(
            person_id=person.id,
            device_id=device.id,
            hikvision_event_id=serial,
            occurred_at=occurred_at,
            event_type=declared or 'IN',
            direction_inferred=declared is None,
            received_at=utc_now(),
            source='DEVICE',
            inactive_at_ingest=not person.active,
        ))

    _infer_directions(accepted, {person.id: person for person in known.values()})
    db.session.add_all(accepted)

    # El máximo, no el último del lote: una importación histórica llega en
    # orden cronológico, pero una reentrega puede traer el orden que quiera y
    # `last_event_at` debe reflejar la marcación más reciente del terminal.
    touch_device(
        device,
        max((event.occurred_at for event in accepted), default=None),
    )
    return {
        'accepted': accepted,
        'duplicated': duplicated,
        'rejected': rejected,
        'inactive_marked': sorted(inactive_marked),
    }


# --------------------------------------------------------------------------
# Clasificación por el directorio de producción
# --------------------------------------------------------------------------
#
# El módulo es independiente del MES y así se queda: esto **no** es una
# relación operativa, es una ayuda de importación. Al cargar el padrón se mira
# una vez el directorio de producción para deducir el área de cada persona, se
# guarda esa área en `attendance_people` y no se vuelve a consultar nunca. El
# tablero del día no lee producción.
#
# Existe porque el dato ya está: producción sabe quién es de GRATING y quién de
# TELECOM. Pedirlo otra vez a mano sería inventar trabajo, y escribirlo dos
# veces sería inventar una discrepancia.

def _name_key(value):
    """Misma normalización que `personal_produccion.nombre_clave`."""
    normalized = unicodedata.normalize('NFKD', str(value or ''))
    without_accents = ''.join(
        character for character in normalized
        if not unicodedata.combining(character)
    )
    return re.sub(r'\s+', ' ', without_accents).strip().casefold()


#: Palabras mínimas para arriesgar un emparejamiento. Con dos —un apellido y
#: un nombre— dos hermanos se confundirían.
MIN_NAME_TOKENS = 3

#: Longitud mínima para aceptar una palabra abreviada como prefijo. Los
#: registros recortan («CRISTOPHER GUI» por GUILLERMO) y sin esto esas filas no
#: emparejarían con nadie.
MIN_NAME_PREFIX = 3


def name_tokens(value):
    """Palabras del nombre, sin tildes, sin signos y en minúscula."""
    key = re.sub(r'[^0-9a-zñ ]', ' ', _name_key(value))
    return frozenset(part for part in key.split() if part)


def _same_word(one, other):
    if one == other:
        return True
    shorter, longer = (one, other) if len(one) <= len(other) else (other, one)
    return len(shorter) >= MIN_NAME_PREFIX and longer.startswith(shorter)


def same_person(left, right):
    """¿Son la misma persona escrita de dos formas?

    Regla: **todas** las palabras del nombre más corto tienen que aparecer en
    el más largo. Exigir la cobertura completa del corto es lo que separa a
    «Ricardo Tacuri Torres» de «Tacuri Torres Josue Daniel»: comparten los dos
    apellidos, pero «ricardo» no está en el otro.

    Lo que sí se tolera es que el largo traiga palabras de más —un segundo
    nombre que el terminal no registró— y que una palabra venga recortada. Sin
    esa tolerancia el emparejamiento contra el directorio de producción falla
    en la mayoría de los casos reales: el terminal guarda «Nombre Apellido
    Apellido» y la planilla «APELLIDOS NOMBRES COMPLETOS».
    """
    small, large = (left, right) if len(left) <= len(right) else (right, left)
    if len(small) < MIN_NAME_TOKENS:
        return False
    return all(
        any(_same_word(part, other) for other in large)
        for part in small
    )


def production_group_index():
    """``[(palabras, grupo)]`` a partir del directorio de producción.

    GRATING va a su propio grupo; cualquier otra línea —TELECOM, o ninguna—
    es producción de planta, que comparte horario con grating.
    """
    from models.produccion import PersonalProduccion

    index = []
    rows = PersonalProduccion.query.with_entities(
        PersonalProduccion.nombre, PersonalProduccion.linea,
    ).all()
    for nombre, linea in rows:
        tokens = name_tokens(nombre)
        if tokens:
            group = 'GRATING' if _clean(linea).upper() == 'GRATING' else 'PRODUCTION'
            index.append((tokens, group))
    return index


def ensure_production_profile(person):
    """Ficha de Personal de producción para quien pasa al grupo Producción.

    RR. HH. ubica a la persona; si la pone en Producción, entra también al
    directorio de producción sin volver a escribirla. Primero se busca si ya
    existe —por DNI y, si no, por nombre, con la misma regla que empareja el
    terminal con el directorio— para no duplicar a nadie; si hay dudas (dos
    candidatos) no se elige a ciegas y se deja para vincular a mano. Si no
    existe, se crea en la línea TELECOM, activa y sin puesto: el puesto lo
    asigna producción.

    Devuelve la ficha vinculada, o ``None`` si no hizo nada.
    """
    from models.produccion import PersonalProduccion

    if person.attendance_group != 'PRODUCTION' or person.production_person_id is not None:
        return None
    taken = {
        value for (value,) in db.session.query(AttendancePerson.production_person_id).filter(
            AttendancePerson.production_person_id.isnot(None),
            AttendancePerson.id != person.id,
        )
    }
    candidates = [row for row in PersonalProduccion.query.all() if row.id not in taken]
    document = _clean(person.document)
    match = [row for row in candidates if document and _clean(row.documento_identidad) == document]
    if len(match) != 1:
        tokens = name_tokens(person.name)
        match = [row for row in candidates if same_person(tokens, name_tokens(row.nombre))]
    if len(match) > 1:
        return None
    if match:
        target = match[0]
        target.activo = True
    else:
        key = _name_key(person.name)
        if PersonalProduccion.query.filter_by(nombre_clave=key).first() is not None:
            # El mismo nombre ya tiene ficha y otra persona del marcador la
            # usa: homónimos. Que lo resuelva alguien.
            return None
        target = PersonalProduccion(
            nombre=person.name, nombre_clave=key, documento_identidad=document or None,
            linea='TELECOM', activo=True,
        )
        db.session.add(target)
        db.session.flush()
    person.production_person_id = target.id
    return target


def infer_group(name, index, default_office):
    """Grupo de una persona y de dónde salió, para poder informarlo.

    Un nombre que encaja con dos líneas distintas del directorio no se resuelve
    a ciegas: se deja en el grupo por descarte para que alguien lo mire.
    """
    tokens = name_tokens(name)
    hits = {group for entry, group in index if same_person(tokens, entry)}
    if len(hits) == 1:
        return hits.pop(), 'produccion'
    return default_office, 'descarte'


# --------------------------------------------------------------------------
# Padrón
# --------------------------------------------------------------------------

def validate_person_payload(data, existing=None):
    """Valida y normaliza el alta o la edición de una persona del padrón."""
    if not isinstance(data, dict):
        raise AttendanceError(
            'PAYLOAD_INVALID', 'El cuerpo debe ser un objeto JSON.', 400
        )

    def field(key, fallback):
        return data[key] if key in data else fallback

    person_key = _clean(field(
        'hikvision_person_id', existing.hikvision_person_id if existing else ''
    ))
    name = _clean(field('name', existing.name if existing else ''))
    group = _clean(field(
        'attendance_group', existing.attendance_group if existing else ''
    )).upper()
    document = _clean(field('document', existing.document if existing else ''))
    position = _clean(field('position', existing.position if existing else ''))
    active = bool(field('active', existing.active if existing else True))

    if not person_key:
        raise AttendanceError(
            'PERSON_KEY_REQUIRED',
            'Indica el número de empleado del terminal (employeeNo).',
            422,
        )
    if not name:
        raise AttendanceError('NAME_REQUIRED', 'Indica el nombre.', 422)
    if group not in ATTENDANCE_GROUPS:
        raise AttendanceError(
            'GROUP_INVALID',
            f'Grupo no reconocido. Usa uno de: {", ".join(ATTENDANCE_GROUPS)}.',
            422,
        )
    return {
        'hikvision_person_id': person_key,
        'name': name,
        'document': document,
        'attendance_group': group,
        'position': position or None,
        'active': active,
    }


def upsert_person(values):
    """Crea o actualiza por ``hikvision_person_id``.

    Es lo que usa la sincronización del padrón desde el terminal: el agente
    trae la lista de usuarios del equipo y esta función la concilia sin tocar
    el historial de marcaciones de nadie.
    """
    person = AttendancePerson.query.filter_by(
        hikvision_person_id=values['hikvision_person_id']
    ).first()
    created = person is None
    if created:
        person = AttendancePerson(**values)
        db.session.add(person)
    else:
        for key, value in values.items():
            if key == 'active':
                continue  # La sincronización nunca revierte una decisión de RR. HH.
            setattr(person, key, value)
    db.session.flush()
    return person, created


# ---------------------------------------------------------------------------
# Justificación de jornadas
#
# Una justificación no corrige una marcación: la explica. Por eso vive en su
# propia tabla, guarda quién la registró y nunca escribe en
# ``attendance_events``, que sigue siendo lo que entregó el equipo.
# ---------------------------------------------------------------------------

#: Tope de horas que se pueden cargar a mano en un día. No es una regla
#: laboral: es el freno para que un error de tipeo no meta 100 horas.
MAX_MANUAL_MINUTES = 16 * 60


def validate_justification_payload(data):
    """Valida el motivo, la nota y las horas cargadas a mano."""
    if not isinstance(data, dict):
        raise AttendanceError('PAYLOAD_INVALID', 'El cuerpo debe ser un objeto JSON.', 400)

    reason = _clean(data.get('reason')).upper()
    if reason not in ATTENDANCE_JUSTIFICATION_REASONS:
        raise AttendanceError(
            'REASON_INVALID',
            f'Motivo no reconocido. Usa uno de: {", ".join(ATTENDANCE_JUSTIFICATION_REASONS)}.',
            422,
        )

    note = _clean(data.get('note'))
    if len(note) > 500:
        raise AttendanceError('NOTE_TOO_LONG', 'La nota no puede pasar de 500 caracteres.', 422)

    def minutes(key):
        value = data.get(key) or 0
        try:
            value = int(value)
        except (TypeError, ValueError):
            raise AttendanceError('HOURS_INVALID', 'Las horas deben ser un número de minutos.', 422) from None
        if value < 0 or value > MAX_MANUAL_MINUTES:
            raise AttendanceError(
                'HOURS_INVALID',
                f'Las horas cargadas a mano van de 0 a {MAX_MANUAL_MINUTES // 60} h.',
                422,
            )
        return value

    jornal = minutes('jornal_minutes')
    overtime = minutes('overtime_minutes')

    # Nadie trabaja durante sus vacaciones: aceptar horas ahí convertiría el
    # reporte en ficción, y el reporte es lo que se firma.
    if reason not in ATTENDANCE_WORKED_ELSEWHERE and (jornal or overtime):
        raise AttendanceError(
            'HOURS_NOT_ALLOWED',
            'Sólo se pueden cargar horas cuando la persona trabajó fuera de planta '
            '(obra o comisión).',
            422,
        )

    return {'reason': reason, 'note': note,
            'jornal_minutes': jornal, 'overtime_minutes': overtime}


def save_justification(person, day, values, user_id=None):
    """Crea o reemplaza la justificación de esa persona en ese día."""
    record = AttendanceJustification.query.filter_by(
        person_id=person.id, day=day,
    ).first()
    if record is None:
        record = AttendanceJustification(person_id=person.id, day=day, created_by=user_id)
        db.session.add(record)
    record.reason = values['reason']
    record.note = values['note']
    record.jornal_minutes = values['jornal_minutes']
    record.overtime_minutes = values['overtime_minutes']
    record.created_by = user_id or record.created_by
    db.session.commit()
    return record


def remove_justification(person_id, day):
    record = AttendanceJustification.query.filter_by(person_id=person_id, day=day).first()
    if record is None:
        raise AttendanceError(
            'JUSTIFICATION_NOT_FOUND', 'Esa jornada no tiene justificación.', 404,
        )
    db.session.delete(record)
    db.session.commit()


def justifications_between(start_day, end_day, person_ids=None):
    """``{(person_id, day): registro}`` del rango, para cruzar con las jornadas."""
    query = AttendanceJustification.query.filter(
        AttendanceJustification.day >= start_day,
        AttendanceJustification.day <= end_day,
    )
    if person_ids is not None:
        if not person_ids:
            return {}
        query = query.filter(AttendanceJustification.person_id.in_(person_ids))
    return {(row.person_id, row.day): row for row in query.all()}
