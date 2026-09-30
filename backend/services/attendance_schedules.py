"""Horarios y jornada operativa del control de asistencia.

Una jornada no es un día de calendario. Quien entra a las 19:00 y sale a las
04:00 trabajó una sola jornada, la del día en que entró; cortar a medianoche
la partía en dos días incompletos —«falta salida» el primero y un ingreso de
madrugada el segundo—. Aquí vive la única regla que decide a qué jornada
pertenece cada marcación, y la usan por igual la ingesta del terminal, el
tablero del día, el histórico y los reportes.

Qué horario rige a una persona en una fecha:

1. El que tenga asignado con vigencia que cubra esa fecha.
2. Si no, el habitual de su grupo: planta para producción y grating, oficina
   para los dos grupos de oficina.

Si la base no tiene horarios habituales —una instalación sin la migración
0061, o la base de pruebas— se usan los mismos valores con los que la
migración los siembra, para que el cálculo no cambie por ello.

A qué jornada pertenece una marcación:

- A la del día anterior si ese día el horario cruzaba la medianoche y la
  marcación cae antes de su salida más ``CARRY_AFTER_END``. Es la salida de
  madrugada del turno noche, aunque se quede un rato después.
- A la del día anterior si esa jornada quedó abierta —el último movimiento fue
  un ingreso— y la marcación es anterior al ingreso del día menos
  ``EARLY_ARRIVAL``. Es quien trabajó de corrido pasada la medianoche.
- Si no, a la de su día de calendario.

El sentido de la marcación se respeta cuando el terminal lo declaró. Cuando se
dedujo, se vuelve a deducir por alternancia dentro de la jornada: la primera
marcación es ingreso, la siguiente salida, y así. Nada de esto modifica una
marcación guardada; es una lectura.
"""

from dataclasses import dataclass
import json
from datetime import date, datetime, time, timedelta
from types import SimpleNamespace

from models.asistencia import (
    AttendanceSchedule,
    AttendanceScheduleVersion,
    AttendanceShiftAssignment,
)
from utils.plant_time import PLANT_UTC_OFFSET, plant_day


#: Cuánto después de la salida de un turno que cruza la medianoche una
#: marcación todavía le pertenece.
CARRY_AFTER_END = timedelta(hours=6)

#: Cuánto antes del ingreso programado una marcación deja de ser el ingreso
#: del día y pasa a ser la salida de una jornada que seguía abierta.
EARLY_ARRIVAL = timedelta(hours=2)

#: Dos marcaciones de una persona dentro de este lapso son la misma: quien
#: pasa el dedo dos veces al salir no vuelve a entrar. Es el mismo margen con
#: el que el reporte aparta las repetidas.
REPEAT_WINDOW = timedelta(minutes=3)

WEEKDAY_NAMES = ('Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom')


def _day(weekday, start, end, jornal, break_start=720, break_end=780):
    return SimpleNamespace(
        weekday=weekday, start_minute=start, end_minute=end,
        break_start_minute=break_start, break_end_minute=break_end,
        jornal_minutes=jornal,
    )


#: Los horarios habituales, con los mismos valores que siembra la migración.
BUILTIN_DEFAULTS = {
    'PLANT': SimpleNamespace(
        id=None, name='Planta', default_scope='PLANT', active=True,
        days=[_day(weekday, 420, 960, 480) for weekday in range(6)],
    ),
    'OFFICE': SimpleNamespace(
        id=None, name='Oficina', default_scope='OFFICE', active=True,
        days=[_day(weekday, 510, 1110, 540) for weekday in range(5)],
    ),
}


def scope_for_group(group):
    return 'OFFICE' if str(group or '').startswith('OFFICE') else 'PLANT'


def clock(minutes):
    minutes %= 1440
    return f'{minutes // 60:02d}:{minutes % 60:02d}'


def schedule_summary(schedule):
    """«Lun a Sáb 07:00–16:00»: días agrupados cuando comparten franja."""
    groups = []
    for day in sorted(schedule.days, key=lambda item: item.weekday):
        span = f'{clock(day.start_minute)}–{clock(day.end_minute)}'
        if groups and groups[-1][2] == span and groups[-1][1] == day.weekday - 1:
            groups[-1][1] = day.weekday
        else:
            groups.append([day.weekday, day.weekday, span])
    parts = []
    for first, last, span in groups:
        days = WEEKDAY_NAMES[first] if first == last else f'{WEEKDAY_NAMES[first]} a {WEEKDAY_NAMES[last]}'
        parts.append(f'{days} {span}')
    return ' · '.join(parts) or 'Sin días programados'


@dataclass(frozen=True)
class DayWindow:
    """El horario de una persona en una jornada, en instantes UTC."""

    day: date
    schedule_id: int | None
    schedule_name: str
    scheduled: bool
    start: datetime
    end: datetime
    break_start: datetime | None
    break_end: datetime | None
    jornal_minutes: int

    @property
    def crosses_midnight(self):
        return self.end > _midnight(self.day) + timedelta(days=1)

    @property
    def label(self):
        start = self.start + PLANT_UTC_OFFSET
        end = self.end + PLANT_UTC_OFFSET
        return f'{self.schedule_name} · {start:%H:%M}–{end:%H:%M}'


def _midnight(day):
    """Medianoche de planta del día, en UTC ingenuo."""
    return datetime.combine(day, time.min) - PLANT_UTC_OFFSET


def day_window(schedule, day):
    """Franja de ``schedule`` en ``day``.

    Un día sin fila en el horario no tiene jornada programada, pero la franja
    se sigue calculando con la del primer día del horario: hace falta para
    saber si un domingo trabajado en turno noche cruza la medianoche.
    """
    rows = sorted(schedule.days, key=lambda item: item.weekday)
    row = next((item for item in rows if item.weekday == day.weekday()), None)
    reference = row or (rows[0] if rows else _day(day.weekday(), 420, 960, 480))
    midnight = _midnight(day)
    start = reference.start_minute
    end = reference.end_minute if reference.end_minute > start else reference.end_minute + 1440
    break_start = break_end = None
    if reference.break_start_minute is not None:
        opens = reference.break_start_minute
        if opens < start:
            opens += 1440
        length = (reference.break_end_minute - reference.break_start_minute) % 1440
        break_start = midnight + timedelta(minutes=opens)
        break_end = break_start + timedelta(minutes=length)
    return DayWindow(
        day=day,
        schedule_id=schedule.id,
        schedule_name=schedule.name,
        scheduled=row is not None,
        start=midnight + timedelta(minutes=start),
        end=midnight + timedelta(minutes=end),
        break_start=break_start,
        break_end=break_end,
        jornal_minutes=reference.jornal_minutes if row is not None else 0,
    )


class ScheduleBook:
    """Horarios y asignaciones de un grupo de personas, leídos una sola vez.

    Un reporte de un mes recorre cientos de pares (persona, día); resolver cada
    uno con su propia consulta convierte una lectura en una espera.
    """

    def __init__(self, person_ids, start_day=None, end_day=None):
        schedules = AttendanceSchedule.query.all()
        self.schedules = {item.id: item for item in schedules}
        self.defaults = dict(BUILTIN_DEFAULTS)
        for item in schedules:
            if item.default_scope:
                self.defaults[item.default_scope] = item
        self.versions = {}
        for version in AttendanceScheduleVersion.query.order_by(AttendanceScheduleVersion.effective_on).all():
            self.versions.setdefault(version.schedule_id, []).append(version)
        self.assignments = {}
        ids = [person_id for person_id in person_ids if person_id is not None]
        if ids:
            query = AttendanceShiftAssignment.query.filter(
                AttendanceShiftAssignment.person_id.in_(ids)
            )
            if end_day is not None:
                query = query.filter(AttendanceShiftAssignment.starts_on <= end_day)
            if start_day is not None:
                query = query.filter(
                    (AttendanceShiftAssignment.ends_on.is_(None))
                    | (AttendanceShiftAssignment.ends_on >= start_day)
                )
            for item in query.all():
                self.assignments.setdefault(item.person_id, []).append(item)
        self._windows = {}

    def schedule_for(self, person, day):
        for item in self.assignments.get(person.id, ()):
            if item.starts_on <= day and (item.ends_on is None or day <= item.ends_on):
                schedule = self.schedules.get(item.schedule_id)
                if schedule is not None:
                    return self._dated(schedule, day)
        return self._dated(self.defaults[scope_for_group(person.attendance_group)], day)

    def _dated(self, schedule, day):
        if schedule.id is None:
            return schedule
        versions = self.versions.get(schedule.id, ())
        version = next((item for item in reversed(versions) if item.effective_on <= day), None)
        if version is None:
            return schedule
        payload = json.loads(version.payload_json)
        return SimpleNamespace(id=schedule.id, name=payload['name'],
                               days=[SimpleNamespace(**item) for item in payload['days']])

    def window(self, person, day):
        key = (person.id, day)
        if key not in self._windows:
            self._windows[key] = day_window(self.schedule_for(person, day), day)
        return self._windows[key]

    def current_workday(self, person, now):
        """Jornada que la persona está viviendo en ``now``.

        De madrugada, quien tiene turno noche sigue en la jornada de ayer.
        """
        today = plant_day(now)
        previous = self.window(person, today - timedelta(days=1))
        if previous.crosses_midnight and now < previous.end + CARRY_AFTER_END:
            return previous.day
        return today


@dataclass(frozen=True)
class Mark:
    """Una marcación leída en su jornada, con el sentido que le corresponde.

    Expone los mismos atributos que ``AttendanceEvent`` que leen los cálculos,
    así que se puede pasar donde antes se pasaba el evento.
    """

    event: object
    workday: date
    event_type: str

    @property
    def id(self):
        return self.event.id

    @property
    def occurred_at(self):
        return self.event.occurred_at

    @property
    def source(self):
        return self.event.source

    @property
    def person_id(self):
        return self.event.person_id


def attribute_marks(person, events, book, now=None):
    """Reparte las marcaciones de una persona en jornadas y fija su sentido.

    ``events`` debe incluir al menos el día anterior al primero que interesa:
    sin él no se sabe si la primera marcación de la mañana cierra la jornada
    de ayer.

    Con ``now``, las jornadas ya cerradas se revisan (``_repair_closed_day``):
    una marcación rápida que se tomó por repetida puede ser un regreso real.
    """
    entries = []
    last_type = {}
    last_counted = {}
    for event in sorted(events, key=lambda item: (item.occurred_at, item.id or 0)):
        calendar_day = plant_day(event.occurred_at)
        previous = calendar_day - timedelta(days=1)
        target = calendar_day
        previous_window = book.window(person, previous)
        if previous_window.crosses_midnight and event.occurred_at < previous_window.end + CARRY_AFTER_END:
            target = previous
        elif (
            last_type.get(previous) == 'IN'
            and event.occurred_at < book.window(person, calendar_day).start - EARLY_ARRIVAL
        ):
            target = previous
        declared = getattr(event, 'direction_inferred', None) is False
        repeat_gap = None
        if declared:
            kind = event.event_type
            last_counted[target] = event.occurred_at
        elif target in last_counted and event.occurred_at - last_counted[target] <= REPEAT_WINDOW:
            # Marcó dos veces seguidas: es la misma marcación, no un ingreso
            # nuevo. Con el mismo sentido el reporte la aparta como repetida.
            kind = last_type[target]
            repeat_gap = event.occurred_at - last_counted[target]
        else:
            kind = 'OUT' if last_type.get(target) == 'IN' else 'IN'
            last_counted[target] = event.occurred_at
        last_type[target] = kind
        entries.append({'event': event, 'workday': target, 'kind': kind,
                        'declared': declared, 'repeat_gap': repeat_gap})
    if now is not None:
        for workday in {entry['workday'] for entry in entries if entry['repeat_gap'] is not None}:
            if not is_current(book.window(person, workday), now):
                _repair_closed_day([entry for entry in entries if entry['workday'] == workday])
    return [Mark(event=entry['event'], workday=entry['workday'], event_type=entry['kind']) for entry in entries]


def _repair_closed_day(entries):
    """Una jornada cerrada que quedó impar por tomar un regreso como repetida.

    Mientras la jornada sigue abierta, una marcación a menos de tres minutos de
    la anterior no se distingue de un doble toque: se toma como repetida. Con
    la jornada cerrada ya se ve el día entero. Si así quedó sin cerrar —un
    ingreso sin salida—, la repetida con más minutos de separación era en
    realidad un regreso: salió a la 13:00, volvió 13:02 y salió 19:00. Se
    releen los sentidos del día con ella como marcación propia.

    Sólo aplica a sentidos deducidos: un día con alguno declarado por el
    terminal no se toca.
    """
    if any(entry['declared'] for entry in entries):
        return
    counted = sum(1 for entry in entries if entry['repeat_gap'] is None)
    if counted % 2 == 0:
        return
    candidate = max((entry for entry in entries if entry['repeat_gap'] is not None),
                    key=lambda entry: entry['repeat_gap'])
    candidate['repeat_gap'] = None
    last = None
    for entry in entries:
        if entry['repeat_gap'] is not None and last is not None:
            entry['kind'] = last
        else:
            entry['kind'] = 'OUT' if last == 'IN' else 'IN'
        last = entry['kind']


def events_window(start_day, end_day):
    """Rango UTC que hay que leer para resolver las jornadas de ``[start, end]``.

    Dos días antes, porque la jornada del día anterior al primero decide a
    quién pertenece la primera marcación; uno después, porque la salida de
    madrugada de la última jornada cae al día siguiente.
    """
    return _midnight(start_day - timedelta(days=2)), _midnight(end_day + timedelta(days=2))


def is_current(window, now):
    """La jornada todavía puede recibir marcaciones propias."""
    today = plant_day(now)
    if window.day == today:
        return True
    return window.day == today - timedelta(days=1) and window.crosses_midnight and now < window.end + CARRY_AFTER_END


# --------------------------------------------------------------------------
# Catálogo
# --------------------------------------------------------------------------

def _minutes(value, field):
    """``'07:30'`` → 450. Rechaza lo que no sea una hora del día."""
    from services.attendance_service import AttendanceError

    text = str(value or '').strip()
    parts = text.split(':')
    if len(parts) == 2 and all(part.isdigit() for part in parts):
        hours, minutes = int(parts[0]), int(parts[1])
        if 0 <= hours < 24 and 0 <= minutes < 60:
            return hours * 60 + minutes
    raise AttendanceError('SCHEDULE_INVALID', f'Revisa la hora de {field}: usa HH:MM.', 422)


def validate_schedule_payload(body):
    """Nombre, estado y días de un horario, ya validados.

    El jornal de cada día, si no se indica, es la franja menos el refrigerio:
    07:00–16:00 con una hora de refrigerio son 8 horas.
    """
    from services.attendance_service import AttendanceError

    if not isinstance(body, dict):
        raise AttendanceError('SCHEDULE_INVALID', 'Indica el nombre y los días del horario.', 400)
    name = str(body.get('name') or '').strip()
    if not name or len(name) > 80:
        raise AttendanceError('SCHEDULE_INVALID', 'El horario necesita un nombre de hasta 80 caracteres.', 422)
    raw_days = body.get('days')
    if not isinstance(raw_days, list) or not raw_days:
        raise AttendanceError('SCHEDULE_INVALID', 'Elige al menos un día de trabajo.', 422)
    days, seen = [], set()
    for item in raw_days:
        if not isinstance(item, dict):
            raise AttendanceError('SCHEDULE_INVALID', 'Revisa los días del horario.', 422)
        weekday = item.get('weekday')
        if not isinstance(weekday, int) or isinstance(weekday, bool) or not 0 <= weekday <= 6:
            raise AttendanceError('SCHEDULE_INVALID', 'Día de la semana no válido.', 422)
        if weekday in seen:
            raise AttendanceError('SCHEDULE_INVALID', f'{WEEKDAY_NAMES[weekday]} aparece dos veces.', 422)
        seen.add(weekday)
        label = WEEKDAY_NAMES[weekday]
        start = _minutes(item.get('start'), f'ingreso del {label}')
        end = _minutes(item.get('end'), f'salida del {label}')
        if start == end:
            raise AttendanceError('SCHEDULE_INVALID', f'El {label} entra y sale a la misma hora.', 422)
        span = (end - start) % 1440
        break_start = break_end = None
        if item.get('break_start') or item.get('break_end'):
            break_start = _minutes(item.get('break_start'), f'inicio de refrigerio del {label}')
            break_end = _minutes(item.get('break_end'), f'fin de refrigerio del {label}')
            offset = (break_start - start) % 1440
            length = (break_end - break_start) % 1440
            if length == 0 or offset + length > span:
                raise AttendanceError(
                    'SCHEDULE_INVALID', f'El refrigerio del {label} debe quedar dentro de la jornada.', 422,
                )
        rest = (break_end - break_start) % 1440 if break_start is not None else 0
        jornal = item.get('jornal_minutes')
        if jornal in (None, ''):
            jornal = span - rest
        if not isinstance(jornal, int) or isinstance(jornal, bool) or not 0 <= jornal <= span:
            raise AttendanceError('SCHEDULE_INVALID', f'Revisa el jornal del {label}.', 422)
        days.append({
            'weekday': weekday, 'start_minute': start, 'end_minute': end,
            'break_start_minute': break_start, 'break_end_minute': break_end,
            'jornal_minutes': jornal,
        })
    return {'name': name, 'active': body.get('active', True) is not False, 'days': days}


def schedule_json(schedule, assigned=0, potentially_affected=None):
    return {
        'id': schedule.id,
        'name': schedule.name,
        'default_scope': schedule.default_scope,
        'active': bool(schedule.active),
        'summary': schedule_summary(schedule),
        'assigned_people': assigned,
        'potentially_affected': potentially_affected if potentially_affected is not None else assigned,
        'days': [{
            'weekday': day.weekday,
            'start': clock(day.start_minute),
            'end': clock(day.end_minute),
            'break_start': clock(day.break_start_minute) if day.break_start_minute is not None else None,
            'break_end': clock(day.break_end_minute) if day.break_end_minute is not None else None,
            'jornal_minutes': day.jornal_minutes,
            'crosses_midnight': day.end_minute <= day.start_minute,
        } for day in sorted(schedule.days, key=lambda item: item.weekday)],
    }


def window_json(window):
    """Horario de una persona en una jornada, como lo lee la pantalla."""
    def stamp(value):
        return f'{value.isoformat()}+00:00' if value else None

    return {
        'workday': window.day.isoformat(),
        'schedule_id': window.schedule_id,
        'name': window.schedule_name,
        'label': window.label,
        'scheduled': window.scheduled,
        'start': stamp(window.start),
        'end': stamp(window.end),
        'break_start': stamp(window.break_start),
        'break_end': stamp(window.break_end),
        'jornal_minutes': window.jornal_minutes,
    }
