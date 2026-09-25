"""Reporte de asistencia según las reglas de reportetsm, sin alterar eventos.

Las cifras son un reporte calculado. Las marcaciones originales permanecen
intactas y los días sin marca se dejan pendientes de verificación.
"""
from collections import defaultdict
from datetime import date, timedelta, timezone

from models.asistencia import (
    ATTENDANCE_GROUPS, AttendanceDevice, AttendanceEvent, AttendancePerson, AttendancePersonStatusChange,
    AttendanceReportHoliday, utc_now,
)
from services.attendance_schedules import (
    BUILTIN_DEFAULTS, ScheduleBook, attribute_marks, day_window, events_window, is_current,
)
from services.attendance_service import AttendanceError, active_on
from utils.plant_time import plant_day


#: Tolerancia de ingreso: hasta 15 minutos tarde no es tardanza ni descuenta.
#: Desde el minuto 16 se descuenta media hora (ver el redondeo de ``report_day``).
LATE_TOLERANCE_MINUTES = 15


def iso(value):
    return value.replace(tzinfo=timezone.utc).isoformat() if value else None


def report_range(args, now=None):
    now = now or utc_now()
    today = plant_day(now)
    try:
        start = date.fromisoformat(args.get('from') or today.isoformat())
        end = date.fromisoformat(args.get('to') or today.isoformat())
    except ValueError:
        raise AttendanceError('RANGE_INVALID', 'Elige fechas con formato AAAA-MM-DD.') from None
    if end < start or end > today or (end - start).days > 30:
        raise AttendanceError('RANGE_INVALID', 'El reporte admite hasta 31 días y ninguna fecha futura.')
    group = args.get('group', '')
    if group and group not in ATTENDANCE_GROUPS:
        raise AttendanceError('GROUP_INVALID', 'El grupo no es válido.')
    return start, end, group


def rounded_extra(minutes):
    """Herramienta anterior: 1–34→0, 35–50→30, 51–59→60."""
    whole, rest = divmod(max(0, minutes), 60)
    return whole * 60 + (60 if rest >= 51 else 30 if rest >= 35 else 0)


def plant_window(day):
    """Horario habitual de planta: el que aplicaba la herramienta anterior."""
    return day_window(BUILTIN_DEFAULTS['PLANT'], day)


def report_day(person, day, events, window, holiday, now, count_open=False):
    """Una jornada con las reglas de reportetsm sobre el horario de la persona.

    ``events`` son las marcaciones ya leídas en su jornada (``Mark``).

    Con ``count_open`` la jornada en curso suma hasta ``now`` —quien entró a
    las 7:00 lleva 6 h a las 14:00—; la cifra queda provisional. Sin él, sólo
    cuentan los tramos cerrados, como en el reporte descargable.
    """
    start, close = window.start, window.end
    lunch_start, lunch_end, goal = window.break_start, window.break_end, window.jornal_minutes
    scheduled = window.scheduled
    current = is_current(window, now)
    marks, issues, sessions = [], [], []
    opened = None
    first_in = last_out = None
    previous = None
    for event in sorted(events, key=lambda item: (item.occurred_at, item.id)):
        mark = {'id': str(event.id), 'person_id': person.id, 'date': day.isoformat(),
                'occurred_at': iso(event.occurred_at), 'event_type': event.event_type,
                'source': event.source,
                'device_id': getattr(getattr(event, 'event', event), 'device_id', None),
                'duplicate': False,
                'inactive_at_ingest': bool(getattr(getattr(event, 'event', event), 'inactive_at_ingest', False))}
        if previous and previous.event_type == event.event_type and 0 <= (event.occurred_at - previous.occurred_at).total_seconds() <= 180:
            mark['duplicate'] = True
            issues.append('DUPLICATE_MARK')
            marks.append(mark)
            continue
        previous = event
        marks.append(mark)
        if event.event_type == 'IN':
            first_in = first_in or event.occurred_at
            if opened:
                issues.append('REPEATED_IN')
            else:
                opened = event.occurred_at
        else:
            last_out = event.occurred_at
            if opened is None:
                issues.append('MISSING_IN')
            elif event.occurred_at <= opened:
                issues.append('OUT_BEFORE_IN')
            else:
                sessions.append((opened, event.occurred_at))
                opened = None
    if opened and (not current or now > close):
        issues.append('MISSING_OUT')
    late = max(0, int((first_in - start).total_seconds() // 60)) if first_in and scheduled and not holiday else 0
    if late > LATE_TOLERANCE_MINUTES:
        issues.append('LATE')
    else:
        late = 0
    if any(mark['inactive_at_ingest'] for mark in marks):
        issues.append('INACTIVE_MARK')

    counted, until = sessions, last_out
    if count_open and opened and current and now > opened:
        counted, until = sessions + [(opened, now)], now
    # Las labores empiezan a la hora del horario: quien entra a las 6:30 con
    # horario desde las 7:00 empieza a contar a las 7:00, también en las horas
    # brutas. Sin jornada programada cuenta desde que llegó.
    raw = round(sum(
        max(0, (out_at - (max(in_at, start) if scheduled else in_at)).total_seconds())
        for in_at, out_at in counted
    ) / 60)
    effective, lunch_overlap = 0, 0
    for index, (in_at, out_at) in enumerate(counted):
        # Sin jornada programada no hay hora de ingreso contra la que ajustar:
        # cuenta desde que llegó.
        adjusted = max(in_at, start) if scheduled else in_at
        # La tolerancia y el redondeo de tardanza son del primer ingreso del
        # día. Quien vuelve de una cita a las 14:20 cuenta desde las 14:20: ni
        # se le quitan ni se le regalan minutos.
        if index == 0 and scheduled and adjusted > start:
            elapsed = int((adjusted - start).total_seconds() // 60)
            hour, minute = divmod(elapsed, 60)
            adjusted = start + timedelta(minutes=hour * 60 + (0 if minute <= 15 else 30 if minute <= 35 else 60))
        if out_at > adjusted:
            effective += (out_at - adjusted).total_seconds() / 60
            if lunch_start is not None:
                lunch_overlap += max(0, (min(out_at, lunch_end) - max(adjusted, lunch_start)).total_seconds() / 60)
    if lunch_end is not None and until and until > lunch_end + timedelta(minutes=30):
        effective -= lunch_overlap
    effective = max(0, round(effective))

    # Python weekday(): domingo = 6. La condición se mantiene explícita para
    # distinguir sábado de oficina de domingo de cualquier turno.
    special = holiday or day.weekday() == 6
    if special:
        jornal = overtime = 0
        special_minutes = rounded_extra(raw)
    elif effective >= goal - 10:
        jornal = goal
        overtime = min(360, rounded_extra(max(0, effective - goal)))
        special_minutes = 0
    else:
        jornal = (effective // 30) * 30
        overtime = special_minutes = 0

    if not events:
        status = 'NO_RECORD' if scheduled and not holiday else 'UNSCHEDULED'
    elif any(issue not in ('LATE', 'DUPLICATE_MARK', 'INACTIVE_MARK') for issue in issues):
        status = 'INCOMPLETE'
    elif opened and current and now <= close:
        status = 'OPEN'
    elif not sessions:
        status = 'INCOMPLETE'
    else:
        status = 'OPEN' if opened else 'COMPLETE'
    return {
        'date': day.isoformat(), 'person_id': person.id, 'person_code': person.hikvision_person_id,
        'name': person.name, 'group': person.attendance_group,
        'company': person.report_company or '', 'contract': person.report_contract or '',
        'shift': window.label if scheduled else f'{window.schedule_name} · sin jornada programada',
        'holiday': holiday, 'scheduled': scheduled,
        'first_in': iso(first_in), 'last_out': iso(last_out), 'event_count': len(events),
        'raw_minutes': raw, 'effective_minutes': effective,
        'jornal_minutes': jornal, 'overtime_minutes': overtime,
        'special_minutes': special_minutes, 'late_minutes': late,
        'goal_minutes': goal if scheduled else 0,
        'issues': sorted(set(issues)), 'status': status,
        'provisional': bool(opened), 'marks': marks,
    }


def build_report(args, now=None, count_open=False):
    now = now or utc_now()
    start, end, group = report_range(args, now)
    query = AttendancePerson.query
    if args.get('include_inactive') != 'true':
        query = query.filter(AttendancePerson.active.is_(True))
    if group:
        query = query.filter_by(attendance_group=group)
    people = query.order_by(AttendancePerson.name, AttendancePerson.id).all()
    search = str(args.get('search', '')).strip().casefold()
    if search:
        people = [p for p in people if search in f'{p.name} {p.document} {p.hikvision_person_id}'.casefold()]
    ids = [p.id for p in people]
    status_changes = defaultdict(list)
    if ids:
        for change in AttendancePersonStatusChange.query.filter(
            AttendancePersonStatusChange.person_id.in_(ids),
        ).all():
            status_changes[change.person_id].append(change)
    book = ScheduleBook(ids, start - timedelta(days=2), end + timedelta(days=1))
    holidays = {row.day: row.name for row in AttendanceReportHoliday.query.filter(
        AttendanceReportHoliday.day >= start, AttendanceReportHoliday.day <= end).all()}
    lower, upper = events_window(start, end)
    events = AttendanceEvent.query.filter(
        AttendanceEvent.person_id.in_(ids), AttendanceEvent.occurred_at >= lower,
        AttendanceEvent.occurred_at < min(upper, now + timedelta(microseconds=1)),
    ).order_by(AttendanceEvent.occurred_at, AttendanceEvent.id).all() if ids else []
    by_person = defaultdict(list)
    for event in events:
        by_person[event.person_id].append(event)
    grouped = defaultdict(list)
    for person in people:
        for mark in attribute_marks(person, by_person[person.id], book, now=now):
            if start <= mark.workday <= end:
                grouped[(person.id, mark.workday)].append(mark)
    days = [start + timedelta(days=n) for n in range((end - start).days + 1)]
    rows = []
    for person in people:
        for day in days:
            day_events = grouped[(person.id, day)]
            if not day_events and (not active_on(person, day, status_changes[person.id]) or day < plant_day(person.created_at)):
                continue
            rows.append(report_day(
                person, day, day_events, book.window(person, day), day in holidays, now, count_open,
            ))
    device_names = {item.id: item.name for item in AttendanceDevice.query.all()}
    for row in rows:
        for mark in row['marks']:
            mark['device_name'] = device_names.get(mark['device_id'])
    if len(rows) > 10000:
        raise AttendanceError('REPORT_TOO_LARGE', 'Reduce el rango o filtra por grupo o persona.')
    return {'from': start.isoformat(), 'to': end.isoformat(), 'generated_at': iso(now),
            'holidays': [{'date': key.isoformat(), 'name': name} for key, name in sorted(holidays.items())],
            'rows': rows}
