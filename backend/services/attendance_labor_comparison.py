"""Horas del marcador frente a horas imputadas a OT, sólo del obrero de producción.

Control de asistencia y tareo de producción siguen siendo registros separados:
el marcador dice cuántas horas se le pagan a la persona por estar en planta; el
tareo, a qué OT y proceso se cargaron. Aquí sólo se ponen lado a lado. Nada de
lo que se lee se corrige ni se completa: una diferencia es algo que mirar, no
un dato que se ajusta solo en ninguno de los dos lados.

Entra únicamente el obrero de producción —grupo PRODUCTION, categoría
OBRERO—, que es quien reparte su jornada entre OT. Oficina, grating y
empleados no tienen horas por OT con qué compararse.

La unión entre las dos fichas es ``AttendancePerson.production_person_id``:
la elige una persona. El servicio sugiere la pareja por DNI o por nombre, pero
nunca la guarda por su cuenta: un homónimo mal emparejado cruzaría las horas
de dos trabajadores.
"""

import unicodedata
from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy import or_

from db_config import db
from models.asistencia import AttendancePerson
from models.produccion import PersonalProduccion, RegistroTareoProduccion
from services.attendance_service import AttendanceError
from services.attendance_timesheet import build_timesheet

#: Quién entra en la comparación.
ELIGIBLE_GROUP = 'PRODUCTION'
ELIGIBLE_CATEGORY = 'OBRERO'

#: Líneas de producción con las que puede emparejarse. Quien aún no tiene
#: línea cargada se ofrece igual: dejarlo fuera lo haría imposible de elegir.
#: Grating queda fuera porque su personal marca en su propio grupo.
PRODUCTION_LINES = ('TELECOM',)

#: El tareo se escribe en medias horas: una diferencia menor no dice nada.
TOLERANCE_MINUTES = 30


def _normalized(text):
    plain = unicodedata.normalize('NFKD', text or '').encode('ascii', 'ignore').decode()
    return plain.upper().replace(',', ' ').split()


def _eligible(person):
    return (person.attendance_group == ELIGIBLE_GROUP
            and person.worker_category == ELIGIBLE_CATEGORY)


def production_options():
    """Personal de producción al que se puede vincular un obrero del marcador."""
    return (
        PersonalProduccion.query
        .filter(PersonalProduccion.activo.is_(True))
        .filter(or_(PersonalProduccion.linea.in_(PRODUCTION_LINES),
                    PersonalProduccion.linea.is_(None)))
        .order_by(PersonalProduccion.nombre, PersonalProduccion.id)
        .all()
    )


def _production_json(person):
    if person is None:
        return None
    return {'id': person.id, 'nombre': person.nombre,
            'codigo_trabajador': person.codigo_trabajador}


def suggest(person, options, taken):
    """Pareja probable, o ``None`` si no hay una sola que convenza.

    Primero el DNI, que no admite dudas. Si falta, el nombre: al menos dos
    palabras en común y un único candidato. Con dos candidatos no se sugiere
    nada; que lo decida quien conoce a la gente.
    """
    free = [option for option in options if option.id not in taken]
    document = (person.document or '').strip()
    if document:
        match = [option for option in free if (option.documento_identidad or '').strip() == document]
        if len(match) == 1:
            return {**_production_json(match[0]), 'basis': 'DNI'}
    words = set(_normalized(person.name))
    match = [option for option in free if len(words & set(_normalized(option.nombre))) >= 2]
    if len(match) == 1:
        return {**_production_json(match[0]), 'basis': 'NOMBRE'}
    return None


def link(person, production_person_id):
    """Vincula (o desvincula con ``None``) un obrero del marcador con su ficha de producción."""
    if not _eligible(person):
        raise AttendanceError(
            'LINK_NOT_ELIGIBLE',
            'Sólo el obrero de producción se compara con el tareo por OT.', 422,
        )
    if production_person_id is None:
        person.production_person_id = None
        return None
    if isinstance(production_person_id, bool) or not isinstance(production_person_id, int):
        raise AttendanceError('LINK_INVALID', 'Elige a una persona de producción.', 422)
    target = db.session.get(PersonalProduccion, production_person_id)
    if target is None or not target.activo or (target.linea not in PRODUCTION_LINES and target.linea is not None):
        raise AttendanceError(
            'LINK_INVALID', 'Elige a una persona activa de producción Telecom.', 422,
        )
    holder = AttendancePerson.query.filter(
        AttendancePerson.production_person_id == target.id,
        AttendancePerson.id != person.id,
    ).first()
    if holder is not None:
        raise AttendanceError(
            'LINK_TAKEN', f'{target.nombre} ya está vinculado a {holder.name}.', 409,
        )
    person.production_person_id = target.id
    return target


def _flag(attendance, labor):
    if not attendance and not labor:
        return None
    if not attendance:
        return 'NO_MARKS'
    if not labor:
        return 'NO_LABOR'
    difference = attendance - labor
    if difference > TOLERANCE_MINUTES:
        return 'UNALLOCATED'
    if difference < -TOLERANCE_MINUTES:
        return 'OVER_ALLOCATED'
    return None


def compare(args):
    """Una fila por obrero de producción, con marcador y OT por día."""
    timesheet = build_timesheet({
        'from': args.get('from'), 'to': args.get('to'), 'group': ELIGIBLE_GROUP,
    })
    start, end = date.fromisoformat(timesheet['from']), date.fromisoformat(timesheet['to'])

    profiles = {
        person.id: person for person in AttendancePerson.query.filter(
            AttendancePerson.attendance_group == ELIGIBLE_GROUP,
            AttendancePerson.active.is_(True),
        ).all()
    }
    entries = [entry for entry in timesheet['people']
               if entry['person_id'] in profiles and _eligible(profiles[entry['person_id']])]
    # Personas del grupo sin categoría: no entran hasta que alguien diga si
    # son obreros. Se cuentan para que no desaparezcan en silencio.
    uncategorized = sum(1 for person in profiles.values() if not person.worker_category)

    options = production_options()
    by_id = {option.id: option for option in options}
    linked_ids = {person.production_person_id for person in profiles.values()
                  if person.production_person_id is not None}
    # La ficha vinculada puede haber dejado de estar activa o cambiado de
    # línea: se sigue mostrando, porque sus horas pasadas existen.
    missing = linked_ids - set(by_id)
    if missing:
        for extra in PersonalProduccion.query.filter(PersonalProduccion.id.in_(missing)).all():
            by_id[extra.id] = extra

    labor_ids = linked_ids | {option.id for option in options}
    labor = defaultdict(lambda: {'jornal': Decimal('0'), 'overtime': Decimal('0')})
    if labor_ids:
        for record in RegistroTareoProduccion.query.filter(
            RegistroTareoProduccion.activo.is_(True),
            RegistroTareoProduccion.personal_id.in_(labor_ids),
            RegistroTareoProduccion.fecha_trabajo >= start,
            RegistroTareoProduccion.fecha_trabajo <= end,
        ).all():
            bucket = labor[(record.personal_id, record.fecha_trabajo.isoformat())]
            bucket['overtime' if record.tipo_hora == 'H.S.' else 'jornal'] += Decimal(record.horas_trabajadas)

    def minutes(hours):
        return int((hours * 60).to_integral_value())

    people = []
    summary = {'people': 0, 'linked': 0, 'attendance_minutes': 0, 'labor_minutes': 0,
               'difference_minutes': 0, 'flagged_days': 0}
    for entry in entries:
        profile = profiles[entry['person_id']]
        production = by_id.get(profile.production_person_id)
        row = {
            'person_id': entry['person_id'], 'code': entry['code'], 'name': entry['name'],
            'production': _production_json(production),
            'suggestion': None,
            'days': {},
            'totals': {'attendance_minutes': 0, 'labor_minutes': 0,
                       'difference_minutes': 0, 'flagged_days': 0},
        }
        for day in timesheet['days']:
            key = day['date']
            cell = entry['days'].get(key)
            attendance_jornal = cell['jornal_minutes'] if cell else 0
            attendance_overtime = cell['overtime_minutes'] if cell else 0
            attendance_special = cell['special_minutes'] if cell else 0
            attendance = attendance_jornal + attendance_overtime + attendance_special
            item = {
                'attendance_minutes': attendance,
                'attendance_jornal_minutes': attendance_jornal,
                'attendance_overtime_minutes': attendance_overtime + attendance_special,
                'attendance_state': cell['state'] if cell else 'OFF',
                'labor_minutes': None, 'labor_jornal_minutes': None,
                'labor_overtime_minutes': None, 'difference_minutes': None, 'flag': None,
            }
            if production is not None:
                hours = labor.get((production.id, key), {'jornal': Decimal('0'), 'overtime': Decimal('0')})
                labor_jornal, labor_overtime = minutes(hours['jornal']), minutes(hours['overtime'])
                labor_total = labor_jornal + labor_overtime
                item.update({
                    'labor_minutes': labor_total, 'labor_jornal_minutes': labor_jornal,
                    'labor_overtime_minutes': labor_overtime,
                    'difference_minutes': attendance - labor_total,
                    'flag': _flag(attendance, labor_total),
                })
                row['totals']['labor_minutes'] += labor_total
                row['totals']['flagged_days'] += int(item['flag'] is not None)
            row['totals']['attendance_minutes'] += attendance
            row['days'][key] = item
        if production is not None:
            row['totals']['difference_minutes'] = (
                row['totals']['attendance_minutes'] - row['totals']['labor_minutes'])
            summary['linked'] += 1
            summary['labor_minutes'] += row['totals']['labor_minutes']
            summary['difference_minutes'] += row['totals']['difference_minutes']
            summary['flagged_days'] += row['totals']['flagged_days']
            summary['attendance_minutes'] += row['totals']['attendance_minutes']
        else:
            row['totals']['labor_minutes'] = None
            row['totals']['difference_minutes'] = None
        summary['people'] += 1
        people.append(row)

    taken = set(linked_ids)
    for row in people:
        if row['production'] is None:
            row['suggestion'] = suggest(profiles[row['person_id']], options, taken)

    # Horas por OT de alguien de Telecom sin ficha del marcador vinculada: se
    # ven, porque son justamente las que nadie puede contrastar.
    unlinked_labor = []
    for option in options:
        if option.id in linked_ids:
            continue
        total = sum(
            minutes(hours['jornal'] + hours['overtime'])
            for (personal_id, _), hours in labor.items() if personal_id == option.id
        )
        if total:
            unlinked_labor.append({**_production_json(option), 'labor_minutes': total})

    return {
        'from': timesheet['from'], 'to': timesheet['to'],
        'days': timesheet['days'],
        'people': sorted(people, key=lambda item: (item['production'] is None, item['name'].casefold())),
        'unlinked_labor': unlinked_labor,
        'production_options': [
            {**_production_json(option), 'linked': option.id in linked_ids} for option in options
        ],
        'summary': summary,
        'uncategorized': uncategorized,
        'tolerance_minutes': TOLERANCE_MINUTES,
        'period': timesheet.get('period'),
    }
