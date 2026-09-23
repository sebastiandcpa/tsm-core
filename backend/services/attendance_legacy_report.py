"""Reporte de asistencia según las reglas de reportetsm, sin alterar eventos.

Las cifras son un reporte calculado. Las marcaciones originales permanecen
intactas y los días sin marca se dejan pendientes de verificación.
"""
from collections import defaultdict
from datetime import date, datetime, time, timedelta

from models.asistencia import (
    ATTENDANCE_GROUPS, AttendanceEvent, AttendancePerson,
    AttendanceReportHoliday, AttendanceShiftAssignment, utc_now,
)
from services.attendance_service import AttendanceError, day_bounds
from services.attendance_reporting import iso
from utils.plant_time import PLANT_UTC_OFFSET, plant_day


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


def shift_for(person, day, assignments):
    for item in assignments.get(person.id, ()):
        if item.starts_on <= day and (item.ends_on is None or day <= item.ends_on):
            return item.shift_code
    # reportetsm usa 07:00–16:00 para todos salvo turnos nocturnos asignados.
    return 'DAY_PLANT'


def shift_window(day, code):
    midnight = datetime.combine(day, time.min) - PLANT_UTC_OFFSET
    if code == 'NIGHT_19_04':
        return midnight + timedelta(hours=19), midnight + timedelta(days=1, hours=4), midnight + timedelta(days=1), midnight + timedelta(days=1, hours=1), 480
    if code == 'NIGHT_18_03':
        return midnight + timedelta(hours=18), midnight + timedelta(days=1, hours=3), midnight + timedelta(hours=23), midnight + timedelta(days=1), 480
    return midnight + timedelta(hours=7), midnight + timedelta(hours=16), midnight + timedelta(hours=12), midnight + timedelta(hours=13), 480


def rounded_extra(minutes):
    """Herramienta anterior: 1–34→0, 35–50→30, 51–59→60."""
    whole, rest = divmod(max(0, minutes), 60)
    return whole * 60 + (60 if rest >= 51 else 30 if rest >= 35 else 0)


def report_day(person, day, events, code, holiday, now):
    start, close, lunch_start, lunch_end, goal = shift_window(day, code)
    scheduled = day.weekday() < 6
    marks, issues, sessions = [], [], []
    opened = None
    first_in = last_out = None
    previous = None
    for event in sorted(events, key=lambda item: (item.occurred_at, item.id)):
        mark = {'id': str(event.id), 'person_id': person.id, 'date': day.isoformat(),
                'occurred_at': iso(event.occurred_at), 'event_type': event.event_type,
                'source': event.source, 'duplicate': False}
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
    if opened and (day < plant_day(now) or now > close):
        issues.append('MISSING_OUT')
    late = max(0, int((first_in - start).total_seconds() // 60)) if first_in and scheduled and not holiday else 0
    if late > 15:
        issues.append('LATE')
    else:
        late = 0

    raw = round(sum((out_at - in_at).total_seconds() for in_at, out_at in sessions) / 60)
    effective, lunch_overlap = 0, 0
    for in_at, out_at in sessions:
        adjusted = max(in_at, start)
        if adjusted > start:
            elapsed = int((adjusted - start).total_seconds() // 60)
            hour, minute = divmod(elapsed, 60)
            adjusted = start + timedelta(minutes=hour * 60 + (0 if minute <= 15 else 30 if minute <= 35 else 60))
        if out_at > adjusted:
            effective += (out_at - adjusted).total_seconds() / 60
            lunch_overlap += max(0, (min(out_at, lunch_end) - max(adjusted, lunch_start)).total_seconds() / 60)
    if last_out and last_out > lunch_end + timedelta(minutes=30):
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
    elif any(issue not in ('LATE', 'DUPLICATE_MARK') for issue in issues):
        status = 'INCOMPLETE'
    elif opened and day == plant_day(now) and now <= close:
        status = 'OPEN'
    elif not sessions:
        status = 'INCOMPLETE'
    else:
        status = 'OPEN' if opened else 'COMPLETE'
    return {
        'date': day.isoformat(), 'person_id': person.id, 'person_code': person.hikvision_person_id,
        'name': person.name, 'group': person.attendance_group,
        'company': person.report_company or '', 'contract': person.report_contract or '',
        'shift': code, 'holiday': holiday, 'scheduled': scheduled,
        'first_in': iso(first_in), 'last_out': iso(last_out), 'event_count': len(events),
        'raw_minutes': raw, 'effective_minutes': effective,
        'jornal_minutes': jornal, 'overtime_minutes': overtime,
        'special_minutes': special_minutes, 'late_minutes': late,
        'issues': sorted(set(issues)), 'status': status,
        'provisional': bool(opened), 'marks': marks,
    }


def build_report(args, now=None):
    now = now or utc_now()
    start, end, group = report_range(args, now)
    query = AttendancePerson.query
    if group:
        query = query.filter_by(attendance_group=group)
    people = query.order_by(AttendancePerson.name, AttendancePerson.id).all()
    search = str(args.get('search', '')).strip().casefold()
    if search:
        people = [p for p in people if search in f'{p.name} {p.document} {p.hikvision_person_id}'.casefold()]
    ids = [p.id for p in people]
    assignments = defaultdict(list)
    if ids:
        for item in AttendanceShiftAssignment.query.filter(AttendanceShiftAssignment.person_id.in_(ids), AttendanceShiftAssignment.starts_on <= end).all():
            assignments[item.person_id].append(item)
    holidays = {row.day: row.name for row in AttendanceReportHoliday.query.filter(
        AttendanceReportHoliday.day >= start, AttendanceReportHoliday.day <= end).all()}
    lower, _ = day_bounds(start)
    _, upper = day_bounds(end + timedelta(days=1))
    events = AttendanceEvent.query.filter(
        AttendanceEvent.person_id.in_(ids), AttendanceEvent.occurred_at >= lower,
        AttendanceEvent.occurred_at < min(upper, now + timedelta(microseconds=1)),
    ).order_by(AttendanceEvent.occurred_at, AttendanceEvent.id).all() if ids else []
    grouped = defaultdict(list)
    people_by_id = {person.id: person for person in people}
    for event in events:
        person = people_by_id[event.person_id]
        local = event.occurred_at + PLANT_UTC_OFFSET
        day = local.date()
        previous = day - timedelta(days=1)
        if local.hour < 12 and shift_for(person, previous, assignments).startswith('NIGHT_'):
            day = previous
        if start <= day <= end:
            grouped[(person.id, day)].append(event)
    days = [start + timedelta(days=n) for n in range((end - start).days + 1)]
    rows = []
    for person in people:
        for day in days:
            day_events = grouped[(person.id, day)]
            if not day_events and (not person.active or day < plant_day(person.created_at)):
                continue
            rows.append(report_day(person, day, day_events, shift_for(person, day, assignments), day in holidays, now))
    if len(rows) > 10000:
        raise AttendanceError('REPORT_TOO_LARGE', 'Reduce el rango o filtra por grupo o persona.')
    return {'from': start.isoformat(), 'to': end.isoformat(), 'generated_at': iso(now),
            'holidays': [{'date': key.isoformat(), 'name': name} for key, name in sorted(holidays.items())],
            'rows': rows}
