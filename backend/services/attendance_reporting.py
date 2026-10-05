"""Lectura por jornadas, sin modificar marcaciones ni declarar ausencias."""
from datetime import date, timedelta, timezone
from collections import defaultdict
from sqlalchemy.orm import selectinload

from models.asistencia import (
    ATTENDANCE_GROUPS, AttendanceDevice, AttendancePerson, AttendancePersonStatusChange, AttendanceReportHoliday, AttendanceIssueResolution,
    AttendanceTimesheetAdjustment, utc_now,
)
from services.attendance_legacy_report import report_day
from services.attendance_schedules import (
    ScheduleBook, attribute_marks, day_window, events_window, is_current,
    BUILTIN_DEFAULTS, REPEAT_WINDOW, scope_for_group,
)
from services.attendance_service import (
    AttendanceError, active_on, events_between, justifications_between,
)
from utils.plant_time import plant_day


def iso(value):
    return value.replace(tzinfo=timezone.utc).isoformat() if value else None


def summarize(person, day, events, now, justification=None, window=None):
    """Jornal, extras e incidencias de una jornada según el horario de la persona.

    ``events`` son las marcaciones ya leídas en su jornada (``Mark``). Sin
    ``window`` rige el horario habitual del grupo.
    """
    if window is None:
        window = day_window(BUILTIN_DEFAULTS[scope_for_group(person.attendance_group)], day)
    scheduled = window.scheduled
    start, close = window.start, window.end
    lunch_start, lunch_end = window.break_start, window.break_end
    opened = None
    segments, issues = [], []
    first_in = last_out = None
    previous = None
    for event in events:
        at = event.occurred_at
        # La misma marcación dos veces seguidas no abre ni cierra otro tramo.
        if previous and previous.event_type == event.event_type and at - previous.occurred_at <= REPEAT_WINDOW:
            continue
        previous = event
        if event.event_type == 'IN':
            first_in = first_in or at
            if opened is not None:
                issues.append('REPEATED_IN')
            else:
                opened = at
        else:
            last_out = at
            if opened is None:
                issues.append('MISSING_IN')
            else:
                segments.append((opened, at))
                opened = None
    provisional = opened is not None or bool(issues)
    current = is_current(window, now)
    if opened is not None:
        if current:
            segments.append((opened, max(opened, now)))
        if not current or now > close:
            issues.append('MISSING_OUT')
    late = max(0, int((first_in - start).total_seconds() // 60)) if first_in and scheduled else 0
    if late <= 5:
        late = 0
    if late:
        issues.append('LATE')

    def minutes(a, b):
        if b <= a:
            return 0
        lunch = 0
        if lunch_start is not None:
            lunch = max(0, (min(b, lunch_end) - max(a, lunch_start)).total_seconds())
        return max(0, ((b - a).total_seconds() - lunch) / 60)

    worked = int(sum(minutes(a, b) for a, b in segments) + .5)
    regular = int(sum(minutes(a, min(b, close)) for a, b in segments) + .5)
    jornal = min(regular, window.jornal_minutes) if scheduled else 0
    if not events:
        status = 'NO_RECORD' if scheduled else 'UNSCHEDULED'
    elif any(issue != 'LATE' for issue in issues):
        status = 'INCOMPLETE'
    else:
        status = 'OPEN' if opened else 'COMPLETE'
    overtime = worked - jornal
    row = {
        'date': day.isoformat(), 'person_id': person.id, 'name': person.name,
        'group': person.attendance_group, 'first_in': iso(first_in),
        'last_out': iso(last_out), 'event_count': len(events), 'status': status,
        'jornal_minutes': jornal, 'overtime_minutes': overtime,
        'late_minutes': late, 'issues': sorted(set(issues)), 'provisional': provisional,
        'justification': None, 'manual_hours': False,
        'schedule': window.label if scheduled else f'{window.schedule_name} · sin jornada programada',
    }
    if justification is None:
        return row

    # La jornada está explicada: deja de pedir revisión. Las marcaciones y las
    # horas leídas del terminal no se tocan —siguen en la fila—; lo que cambia
    # es que ya no se cuenta como pendiente y, si la persona trabajó fuera,
    # que las horas cargadas a mano se suman a lo que sí marchó.
    row['justification'] = {
        'reason': justification.reason,
        'note': justification.note or '',
        'jornal_minutes': justification.jornal_minutes,
        'overtime_minutes': justification.overtime_minutes,
    }
    row['status'] = 'JUSTIFIED'
    row['issues'] = []
    if justification.jornal_minutes or justification.overtime_minutes:
        row['manual_hours'] = True
        row['jornal_minutes'] = jornal + justification.jornal_minutes
        row['overtime_minutes'] = overtime + justification.overtime_minutes
    return row


def history_report(args, now=None):
    now = now or utc_now()
    today = plant_day(now)
    try:
        start = date.fromisoformat(args.get('from') or today.isoformat())
        end = date.fromisoformat(args.get('to') or today.isoformat())
        page = int(args.get('page', 1))
        size = int(args.get('page_size', 50))
    except (ValueError, TypeError):
        raise AttendanceError('RANGE_INVALID', 'Revisa las fechas y la página solicitada.') from None
    if end < start or (end - start).days > 30 or end > today or page < 1 or not 1 <= size <= 100:
        raise AttendanceError('RANGE_INVALID', 'Elige hasta 31 días, sin fechas futuras, y una página válida.')
    group = args.get('group', '')
    if group and group not in ATTENDANCE_GROUPS:
        raise AttendanceError('GROUP_INVALID', 'El grupo no es válido.')
    query = AttendancePerson.query
    if args.get('person_id') is not None:
        try:
            query = query.filter(AttendancePerson.id == int(args['person_id']))
        except (TypeError, ValueError):
            raise AttendanceError('PERSON_INVALID', 'La persona no es válida.', 422) from None
    # La bandeja incluye sólo las marcaciones hechas durante una baja manual;
    # no vuelve a mostrar el resto de jornadas de personas inactivas.
    if args.get('include_inactive') != 'true' and args.get('incidents') != 'true':
        query = query.filter(AttendancePerson.active.is_(True))
    payroll_type = args.get('payroll_type', '')
    if payroll_type in ('PLANILLA', 'RHP'):
        query = query.filter(AttendancePerson.payroll_type == payroll_type)
    company = str(args.get('company', '')).strip()
    if company:
        if company in ('TSMG SAC', 'TSM GROUP'):
            query = query.filter(AttendancePerson.report_company.in_(('TSMG SAC', 'TSM GROUP')))
        else:
            query = query.filter(AttendancePerson.report_company == company)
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
    lower, upper = events_window(start, end)
    by_person = defaultdict(list)
    for event in events_between(lower, min(upper, now + timedelta(microseconds=1)), ids):
        by_person[event.person_id].append(event)
    grouped = defaultdict(list)
    for person in people:
        for mark in attribute_marks(person, by_person[person.id], book, now=now):
            grouped[(person.id, mark.workday)].append(mark)
    justified = justifications_between(start, end, ids)
    holidays = {item.day for item in AttendanceReportHoliday.query.filter(
        AttendanceReportHoliday.day >= start, AttendanceReportHoliday.day <= end,
    ).all()}
    adjustments = {
        (item.person_id, item.day): item
        for item in AttendanceTimesheetAdjustment.query.filter(
            AttendanceTimesheetAdjustment.person_id.in_(ids),
            AttendanceTimesheetAdjustment.day >= start,
            AttendanceTimesheetAdjustment.day <= end,
        ).all()
    } if ids else {}
    resolutions = {
        (item.person_id, item.day, item.issue): item
        for item in AttendanceIssueResolution.query.options(selectinload(AttendanceIssueResolution.reviewer)).filter(
            AttendanceIssueResolution.person_id.in_(ids),
            AttendanceIssueResolution.day >= start,
            AttendanceIssueResolution.day <= end,
        ).all()
    } if ids else {}
    device_names = {device.id: device.name for device in AttendanceDevice.query.all()}
    rows = []
    facet_statuses = defaultdict(int)
    facet_issues = defaultdict(int)
    facet_total = 0
    day = end
    while day >= start:
        for person in people:
            events = grouped[(person.id, day)]
            excuse = justified.get((person.id, day))
            active_day = active_on(person, day, status_changes[person.id])
            inactive_alert = any(bool(mark.event.inactive_at_ingest) for mark in events)
            if not person.active and args.get('include_inactive') != 'true' and not inactive_alert:
                continue
            # Imported historical marks remain visible. Do not invent missing days
            # before registration or for inactive staff.
            if not events and excuse is None and (
                not active_day or day < plant_day(person.created_at)
            ):
                continue
            window = book.window(person, day)
            row = report_day(person, day, events, window, day in holidays, now, count_open=True)
            row['schedule_start'] = iso(window.start)
            row['schedule_end'] = iso(window.end)
            row['mark_status'] = row['status']
            for mark in row['marks']:
                mark['device_name'] = device_names.get(mark.get('device_id'))
            row['schedule'] = row['shift']
            row['expected_minutes'] = row['goal_minutes'] if row['scheduled'] else 0
            if row['status'] == 'NO_RECORD':
                row['issues'].append('NO_RECORD')
            if inactive_alert and 'INACTIVE_MARK' not in row['issues']:
                row['issues'].append('INACTIVE_MARK')
            row['raw_issues'] = list(row['issues'])
            row['incident_resolutions'] = {issue: {
                'status': resolutions[(person.id, day, issue)].status,
                'note': resolutions[(person.id, day, issue)].note,
                'reviewed_by': resolutions[(person.id, day, issue)].reviewer.nombre if resolutions[(person.id, day, issue)].reviewer else None,
                'updated_at': iso(resolutions[(person.id, day, issue)].updated_at),
            } for issue in row['raw_issues'] if (person.id, day, issue) in resolutions}
            row['issues'] = [issue for issue in row['issues'] if
                             not (person.id, day, issue) in resolutions or
                             resolutions[(person.id, day, issue)].status not in ('RESOLVED', 'DISMISSED')]
            row['justification'] = None
            row['manual_hours'] = False
            if excuse is not None:
                row['justification'] = {
                    'reason': excuse.reason, 'note': excuse.note or '',
                    'jornal_minutes': excuse.jornal_minutes,
                    'overtime_minutes': excuse.overtime_minutes,
                }
                row['status'] = 'JUSTIFIED'
                # Una justificación explica la jornada, pero no autoriza la
                # marcación recibida durante una baja manual.
                row['issues'] = [issue for issue in row['issues'] if issue == 'INACTIVE_MARK']
                if excuse.jornal_minutes or excuse.overtime_minutes:
                    row['manual_hours'] = True
                    row['jornal_minutes'] += excuse.jornal_minutes
                    row['overtime_minutes'] += excuse.overtime_minutes
            adjustment = adjustments.get((person.id, day))
            row['approved_jornal_minutes'] = adjustment.jornal_minutes if adjustment else row['jornal_minutes']
            row['approved_overtime_minutes'] = adjustment.overtime_minutes if adjustment else row['overtime_minutes']
            row['adjustment'] = {
                'note': adjustment.note, 'updated_at': iso(adjustment.updated_at),
            } if adjustment else None
            row['active'] = bool(person.active)
            if not row['scheduled']:
                row['compliance'] = 'NOT_SCHEDULED'
            elif row['status'] in ('NO_RECORD', 'OPEN', 'INCOMPLETE'):
                row['compliance'] = 'PENDING'
            elif row['jornal_minutes'] < row['expected_minutes']:
                row['compliance'] = 'BELOW_EXPECTED'
            elif row['late_minutes']:
                row['compliance'] = 'LATE'
            else:
                row['compliance'] = 'MET'
            if args.get('incidents') == 'true' and not row['issues']:
                continue
            facet_total += 1
            facet_statuses[row['status']] += 1
            for issue in row['issues']:
                facet_issues[issue] += 1
            if args.get('status') and row['status'] != args['status']:
                continue
            if args.get('issue') and args['issue'] not in row['issues']:
                continue
            rows.append(row)
        day -= timedelta(days=1)
    statuses = defaultdict(int)
    issues = defaultdict(int)
    daily = {}
    for row in rows:
        statuses[row['status']] += 1
        for issue in row['issues']:
            issues[issue] += 1
        bucket = daily.setdefault(row['date'], {'date': row['date'], 'total': 0, 'complete': 0,
                                                'incomplete': 0, 'no_record': 0, 'open': 0,
                                                'unscheduled': 0, 'justified': 0,
                                                'with_marks': 0, 'to_review': 0})
        bucket['total'] += 1
        bucket['with_marks'] += int(row['event_count'] > 0)
        bucket['to_review'] += int(bool(row['issues']))
        bucket[{'COMPLETE': 'complete', 'INCOMPLETE': 'incomplete',
                'NO_RECORD': 'no_record', 'OPEN': 'open',
                'UNSCHEDULED': 'unscheduled', 'JUSTIFIED': 'justified'}[row['status']]] += 1
    by_person_summary = {}
    for row in rows:
        item = by_person_summary.setdefault(row['person_id'], {
            'person_id': row['person_id'], 'name': row['name'], 'group': row['group'],
            'days': 0, 'expected_minutes': 0, 'calculated_jornal_minutes': 0,
            'approved_jornal_minutes': 0, 'approved_overtime_minutes': 0,
            'to_review': 0,
        })
        item['days'] += 1
        item['expected_minutes'] += row['expected_minutes']
        item['calculated_jornal_minutes'] += row['jornal_minutes']
        item['approved_jornal_minutes'] += row['approved_jornal_minutes']
        item['approved_overtime_minutes'] += row['approved_overtime_minutes']
        item['to_review'] += int(bool(row['issues']))
    return {'rows': rows[(page - 1) * size:page * size], 'total': len(rows),
            'page': page, 'page_size': size, 'from': start.isoformat(), 'to': end.isoformat(),
            'facets': {'total': facet_total, 'statuses': dict(facet_statuses), 'issues': dict(facet_issues)},
            'server_time': iso(now), 'summary': {'statuses': dict(statuses), 'issues': dict(issues),
                                                'people': len({row['person_id'] for row in rows}),
                                                'expected_minutes': sum(row['expected_minutes'] for row in rows),
                                                'calculated_minutes': sum(row['jornal_minutes'] for row in rows),
                                                'timesheet_minutes': sum(row['approved_jornal_minutes'] for row in rows)},
            'daily': [daily[key] for key in sorted(daily)],
            'people_summary': sorted(by_person_summary.values(), key=lambda item: item['name'].casefold())}
