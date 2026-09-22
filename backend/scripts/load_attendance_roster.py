"""Carga el padrón de asistencia desde la exportación de iVMS-4200.

Por qué existe
--------------
El terminal Hikvision manda en cada marcación un **número de empleado** y nada
más. Para que esa marcación tenga nombre y área, TSM Core necesita el padrón
emparejado con ese número.

Ese emparejamiento ya existe en iVMS-4200, que además agrupa a la gente en
organizaciones. Lo que no existe es el puente: este script lee la exportación
de iVMS —Persona → Exportar → Información de persona— y la deja en TSM Core.

No inventa a nadie. Una fila sin número de empleado o sin nombre se informa y
se salta; el resto entra tal como está en el archivo.

Uso
---
    set TSM_API_BASE=http://localhost:5000
    set TSM_ATTENDANCE_TOKEN=<token emitido al dar de alta el terminal>

    # 1. Ver qué entiende del archivo, sin escribir nada:
    python load_attendance_roster.py padron.xlsx --dry-run

    # 2. Con las organizaciones de iVMS traducidas a grupos de TSM Core:
    python load_attendance_roster.py padron.xlsx ^
        --map "Produccion=PRODUCTION" --map "Grating=GRATING" ^
        --map "Oficina SAC=OFFICE_SAC" --map "Oficina Group=OFFICE_GROUP"

    # 3. Si el archivo no trae el área, se asigna una a todos:
    python load_attendance_roster.py obreros.xlsx --default-group PRODUCTION

Volver a correrlo es seguro: la API concilia por número de empleado, así que
actualiza a quien ya existe y no duplica a nadie.
"""

import argparse
import csv
import json
import os
import sys
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path


GROUPS = ('OFFICE_SAC', 'OFFICE_GROUP', 'PRODUCTION', 'GRATING')

#: Encabezados que iVMS-4200 usa según el idioma de la instalación. Se
#: comparan sin tildes ni mayúsculas, así que basta una forma de cada uno.
COLUMN_HINTS = {
    'employee': (
        'person id', 'personid', 'employeeno', 'employee no', 'employee number',
        'id de persona', 'numero de persona', 'numero de empleado', 'codigo',
        'codigo de empleado', 'no de empleado',
    ),
    'name': (
        'person name', 'name', 'nombre', 'nombre de persona', 'nombres',
        'full name', 'nombre completo',
    ),
    'organization': (
        'organization', 'organizacion', 'departamento', 'department', 'area',
        'grupo', 'group',
    ),
    'document': (
        'id number', 'id no', 'dni', 'documento', 'numero de documento',
        'document number', 'identity number',
    ),
    'position': ('job', 'job no', 'puesto', 'cargo', 'position', 'occupation'),
}


def use_utf8_console():
    """La consola de Windows viene en cp1252 y no sabe escribir «→».

    Sin esto, un padrón con un nombre fuera de esa tabla tumba el script en el
    `print`, después de haber hecho el trabajo. Se reconfigura la salida en vez
    de limitar el vocabulario del mensaje.
    """
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):  # pragma: no cover
            pass


def fold(text):
    """Minúsculas sin tildes ni espacios de sobra, para comparar encabezados."""
    value = unicodedata.normalize('NFD', str(text or ''))
    value = ''.join(char for char in value if unicodedata.category(char) != 'Mn')
    return ' '.join(value.lower().split())


def read_rows(path):
    """Filas como diccionarios, y en qué fila del archivo empieza la primera.

    El número de fila importa: un aviso que apunta a la fila equivocada hace
    que alguien busque el error donde no está.
    """
    suffix = path.suffix.lower()
    if suffix in {'.xlsx', '.xlsm'}:
        try:
            from openpyxl import load_workbook
        except ImportError:
            raise SystemExit(
                'Para leer Excel hace falta openpyxl. Corre el script con el '
                'Python del proyecto (..\\.venv\\Scripts\\python.exe) o exporta '
                'el padrón a CSV.'
            ) from None
        workbook = load_workbook(path, read_only=True, data_only=True)
        sheet = workbook.active
        rows = sheet.iter_rows(values_only=True)
        headers = None
        header_row = 0
        for position, raw in enumerate(rows, start=1):
            # iVMS a veces deja un título antes de la cabecera real: la
            # cabecera es la primera fila con al menos dos celdas con texto.
            filled = [cell for cell in raw if str(cell or '').strip()]
            if len(filled) >= 2:
                headers = [str(cell or '').strip() for cell in raw]
                header_row = position
                break
        if headers is None:
            return [], 2
        return [
            dict(zip(headers, [cell for cell in raw]))
            for raw in rows
        ], header_row + 1
    if suffix in {'.csv', '.txt'}:
        # iVMS exporta CSV en UTF-8 con BOM en Windows.
        with path.open(encoding='utf-8-sig', newline='') as handle:
            sample = handle.read(4096)
            handle.seek(0)
            try:
                dialect = csv.Sniffer().sniff(sample, delimiters=',;\t')
            except csv.Error:
                dialect = csv.excel
            return list(csv.DictReader(handle, dialect=dialect)), 2
    raise SystemExit(f'No sé leer {path.suffix}. Usa .xlsx o .csv.')


def resolve_columns(headers):
    """Empareja los encabezados reales con los campos que necesitamos."""
    found = {}
    folded = {fold(header): header for header in headers if header}
    for field, hints in COLUMN_HINTS.items():
        for hint in hints:
            if hint in folded:
                found[field] = folded[hint]
                break
        else:
            # Segunda pasada, más laxa: «Person ID (employeeNo)» y parecidos.
            for key, header in folded.items():
                if any(hint in key for hint in hints):
                    found[field] = header
                    break
    return found


def parse_map(entries):
    mapping = {}
    for entry in entries or ():
        if '=' not in entry:
            raise SystemExit(f'--map espera «Organización=GRUPO», recibí {entry!r}.')
        source, _, target = entry.partition('=')
        target = target.strip().upper()
        if target not in GROUPS:
            raise SystemExit(
                f'Grupo desconocido {target!r}. Usa uno de: {", ".join(GROUPS)}.'
            )
        mapping[fold(source)] = target
    return mapping


def build_people(rows, columns, group_map, default_group, first_row):
    people = []
    skipped = []
    for index, row in enumerate(rows, start=first_row):
        def cell(field):
            header = columns.get(field)
            return str(row.get(header, '') or '').strip() if header else ''

        employee = cell('employee')
        name = cell('name')
        if not employee or not name:
            if employee or name:
                skipped.append((index, employee or '(sin número)', 'fila incompleta'))
            continue

        organization = cell('organization')
        group = group_map.get(fold(organization)) or default_group
        if not group:
            skipped.append((
                index, employee,
                f'sin grupo: la organización {organization or "(vacía)"!r} no está mapeada',
            ))
            continue

        person = {
            'hikvision_person_id': employee,
            'name': name,
            'attendance_group': group,
            'active': True,
        }
        document = cell('document')
        if document:
            person['document'] = document
        position = cell('position')
        if position:
            person['position'] = position
        people.append(person)
    return people, skipped


def push(base_url, token, people):
    request = urllib.request.Request(
        f'{base_url.rstrip("/")}/api/v1/attendance/people/sync',
        data=json.dumps({'people': people}).encode('utf-8'),
        headers={
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'X-TSM-Attendance-Token': token,
        },
        method='POST',
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read().decode('utf-8', 'replace'))
    except urllib.error.HTTPError as error:
        body = error.read().decode('utf-8', 'replace')
        raise SystemExit(f'TSM Core respondió {error.code}: {body}') from None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('archivo', help='Exportación de iVMS-4200 (.xlsx o .csv)')
    parser.add_argument('--map', action='append', dest='maps',
                        help='«Organización de iVMS=GRUPO». Repetible.')
    parser.add_argument('--default-group', choices=GROUPS,
                        help='Grupo para quien no tenga organización mapeada.')
    parser.add_argument('--dry-run', action='store_true',
                        help='Mostrar lo que se cargaría, sin escribir nada.')
    args = parser.parse_args(argv)
    use_utf8_console()

    path = Path(args.archivo)
    if not path.is_file():
        raise SystemExit(f'No encuentro {path}.')

    rows, first_row = read_rows(path)
    if not rows:
        raise SystemExit('El archivo no tiene filas de datos.')

    columns = resolve_columns(list(rows[0].keys()))
    print(f'Archivo: {path.name} · {len(rows)} fila(s)')
    for field in ('employee', 'name', 'organization', 'document', 'position'):
        header = columns.get(field)
        print(f'  {field:13} → {header if header else "(no encontrada)"}')
    if 'employee' not in columns or 'name' not in columns:
        raise SystemExit(
            '\nNo reconozco la columna del número de empleado o la del nombre. '
            'Renómbralas a «Person ID» y «Person Name» y vuelve a intentar.'
        )

    people, skipped = build_people(
        rows, columns, parse_map(args.maps), args.default_group, first_row,
    )

    by_group = {}
    for person in people:
        by_group[person['attendance_group']] = by_group.get(person['attendance_group'], 0) + 1
    print(f'\nListas para cargar: {len(people)}')
    for group, total in sorted(by_group.items()):
        print(f'  {group:13} {total}')
    if skipped:
        print(f'\nSe saltan {len(skipped)}:')
        for line, employee, reason in skipped[:20]:
            print(f'  fila {line} · {employee} · {reason}')
        if len(skipped) > 20:
            print(f'  … y {len(skipped) - 20} más')

    if not people:
        raise SystemExit('\nNo hay nada que cargar.')
    if args.dry_run:
        print('\n--dry-run: no se escribió nada.')
        return 0

    base = os.environ.get('TSM_API_BASE', 'http://localhost:5000')
    token = os.environ.get('TSM_ATTENDANCE_TOKEN')
    if not token:
        raise SystemExit('Falta la variable de entorno TSM_ATTENDANCE_TOKEN.')
    result = push(base, token, people)['data']
    print(
        f'\nPadrón actualizado: {result["created"]} nueva(s), '
        f'{result["updated"]} actualizada(s).'
    )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
