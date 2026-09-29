"""Tareo: una fila por persona y una columna por día, como la hoja de pago.

Es la misma lectura que la pestaña Reportes —las reglas de reportetsm sobre las
marcaciones, con el horario de cada persona— dispuesta como la llena RR. HH.:
jornal y horas extras por día, y al final horas normales, extras y dominical.
Los ajustes y cierres se guardan aparte de las marcaciones originales; un
periodo aprobado conserva una copia de las horas revisadas.

Una celda se marca para revisar cuando las marcaciones no alcanzan para
creerle a la cifra —falta una salida, un ingreso, dos ingresos seguidos— o
cuando un día programado no tiene ninguna marca ni justificación. Eso no es una
falta: es algo que RR. HH. tiene que mirar.

Cuando la lectura de la puerta no alcanza, RR. HH. fija a mano las horas de
ese día (``AttendanceTimesheetAdjustment``). El ajuste reemplaza la cifra en el
tareo, pero no toca ninguna marcación y guarda lo que decía el cálculo.

Orden de las filas: primero planilla y después el resto, cada bloque por
nombre, como la hoja que se entrega a pagos.
"""

from datetime import date, timedelta
import json
from collections import defaultdict
from sqlalchemy.orm import selectinload

from db_config import db
from models.asistencia import (
    ATTENDANCE_WORKED_ELSEWHERE, AttendancePerson, AttendanceTimesheetAdjustment,
    AttendanceTimesheetAdjustmentChange, utc_now,
    AttendanceTimesheetPeriod,
    AttendanceIssueResolution,
)
from services.attendance_legacy_report import build_report
from services.attendance_service import AttendanceError, justifications_between
from utils.plant_time import plant_day

#: Toda anomalía mostrada en Incidencias queda pendiente hasta que RR. HH.
#: registre una resolución o una justificación aplicable.
REVIEW_ISSUES = ('MISSING_IN', 'MISSING_OUT', 'REPEATED_IN', 'OUT_BEFORE_IN',
                 'DUPLICATE_MARK', 'LATE', 'INACTIVE_MARK', 'NO_RECORD')


def period_record(args):
    current = plant_day().isoformat()
    start = _parse_day(args.get('from') or current)
    end = _parse_day(args.get('to') or current)
    group = str(args.get('group') or '')
    if end < start or group not in ('', 'OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING'):
        raise AttendanceError('PERIOD_INVALID', 'Revisa las fechas y el grupo del periodo.', 422)
    return AttendanceTimesheetPeriod.query.filter_by(
        starts_on=start, ends_on=end, attendance_group=group,
    ).first(), start, end, group


def period_json(record):
    return {'status': record.status if record else 'DRAFT',
            'updated_at': record.updated_at.isoformat() + '+00:00' if record and record.updated_at else None,
            'snapshot_available': bool(record and record.snapshot_json)}


def ensure_period_unlocked(person, day):
    day = _parse_day(day) if not isinstance(day, date) else day
    frozen = AttendanceTimesheetPeriod.query.filter(
        AttendanceTimesheetPeriod.starts_on <= day,
        AttendanceTimesheetPeriod.ends_on >= day,
        AttendanceTimesheetPeriod.attendance_group.in_(('', person.attendance_group)),
        AttendanceTimesheetPeriod.status.in_(('APPROVED', 'CLOSED')),
    ).first()
    if frozen:
        raise AttendanceError('PERIOD_LOCKED', 'El periodo está aprobado o cerrado. Sus horas ya no pueden cambiar.', 409)


def ensure_range_unlocked(person, start, end=None):
    frozen = AttendanceTimesheetPeriod.query.filter(
        AttendanceTimesheetPeriod.starts_on <= (end or date.max),
        AttendanceTimesheetPeriod.ends_on >= start,
        AttendanceTimesheetPeriod.attendance_group.in_(('', person.attendance_group)),
        AttendanceTimesheetPeriod.status.in_(('APPROVED', 'CLOSED')),
    ).first()
    if frozen:
        raise AttendanceError('PERIOD_LOCKED', 'El horario afecta un tareo aprobado o cerrado.', 409)


def transition_period(args, action, user_id):
    record, start, end, group = period_record(args)
    if end > plant_day() or (end - start).days > 30:
        raise AttendanceError('PERIOD_INVALID', 'El periodo debe haber terminado y tener hasta 31 días.', 422)
    state = record.status if record else 'DRAFT'
    next_state = {'REVIEW': ('DRAFT', 'REVIEW'),
                  'APPROVE': ('REVIEW', 'APPROVED'),
                  'CLOSE': ('APPROVED', 'CLOSED')}.get(action)
    if next_state is None or state != next_state[0]:
        raise AttendanceError('PERIOD_TRANSITION_INVALID', 'La transición del periodo no corresponde a su estado actual.', 409)
    if action == 'APPROVE' and record and record.updated_by == user_id:
        raise AttendanceError('SELF_APPROVAL_FORBIDDEN', 'Otra persona debe aprobar el tareo enviado a revisión.', 403)
    if record is None:
        record = AttendanceTimesheetPeriod(starts_on=start, ends_on=end, attendance_group=group)
        db.session.add(record)
    if action == 'APPROVE':
        snapshot = build_timesheet({'from': start.isoformat(), 'to': end.isoformat(), 'group': group})
        if snapshot['summary']['to_review']:
            raise AttendanceError('PERIOD_HAS_ISSUES', 'Resuelve las jornadas pendientes antes de aprobar.', 409)
        record.snapshot_json = json.dumps(snapshot, ensure_ascii=False)
        record.report_snapshot_json = json.dumps(build_report({
            'from': start.isoformat(), 'to': end.isoformat(), 'group': group,
        }, count_open=True), ensure_ascii=False)
    record.status = next_state[1]
    record.updated_by = user_id
    record.updated_at = utc_now()
    db.session.flush()
    return record


def adjustment_json(record):
    return {
        'person_id': record.person_id,
        'day': record.day.isoformat(),
        'jornal_minutes': record.jornal_minutes,
        'overtime_minutes': record.overtime_minutes,
        'calculated_jornal_minutes': record.calculated_jornal_minutes,
        'calculated_overtime_minutes': record.calculated_overtime_minutes,
        'note': record.note or '',
        'updated_by': record.author.nombre if record.author else None,
        'updated_at': f'{record.updated_at.isoformat()}+00:00' if record.updated_at else None,
    }


def _parse_day(value):
    try:
        return date.fromisoformat(str(value))
    except ValueError:
        raise AttendanceError('DAY_INVALID', 'Indica una fecha válida.', 422) from None


def _calculated(person, day):
    """Lo que dice hoy el cálculo para esa persona y ese día, sin ajustes."""
    report = build_report({
        'from': day.isoformat(), 'to': day.isoformat(),
        'group': person.attendance_group, 'search': person.hikvision_person_id,
        'include_inactive': 'true',
    })
    row = next((item for item in report['rows'] if item['person_id'] == person.id), None)
    if row is None:
        return 0, 0
    special = row['holiday'] or day.weekday() == 6
    return row['jornal_minutes'], row['special_minutes'] if special else row['overtime_minutes']


def save_adjustment(person, day, body, user_id=None):
    """Fija las horas del tareo de una persona en un día. Reemplaza el ajuste previo."""
    day = _parse_day(day)
    ensure_period_unlocked(person, day)
    if not isinstance(body, dict):
        raise AttendanceError('ADJUSTMENT_INVALID', 'Indica las horas del día.', 400)

    def minutes(key):
        value = body.get(key, 0)
        if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 1440:
            raise AttendanceError('ADJUSTMENT_INVALID', 'Las horas deben estar entre 0 y 24.', 422)
        return value

    jornal, overtime = minutes('jornal_minutes'), minutes('overtime_minutes')
    if jornal + overtime > 1440:
        raise AttendanceError('ADJUSTMENT_INVALID', 'Un día no tiene más de 24 horas.', 422)
    note = str(body.get('note') or '').strip()
    if len(note) > 500:
        raise AttendanceError('ADJUSTMENT_INVALID', 'La nota admite hasta 500 caracteres.', 422)
    if not note:
        raise AttendanceError('ADJUSTMENT_REASON_REQUIRED', 'Explica por qué se ajustan las horas.', 422)
    calculated_jornal, calculated_overtime = _calculated(person, day)
    record = AttendanceTimesheetAdjustment.query.filter_by(person_id=person.id, day=day).first()
    if record is None:
        record = AttendanceTimesheetAdjustment(person_id=person.id, day=day)
        db.session.add(record)
    record.jornal_minutes = jornal
    record.overtime_minutes = overtime
    record.calculated_jornal_minutes = calculated_jornal
    record.calculated_overtime_minutes = calculated_overtime
    record.note = note
    record.updated_by = user_id
    db.session.add(AttendanceTimesheetAdjustmentChange(
        person_id=person.id, day=day, jornal_minutes=jornal,
        overtime_minutes=overtime, note=note, action='SAVE',
        changed_by=user_id, created_at=utc_now(),
    ))
    db.session.flush()
    return record


def remove_adjustment(person_id, day, user_id=None):
    person = db.session.get(AttendancePerson, person_id)
    if person is not None:
        ensure_period_unlocked(person, day)
    record = AttendanceTimesheetAdjustment.query.filter_by(person_id=person_id, day=_parse_day(day)).first()
    if record is None:
        raise AttendanceError('ADJUSTMENT_NOT_FOUND', 'Ese día no tiene horas ajustadas.', 404)
    db.session.add(AttendanceTimesheetAdjustmentChange(
        person_id=person_id, day=record.day, jornal_minutes=record.jornal_minutes,
        overtime_minutes=record.overtime_minutes, note=record.note,
        action='RESET', changed_by=user_id, created_at=utc_now(),
    ))
    db.session.delete(record)


def _cell(row, justification):
    cell = {
        'jornal_minutes': row['jornal_minutes'],
        'overtime_minutes': row['overtime_minutes'],
        'special_minutes': row['special_minutes'],
        'late_minutes': row['late_minutes'],
        'goal_minutes': row.get('goal_minutes', 0),
        'first_in': row['first_in'],
        'last_out': row['last_out'],
        'issues': list(row['issues']) + (['NO_RECORD'] if row['status'] == 'NO_RECORD' else []),
        'scheduled': row['scheduled'],
        'holiday': row['holiday'],
        'provisional': row['provisional'],
        'justification': None,
        'manual': False,
    }
    if justification is not None:
        cell['justification'] = {
            'reason': justification.reason, 'note': justification.note or '',
            'registered_by': justification.author.nombre if justification.author else None,
            'jornal_minutes': justification.jornal_minutes,
            'overtime_minutes': justification.overtime_minutes,
        }
        if justification.reason in ATTENDANCE_WORKED_ELSEWHERE:
            # Trabajó fuera de la puerta: las horas se cargaron a mano.
            cell['jornal_minutes'] += justification.jornal_minutes
            cell['overtime_minutes'] += justification.overtime_minutes
            cell['manual'] = bool(justification.jornal_minutes or justification.overtime_minutes)
        cell['state'] = 'JUSTIFIED'
        cell['issues'] = [issue for issue in cell['issues'] if issue == 'INACTIVE_MARK']
    elif row['status'] == 'NO_RECORD':
        cell['state'] = 'NO_RECORD'
    elif cell['issues'] == ['LATE']:
        cell['state'] = 'LATE'
    elif any(issue in REVIEW_ISSUES for issue in cell['issues']):
        cell['state'] = 'REVIEW'
    elif row['status'] == 'OPEN':
        cell['state'] = 'OPEN'
    elif row['status'] == 'UNSCHEDULED':
        cell['state'] = 'OFF'
    else:
        cell['state'] = 'OK'
    return cell


def build_timesheet(args, now=None):
    """Tareo del rango: días, personas con sus celdas y totales."""
    period, _, _, _ = period_record(args)
    if period and period.status in ('APPROVED', 'CLOSED') and period.snapshot_json:
        frozen = json.loads(period.snapshot_json)
        frozen['period'] = period_json(period)
        return frozen
    # La jornada de hoy suma hasta ahora: el tareo se mira mientras ocurre.
    report = build_report(args, now, count_open=True)
    rows = report['rows']
    start, end = date.fromisoformat(report['from']), date.fromisoformat(report['to'])
    person_ids = sorted({row['person_id'] for row in rows})
    justified = {
        (person_id, day.isoformat()): record
        for (person_id, day), record in justifications_between(start, end, person_ids).items()
    }
    holidays = {item['date'] for item in report['holidays']}
    adjustments = {
        (record.person_id, record.day.isoformat()): record
        for record in AttendanceTimesheetAdjustment.query.filter(
            AttendanceTimesheetAdjustment.person_id.in_(person_ids),
            AttendanceTimesheetAdjustment.day >= start,
            AttendanceTimesheetAdjustment.day <= end,
        ).all()
    } if person_ids else {}
    change_history = defaultdict(list)
    if person_ids:
        for change in AttendanceTimesheetAdjustmentChange.query.options(
            selectinload(AttendanceTimesheetAdjustmentChange.author),
        ).filter(
            AttendanceTimesheetAdjustmentChange.person_id.in_(person_ids),
            AttendanceTimesheetAdjustmentChange.day >= start,
            AttendanceTimesheetAdjustmentChange.day <= end,
        ).order_by(AttendanceTimesheetAdjustmentChange.created_at).all():
            change_history[(change.person_id, change.day.isoformat())].append({
                'action': change.action, 'jornal_minutes': change.jornal_minutes,
                'overtime_minutes': change.overtime_minutes, 'note': change.note,
                'changed_by': change.author.nombre if change.author else None,
                'created_at': change.created_at.isoformat() + '+00:00',
            })
    profiles = {
        person.id: person for person in AttendancePerson.query.filter(AttendancePerson.id.in_(person_ids)).all()
    } if person_ids else {}
    resolved_issues = {
        (record.person_id, record.day.isoformat(), record.issue)
        for record in AttendanceIssueResolution.query.filter(
            AttendanceIssueResolution.person_id.in_(person_ids),
            AttendanceIssueResolution.day >= start,
            AttendanceIssueResolution.day <= end,
            AttendanceIssueResolution.status.in_(('RESOLVED', 'DISMISSED')),
        ).all()
    } if person_ids else set()

    days = []
    cursor = start
    while cursor <= end:
        days.append({
            'date': cursor.isoformat(),
            'weekday': cursor.weekday(),
            'sunday': cursor.weekday() == 6,
            'holiday': cursor.isoformat() in holidays,
        })
        cursor += timedelta(days=1)

    people = {}
    for row in rows:
        entry = people.setdefault(row['person_id'], {
            'person_id': row['person_id'],
            'code': row['person_code'],
            'name': row['name'],
            'group': row['group'],
            'company': row['company'],
            'contract': row['contract'],
            'active': bool(profiles[row['person_id']].active) if row['person_id'] in profiles else True,
            'payroll_type': profiles[row['person_id']].payroll_type if row['person_id'] in profiles else None,
            'worker_category': profiles[row['person_id']].worker_category if row['person_id'] in profiles else None,
            'days': {},
            'totals': {'jornal_minutes': 0, 'overtime_minutes': 0, 'special_minutes': 0},
            'review': 0,
        })
        cell = _cell(row, justified.get((row['person_id'], row['date'])))
        cell['adjustment_history'] = change_history[(row['person_id'], row['date'])]
        original = cell['issues']
        remaining = [issue for issue in original if (row['person_id'], row['date'], issue) not in resolved_issues]
        cell['issues'] = remaining
        if original and not remaining and cell['state'] in ('REVIEW', 'NO_RECORD', 'LATE'):
            cell['state'] = 'RESOLVED'
        adjustment = adjustments.get((row['person_id'], row['date']))
        if adjustment is not None:
            # RR. HH. fijó las horas: reemplazan la cifra, no las marcaciones.
            special = row['holiday'] or date.fromisoformat(row['date']).weekday() == 6
            cell['adjustment'] = adjustment_json(adjustment)
            cell['jornal_minutes'] = adjustment.jornal_minutes
            cell['overtime_minutes'] = 0 if special else adjustment.overtime_minutes
            cell['special_minutes'] = adjustment.overtime_minutes if special else 0
            cell['state'] = 'ADJUSTED'
        else:
            cell['adjustment'] = None
        entry['days'][row['date']] = cell
        entry['totals']['jornal_minutes'] += cell['jornal_minutes']
        entry['totals']['overtime_minutes'] += cell['overtime_minutes']
        entry['totals']['special_minutes'] += cell['special_minutes']
        if cell['issues']:
            entry['review'] += 1

    ordered = sorted(people.values(), key=lambda item: (
        {'PLANILLA': 0, 'RHP': 1, None: 2}[item['payroll_type']],
        item['name'].casefold(), item['person_id'],
    ))
    return {
        'from': report['from'],
        'to': report['to'],
        'generated_at': report['generated_at'],
        'days': days,
        'people': ordered,
        'summary': {
            'people': len(ordered),
            'to_review': sum(1 for item in ordered if item['review']),
            'cells_to_review': sum(item['review'] for item in ordered),
            'jornal_minutes': sum(item['totals']['jornal_minutes'] for item in ordered),
            'overtime_minutes': sum(item['totals']['overtime_minutes'] for item in ordered),
            'special_minutes': sum(item['totals']['special_minutes'] for item in ordered),
        },
        'period': period_json(period),
    }
