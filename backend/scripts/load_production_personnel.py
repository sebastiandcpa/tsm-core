# -*- coding: utf-8 -*-
"""Carga el directorio de personal de producción desde el Excel de tareo.

El código de trabajador del Excel es la clave de negocio: es la que la planta
ya escribe en el papel y la que el tareo diario usa para reconocer a cada
persona. El nombre no sirve como clave —hay homónimos y tildes—, pero sí es
lo único que tienen las personas que el MES creó desde una asignación de OT,
así que el emparejamiento va primero por código y después por nombre, para
adoptar esas filas en lugar de duplicarlas.

Es idempotente: correrlo dos veces no crea nada nuevo. Y no borra: alguien que
salió de la planta queda inactivo, conservando sus referencias históricas.

Uso:

    python scripts/load_production_personnel.py --excel RUTA.xlsm            # simula
    python scripts/load_production_personnel.py --excel RUTA.xlsm --commit   # escribe
"""

from __future__ import annotations

import argparse
import os
import re
import sys
import unicodedata
from decimal import Decimal, InvalidOperation

from sqlalchemy import create_engine, text

SHEET = 'Personal Activo'

#: Los puestos del Excel, con el nombre que verá la pantalla. El nombre importa
#: más de lo que parece: la sugerencia de proceso lo compara con el catálogo de
#: procesos (armador -> Armado, soldador -> Soldadura), así que se conserva la
#: raíz de la palabra y sólo se corrige el formato.
POSITIONS = {
    'ARMADOR': ('ARMADOR', 'Armador'),
    'AYUDANTE': ('AYUDANTE', 'Ayudante'),
    'COORDINADOR': ('COORDINADOR', 'Coordinador'),
    'DESPACHO': ('DESPACHO', 'Despacho'),
    'ELECTRICISTA': ('ELECTRICISTA', 'Electricista'),
    'ENCARGADO ALMACEN': ('ALMACEN', 'Encargado de almacén'),
    'MAESTRO': ('MAESTRO', 'Maestro'),
    'MONTACARGISTA': ('MONTACARGISTA', 'Montacarguista'),
    'MOVILIDAD': ('MOVILIDAD', 'Movilidad'),
    'OFICIAL': ('OFICIAL', 'Oficial'),
    'PINTOR': ('PINTOR', 'Pintor'),
    'SERVICIOS Y MOVILIDAD': ('SERVICIOS', 'Servicios y movilidad'),
    'SOLDADOR': ('SOLDADOR', 'Soldador'),
    'SUPERV. OBRA': ('SUPERV-OBRA', 'Supervisor de obra'),
    'SUPERV. PLANTA': ('SUPERV-PLANTA', 'Supervisor de planta'),
    'VIGILANTE': ('VIGILANTE', 'Vigilante'),
}

#: Una jornada de planta son ocho horas; lo que pase de ahí es hora extra.
JORNAL_HOURS = Decimal('8')


def personnel_key(value):
    """La misma normalización que usa el MES para reconocer a una persona."""
    normalized = unicodedata.normalize('NFKD', str(value or ''))
    without_accents = ''.join(
        character for character in normalized
        if not unicodedata.combining(character)
    )
    return re.sub(r'\s+', ' ', without_accents).strip().casefold()


def _text(value):
    cleaned = ' '.join(str(value).split()) if value is not None else ''
    return cleaned or None


def _decimal(value):
    if value in (None, '', 0, '0'):
        return None
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    return amount if amount > 0 else None


def read_workbook(path):
    """Lee la hoja de personal y deja fuera las filas sin nombre."""
    import openpyxl

    workbook = openpyxl.load_workbook(path, data_only=True, read_only=True)
    sheet = workbook[SHEET]
    people = []
    for row in sheet.iter_rows(min_row=2, max_col=9, values_only=True):
        code, name = _text(row[0]), _text(row[1])
        if not code or not name:
            continue
        people.append({
            'codigo': code,
            'nombre': name[:120],
            'clave': personnel_key(name),
            'dni': _text(row[2]),
            'jornal': _decimal(row[3]),
            'puesto': _text(row[5]),
            'activo': (_text(row[7]) or '').upper() == 'ACTIVO',
            'linea': _text(row[8]),
        })
    workbook.close()
    return people


def resolve_collisions(people):
    """Dos filas con el mismo nombre son la misma persona escrita dos veces.

    El MES identifica a una persona por su nombre normalizado y no admite
    repetirlo. Se conserva la fila vigente —o la de código más bajo cuando
    ambas lo están— y la otra se informa para corregirla en el Excel, porque
    elegir por nosotros cuál de las dos es la buena sería inventar un dato.
    """
    # Se agrupa por las palabras del nombre, no por el texto: "Curitima
    # Murayari, Jorge Miguel" y "Curitima Murayari Jorge Miguel" sólo se
    # diferencian en una coma y son la misma persona escrita dos veces.
    by_key = {}
    for person in people:
        by_key.setdefault(frozenset(_tokens(person['clave'])), []).append(person)

    kept, skipped = [], []
    for duplicates in by_key.values():
        if len(duplicates) == 1:
            kept.append(duplicates[0])
            continue
        duplicates.sort(key=lambda row: (not row['activo'], row['codigo']))
        kept.append(duplicates[0])
        skipped.extend(duplicates[1:])
    kept.sort(key=lambda row: row['codigo'])
    return kept, skipped


def sync_positions(connection, people, *, commit):
    """Deja en el catálogo los puestos que el Excel realmente usa."""
    wanted = sorted({person['puesto'] for person in people if person['puesto']})
    existing_by_code, existing_by_name = {}, {}
    for row in connection.execute(
        text('SELECT id, codigo, nombre FROM puestos_produccion')
    ):
        existing_by_code[row.codigo.strip().upper()] = row.id
        existing_by_name[personnel_key(row.nombre)] = row.id

    resolved, created = {}, []
    for label in wanted:
        code, display = POSITIONS.get(label, (label[:40].upper(), label.title()))
        position_id = (
            existing_by_code.get(code.upper())
            or existing_by_name.get(personnel_key(display))
        )
        if position_id is None:
            created.append(display)
            if commit:
                position_id = connection.execute(
                    text(
                        'INSERT INTO puestos_produccion '
                        '(codigo, nombre, activo, fecha_creacion, fecha_actualizacion) '
                        'VALUES (:codigo, :nombre, true, CURRENT_TIMESTAMP, '
                        'CURRENT_TIMESTAMP) RETURNING id'
                    ),
                    {'codigo': code, 'nombre': display},
                ).scalar_one()
                existing_by_code[code.upper()] = position_id
        resolved[label] = position_id
    return resolved, created


def _tokens(key):
    return {token.strip(',.') for token in key.split() if token.strip(',.')}


def match_short_names(people, current):
    """Empareja al que ya estaba escrito en corto con su fila del Excel.

    El MES dejaba escribir "Nilton Rubina" en una asignación de OT; el Excel lo
    llama "Rubina Reynoso, Nilton Aquiles". Son la misma persona y el nombre
    normalizado no los reconoce, así que sin esto la carga crearía un duplicado
    y dejaría huérfano al original, que es el que tiene la historia.

    Se empareja sólo cuando el nombre corto está contenido en uno —y sólo uno—
    del Excel. Si encaja en dos, no se decide por nadie: dos personas distintas
    pueden compartir apellido, y elegir a ciegas mezclaría sus historias.
    """
    by_code = {}
    ambiguous = {}
    for row in current.values():
        if row.codigo_trabajador:
            continue
        short = _tokens(row.nombre_clave)
        if not short:
            continue
        hits = [
            person for person in people
            if short < _tokens(person['clave'])
        ]
        if len(hits) == 1:
            by_code[hits[0]['codigo']] = row
        elif len(hits) > 1:
            ambiguous[row.id] = (
                row.nombre, [person['codigo'] for person in hits]
            )
    return by_code, ambiguous


def sync_people(connection, people, positions, *, commit):
    """Adopta, actualiza o crea cada persona, sin tocar su historia."""
    current = {}
    for row in connection.execute(
        text(
            'SELECT id, nombre, nombre_clave, codigo_trabajador, activo '
            'FROM personal_produccion'
        )
    ):
        current[row.id] = row
    by_code = {
        row.codigo_trabajador.strip(): row
        for row in current.values() if row.codigo_trabajador
    }
    by_key = {row.nombre_clave: row for row in current.values()}
    by_short, ambiguous = match_short_names(people, current)

    report = {
        'creados': [], 'adoptados': [], 'actualizados': [],
        'ambiguos': ambiguous, 'intocables': set(ambiguous),
    }
    for person in people:
        existing = (
            by_code.get(person['codigo'])
            or by_key.get(person['clave'])
            or by_short.get(person['codigo'])
        )
        if existing is not None:
            report['intocables'].add(existing.id)
        values = {
            'nombre': person['nombre'],
            'nombre_clave': person['clave'],
            'codigo': person['codigo'],
            'dni': person['dni'],
            'linea': person['linea'],
            'activo': person['activo'],
            'jornal': person['jornal'],
            'horas': JORNAL_HOURS if person['jornal'] is not None else None,
            'puesto_id': positions.get(person['puesto']),
        }
        if existing is None:
            report['creados'].append(f"{person['codigo']} {person['nombre']}")
            if commit:
                connection.execute(
                    text(
                        'INSERT INTO personal_produccion '
                        '(nombre, nombre_clave, codigo_trabajador, documento_identidad, '
                        ' linea, activo, puesto_principal_id, jornal_actual, '
                        ' horas_base_jornal, fecha_creacion, fecha_actualizacion) '
                        'VALUES (:nombre, :nombre_clave, :codigo, :dni, :linea, '
                        ' :activo, :puesto_id, :jornal, :horas, CURRENT_TIMESTAMP, '
                        ' CURRENT_TIMESTAMP)'
                    ),
                    values,
                )
            continue

        label = f"{person['codigo']} {person['nombre']}"
        if existing.codigo_trabajador:
            report['actualizados'].append(label)
        else:
            # Persona que el MES creó desde una asignación de OT y que hasta
            # ahora sólo tenía nombre: recibe su código en vez de un duplicado.
            report['adoptados'].append(f'{label} (id {existing.id})')
        if commit:
            connection.execute(
                text(
                    'UPDATE personal_produccion SET '
                    ' nombre = :nombre, codigo_trabajador = :codigo, '
                    ' documento_identidad = COALESCE(:dni, documento_identidad), '
                    ' linea = COALESCE(:linea, linea), activo = :activo, '
                    ' puesto_principal_id = COALESCE(:puesto_id, puesto_principal_id), '
                    ' jornal_actual = COALESCE(:jornal, jornal_actual), '
                    ' horas_base_jornal = COALESCE(:horas, horas_base_jornal), '
                    ' fecha_actualizacion = CURRENT_TIMESTAMP '
                    'WHERE id = :id'
                ),
                dict(values, id=existing.id),
            )
    return report


def retire_informal_records(connection, *, commit, keep=()):
    """Da de baja las fichas sueltas que el directorio del Excel reemplaza.

    Antes del tareo, una persona podía nacer de escribir su nombre en una
    asignación de OT. Esas fichas quedan sin código de trabajador y, cuando el
    Excel trae a la misma persona con su nombre completo, la planta terminaría
    viendo dos veces al mismo trabajador en la lista.

    Sólo se desactivan las que no tienen ninguna referencia: ni asignaciones ni
    tareo. Una ficha con historia se conserva tal cual, porque desactivarla
    escondería trabajo que sí ocurrió. Y desactivar no es borrar: la ficha
    sigue ahí y se puede reactivar desde la pantalla de personal.

    ``keep`` protege a las que el Excel sí reconoció —las que se adoptaron y
    las que quedaron en duda—: ésas no son fichas sueltas, son la misma gente.
    """
    candidates = list(connection.execute(text(
        """SELECT p.id, p.nombre FROM personal_produccion p
           WHERE p.activo AND p.codigo_trabajador IS NULL
             AND NOT EXISTS (SELECT 1 FROM asignaciones_personal_proceso a
                              WHERE a.personal_id = p.id)
             AND NOT EXISTS (SELECT 1 FROM registros_tareo_produccion t
                              WHERE t.personal_id = p.id)
           ORDER BY p.id"""
    )))
    candidates = [row for row in candidates if row.id not in set(keep)]
    if commit and candidates:
        connection.execute(
            text(
                'UPDATE personal_produccion SET activo = false, '
                ' fecha_actualizacion = CURRENT_TIMESTAMP '
                'WHERE id = ANY(:ids)'
            ),
            {'ids': [row.id for row in candidates]},
        )
    return [f'{row.id} {row.nombre}' for row in candidates]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--excel', required=True)
    parser.add_argument('--database-url', default=os.environ.get('DATABASE_URL'))
    parser.add_argument('--commit', action='store_true')
    parser.add_argument(
        '--retire-informal', action='store_true',
        help='Desactiva las fichas sin código que no tienen ninguna referencia.',
    )
    args = parser.parse_args(argv)

    if not args.database_url:
        parser.error('Falta --database-url o la variable DATABASE_URL.')

    people = read_workbook(args.excel)
    kept, skipped = resolve_collisions(people)
    active = [person for person in kept if person['activo']]
    print(f'Excel: {len(people)} filas | se cargan {len(kept)} '
          f'({len(active)} activas) | repetidas {len(skipped)}')
    for person in skipped:
        estado = 'activo' if person['activo'] else 'retirado'
        print(f"  REPETIDA, no se carga: {person['codigo']} "
              f"{person['nombre']} ({estado})")

    engine = create_engine(args.database_url)
    connection = engine.connect()
    transaction = connection.begin()
    try:
        positions, created = sync_positions(connection, kept, commit=args.commit)
        report = sync_people(connection, kept, positions, commit=args.commit)
        retired = (
            retire_informal_records(
                connection, commit=args.commit, keep=report['intocables'],
            )
            if args.retire_informal else []
        )
        if args.commit:
            transaction.commit()
        else:
            transaction.rollback()
    finally:
        connection.close()

    print(f'\nPuestos nuevos: {len(created)}')
    for name in created:
        print(f'  + {name}')
    print(f"\nPersonas nuevas: {len(report['creados'])}")
    print(f"Personas adoptadas (ya existían por nombre): "
          f"{len(report['adoptados'])}")
    for line in report['adoptados']:
        print(f'  ~ {line}')
    print(f"Personas actualizadas: {len(report['actualizados'])}")
    if report['ambiguos']:
        print(f"\nEn duda, no se tocan: {len(report['ambiguos'])}")
        for name, codes in report['ambiguos'].values():
            print(f"  ? {name} encaja con {', '.join(codes)}")
    if args.retire_informal:
        print(f'\nFichas sueltas desactivadas: {len(retired)}')
        for line in retired:
            print(f'  - {line}')
    if not args.commit:
        print('\nSIMULACIÓN: no se escribió nada. Repite con --commit.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
