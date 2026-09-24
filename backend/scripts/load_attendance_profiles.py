"""Carga modalidad, empresa, categoría y cumpleaños al padrón de asistencia.

La fuente es la lista de RR. HH. (una fila por persona: nombre, modalidad,
empresa, mes, fecha de cumpleaños y obrero/empleado), exportada como texto
separado por tabuladores. Esa lista lleva datos personales: vive fuera del
repositorio.

**No adivina.** Una fila se asigna sólo si su nombre empareja con exactamente
una persona del padrón, con la misma regla que el resto del módulo
(``attendance_service.same_person``: todas las palabras del nombre corto están
en el largo, con al menos tres palabras). Lo ambiguo y lo que no aparece se
lista para decidirlo a mano en Personal.

**No escribe sin permiso.** Sin ``--apply`` sólo imprime lo que haría. Nunca
crea personas, nunca toca marcaciones y nunca cambia nombre, grupo ni código.

Uso (con ``DATABASE_URL`` apuntando a la base que se quiere cargar):

    python scripts/load_attendance_profiles.py personal.tsv
    python scripts/load_attendance_profiles.py personal.tsv --apply
"""

import argparse
import csv
import os
import sys
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('CHECK_DATABASE_ON_STARTUP', 'False')

PAYROLL = {'PLANILLA': 'PLANILLA', 'RHP': 'RHP', 'RECIBO POR HONORARIOS': 'RHP'}
CATEGORY = {'OBRERO': 'OBRERO', 'EMPLEADO': 'EMPLEADO', 'VIGILANTE': 'VIGILANTE'}


def read_rows(path):
    with open(path, encoding='utf-8-sig', newline='') as handle:
        reader = csv.reader(handle, delimiter='\t')
        header = [cell.strip().upper() for cell in next(reader)]
        index = {name: position for position, name in enumerate(header)}
        rows = []
        for line, cells in enumerate(reader, start=2):
            if not any(cell.strip() for cell in cells):
                continue
            get = lambda key: cells[index[key]].strip() if key in index and index[key] < len(cells) else ''  # noqa: E731
            born = get('FECHA CUMPLEAÑOS')
            try:
                day, month, year = (int(part) for part in born.split('/'))
                birth = date(year, month, day)
            except ValueError:
                birth = None
            rows.append({
                'line': line,
                'name': get('NOMBRES'),
                'payroll_type': PAYROLL.get(get('MODALIDAD').upper()),
                'company': get('EMPRESA') or None,
                'worker_category': CATEGORY.get(get('OBRERO/EMPLEADO').upper()),
                'birth_date': birth,
            })
        return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('source', help='Lista de RR. HH. separada por tabuladores')
    parser.add_argument('--apply', action='store_true', help='Escribe los datos emparejados')
    args = parser.parse_args()

    from app import app
    from db_config import db
    from models.asistencia import AttendancePerson
    from services.attendance_service import name_tokens, same_person

    rows = read_rows(args.source)
    with app.app_context():
        people = AttendancePerson.query.order_by(AttendancePerson.name).all()
        tokens = {person.id: name_tokens(person.name) for person in people}
        matched, ambiguous, missing = [], [], []
        claimed = {}
        for row in rows:
            wanted = name_tokens(row['name'])
            hits = [person for person in people if same_person(wanted, tokens[person.id])]
            if len(hits) == 1:
                matched.append((row, hits[0]))
                claimed.setdefault(hits[0].id, []).append(row)
            elif hits:
                ambiguous.append((row, hits))
            else:
                missing.append(row)

        # Dos filas de la lista sobre la misma persona: ninguna se aplica.
        doubled = {person_id for person_id, owners in claimed.items() if len(owners) > 1}
        applied = 0
        print(f'Lista: {len(rows)} filas · padrón: {len(people)} personas\n')
        print('EMPAREJADOS')
        for row, person in matched:
            if person.id in doubled:
                continue
            changes = []
            for field, value in (('payroll_type', row['payroll_type']), ('report_company', row['company']),
                                 ('worker_category', row['worker_category']), ('birth_date', row['birth_date'])):
                if value is not None and getattr(person, field) != value:
                    changes.append(f'{field}={value}')
                    if args.apply:
                        setattr(person, field, value)
            applied += bool(changes)
            print(f'  {row["name"]:<42} → {person.name:<40} [{person.hikvision_person_id}] '
                  f'{", ".join(changes) or "sin cambios"}')
        if doubled:
            print('\nVARIAS FILAS PARA LA MISMA PERSONA (no se aplica ninguna)')
            for person_id in doubled:
                person = next(item for item in people if item.id == person_id)
                print(f'  {person.name}: ' + ' | '.join(row['name'] for row in claimed[person_id]))
        if ambiguous:
            print('\nAMBIGUOS (decidir a mano en Personal)')
            for row, hits in ambiguous:
                print(f'  {row["name"]}: ' + ' | '.join(f'{p.name} [{p.hikvision_person_id}]' for p in hits))
        if missing:
            # Pista, no asignación: quien comparte dos palabras puede ser la
            # misma persona registrada con menos nombres en el terminal.
            print('\nSIN COINCIDENCIA EN EL PADRÓN (posibles, para revisar a mano en Personal)')
            for row in missing:
                wanted = name_tokens(row['name'])
                near = [p for p in people if len(wanted & tokens[p.id]) >= 2]
                hint = ' | '.join(f'{p.name} [{p.hikvision_person_id}]' for p in near) or 'no está en el terminal'
                print(f'  {row["name"]:<42} → {hint}')
        if args.apply:
            db.session.commit()
            print(f'\nGuardado: {applied} personas actualizadas.')
        else:
            db.session.rollback()
            print(f'\nVista previa: {applied} personas se actualizarían. Nada se guardó (usa --apply).')


if __name__ == '__main__':
    main()
