"""Bounded .xlsx/.xlsm reading. VBA and formulas are never executed."""
from datetime import date, datetime
from io import BytesIO
import re
import unicodedata
from zipfile import BadZipFile, ZipFile
from xml.etree.ElementTree import ParseError
from defusedxml.common import DefusedXmlException

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from services.production_labor_service import ProductionLaborError

MAX_BYTES = 25 * 1024 * 1024
MAX_ROWS = 100_000
MAX_COLUMNS = 100
READ_ERRORS = (BadZipFile, OSError, ValueError, KeyError, EOFError, ParseError, InvalidFileException, DefusedXmlException)
try:
    from lxml.etree import XMLSyntaxError
    READ_ERRORS += (XMLSyntaxError,)
except ImportError:
    pass
FIELDS = {
    'fecha': ['fecha', 'fecha de trabajo', 'fecha trabajo', 'dia'],
    'codigo': ['codigo', 'cod', 'codigo trabajador', 'cod trabajador', 'codigo personal', 'cod personal'],
    'trabajador': ['trabajador', 'personal', 'nombre', 'nombre trabajador', 'apellidos y nombres'],
    'ot': ['ot', 'orden de trabajo', 'orden trabajo', 'n ot'],
    'centro_costo': ['centro costo', 'centro de costo', 'cc'],
    'proceso': ['proceso', 'codigo proceso', 'cod proceso'],
    'horas': ['horas', 'hh', 'horas hombre', 'horas trabajadas', 'n horas'],
    'tipo_hora': ['tipo hora', 'tipo de hora', 'tipo', 'jornal hs'],
    'costo': ['costo hh', 'costo h h', 'costo', 'importe', 'costo mano de obra', 'total costo'],
    'puesto': ['puesto', 'cargo', 'puesto trabajo'],
}


def key(value):
    text = unicodedata.normalize('NFKD', str(value or '')).encode('ascii', 'ignore').decode().lower()
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', text).split())


def open_excel(content, *, data_only=False):
    if not content or len(content) > MAX_BYTES:
        raise ProductionLaborError('El Excel debe pesar como máximo 25 MB.')
    try:
        with ZipFile(BytesIO(content)) as archive:
            entries = archive.infolist()
            if len(entries) > 20_000 or sum(entry.file_size for entry in entries) > 250 * 1024 * 1024:
                raise ProductionLaborError('El archivo expandido es demasiado grande. Divide la base por período.')
            if any(entry.flag_bits & 1 for entry in entries):
                raise ProductionLaborError('Guarda una copia del Excel sin contraseña antes de subirla.')
        return load_workbook(BytesIO(content), read_only=True, data_only=data_only, keep_vba=False, keep_links=False)
    except READ_ERRORS as error:
        if isinstance(error, ProductionLaborError):
            raise
        raise ProductionLaborError('No se pudo abrir el Excel. Usa un archivo .xlsx o .xlsm sin contraseña.') from None


def cell_data(cell, cached=None):
    value = cell.value
    formula = value if cell.data_type == 'f' else None
    if formula:
        value = cached.value if cached is not None else None
    error = str(value) if (cached is not None and cached.data_type == 'e') or cell.data_type == 'e' else None
    if isinstance(value, (datetime, date)):
        value = value.isoformat()
    elif isinstance(value, (int, float)) and not isinstance(value, bool):
        # A numeric employee code formatted as 000 is still the code "007".
        if re.fullmatch(r'0{2,20}', cell.number_format or '') and float(value).is_integer():
            value = str(int(value)).zfill(len(cell.number_format))
    elif value is not None:
        value = str(value) if not isinstance(value, bool) else value
    if isinstance(value, str) and len(value) > 2000:
        raise ProductionLaborError('Hay una celda con más de 2 000 caracteres. Retira los textos extensos de la base.')
    return {'valor': value, 'formula': formula, 'error': error,
        'sin_cache': bool(formula and value is None)}


def suggestions(cells):
    result = {}
    for field, aliases in FIELDS.items():
        matches = [index for index, cell in enumerate(cells) if key(cell['valor']) in aliases]
        if len(matches) == 1:
            result[field] = matches[0]
    # A single source column cannot silently become two semantic fields.
    duplicated = {column for column in result.values() if list(result.values()).count(column) > 1}
    return {field: column for field, column in result.items() if column not in duplicated}


def inspect_excel(content):
    workbook = open_excel(content)
    result, total = [], 0
    try:
        if len(workbook.worksheets) > 60:
            raise ProductionLaborError('El archivo admite hasta 60 hojas. Divide la base antes de cargarla.')
        for sheet in workbook.worksheets:
            # Ignore inflated saved dimensions, but bound the real XML stream.
            sheet.reset_dimensions()
            samples, count, columns = [], 0, 0
            for row_number, cells in enumerate(sheet.iter_rows(), 1):
                count = row_number
                total += 1
                if total > MAX_ROWS or len(cells) > MAX_COLUMNS:
                    raise ProductionLaborError('La carga admite hasta 100 000 filas entre todas las hojas y 100 columnas. Divide el archivo por período.')
                columns = max(columns, len(cells))
                if row_number <= 30:
                    samples.append({'fila': row_number, 'celdas': [cell_data(cell) for cell in cells]})
            if not samples:
                continue
            candidate = max(samples, key=lambda row: len(suggestions(row['celdas'])))
            result.append({'nombre': sheet.title, 'filas': count, 'columnas': columns,
                'encabezado_sugerido': candidate['fila'], 'muestra': samples})
    finally:
        workbook.close()
    if not result:
        raise ProductionLaborError('El archivo no contiene hojas con datos.')
    return result


def source_rows(content, sheet_name, header):
    formulas, cached = open_excel(content), None
    try:
        cached = open_excel(content, data_only=True)
        if sheet_name not in formulas.sheetnames:
            raise ProductionLaborError('La hoja seleccionada no existe en el Excel.')
        sheet, values = formulas[sheet_name], cached[sheet_name]
        sheet.reset_dimensions()
        values.reset_dimensions()
        for number, (row, cache) in enumerate(zip(sheet.iter_rows(), values.iter_rows()), 1):
            if number > MAX_ROWS or len(row) > MAX_COLUMNS:
                raise ProductionLaborError('La hoja supera el límite de filas o columnas.')
            if number <= header:
                continue
            cells = [cell_data(cell, cache[index] if index < len(cache) else None) for index, cell in enumerate(row)]
            if any(cell['valor'] not in (None, '') or cell['formula'] for cell in cells):
                yield number, cells
    finally:
        formulas.close()
        if cached is not None:
            cached.close()
