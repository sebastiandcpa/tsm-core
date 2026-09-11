"""Incrusta el logo TSM en las dos plantillas Excel de Requerimientos.

Por qué un script de inyección ZIP y no `openpyxl.save()` sobre la plantilla:
volver a escribir el archivo con openpyxl regenera todas sus partes y pierde
las que openpyxl no modela (aquí, `xl/printerSettings/printerSettings1.bin`).
La plantilla es un documento que el equipo abre e imprime, así que se conserva
byte a byte y sólo se le AÑADEN las partes del dibujo.

El XML del dibujo no se escribe a mano: lo genera openpyxl en un archivo
temporal y de ahí se copia, de modo que el anclaje y las unidades EMU son
exactamente los que produce la librería que luego exporta.

Idempotente: si la plantilla ya trae el dibujo, no hace nada.

Uso (desde `backend/`):

    ..\\.venv\\Scripts\\python.exe scripts/embed_requirement_logo.py
"""

import re
import shutil
import sys
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook
from openpyxl.drawing.image import Image as ExcelImage
from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, OneCellAnchor
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.utils.units import pixels_to_EMU

BASE_DIR = Path(__file__).resolve().parent.parent
TEMPLATE_DIR = BASE_DIR / 'templates_excel' / 'requirements'

#: Mismo asset que usa el servicio de exportación en runtime.
LOGO_PATH = TEMPLATE_DIR / 'tssm.png'

#: Celda ancla. B2 es la esquina del bloque combinado B2:C6 que ambas
#: plantillas reservan para el logotipo.
ANCHOR_CELL = 'B2'

#: Alto en píxeles. El bloque B2:C6 mide ~101 px de alto (compra) y ~105 px
#: (servicio); 92 px deja aire arriba y abajo en las dos. El ancho se deriva
#: de la proporción real del PNG, nunca se fija a mano.
LOGO_HEIGHT_PX = 92

#: Columnas del bloque combinado reservado al logotipo.
LOGO_BLOCK_COLUMNS = ('B', 'C')


def _column_width_px(sheet, letter):
    """Ancho de una columna en píxeles, con el valor por defecto de Excel."""
    width = sheet.column_dimensions[letter].width
    if width is None:
        width = sheet.sheet_format.defaultColWidth or 8.43
    return int(round(width * 7)) + 5


def _left_offset_px(sheet, image_width):
    """Sangría para centrar el logotipo dentro del bloque B2:C6.

    Anclado en B2 sin desplazamiento, el logotipo quedaba pegado al borde
    izquierdo del recuadro. Se centra sobre el ancho real del bloque en lugar
    de empujarlo un número arbitrario de píxeles.
    """
    block = sum(_column_width_px(sheet, letter) for letter in LOGO_BLOCK_COLUMNS)
    return max(0, (block - image_width) // 2)

DRAWING_PART = 'xl/drawings/drawing1.xml'
DRAWING_RELS_PART = 'xl/drawings/_rels/drawing1.xml.rels'
MEDIA_PART = 'xl/media/image1.png'
SHEET_PART = 'xl/worksheets/sheet1.xml'
SHEET_RELS_PART = 'xl/worksheets/_rels/sheet1.xml.rels'

DRAWING_CONTENT_TYPE = (
    'application/vnd.openxmlformats-officedocument.drawing+xml'
)
DRAWING_REL_TYPE = (
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing'
)


def logo_size():
    """Alto fijo y ancho proporcional, leídos del PNG real."""
    image = ExcelImage(LOGO_PATH)
    width = round(LOGO_HEIGHT_PX * image.width / image.height)
    return width, LOGO_HEIGHT_PX


def build_drawing_parts(template, workdir):
    """Genera con openpyxl las partes del dibujo para esta plantilla."""
    probe = workdir / 'probe.xlsx'
    shutil.copy(template, probe)
    workbook = load_workbook(probe)
    sheet = workbook.active
    image = ExcelImage(LOGO_PATH)
    image.width, image.height = logo_size()
    # Ancla de una celda con desplazamiento: misma celda B2, centrado dentro
    # de su bloque. `add_image` sólo sabe anclar en la esquina.
    offset = _left_offset_px(sheet, image.width)
    image.anchor = OneCellAnchor(
        _from=AnchorMarker(col=1, colOff=pixels_to_EMU(offset), row=1, rowOff=0),
        ext=XDRPositiveSize2D(
            pixels_to_EMU(image.width), pixels_to_EMU(image.height),
        ),
    )
    # Sin celda: `add_image(img, 'B2')` reemplazaría el ancla por una sin
    # desplazamiento.
    sheet.add_image(image)
    workbook.save(probe)
    with zipfile.ZipFile(probe) as generated:
        return {
            DRAWING_PART: generated.read(DRAWING_PART),
            DRAWING_RELS_PART: generated.read(DRAWING_RELS_PART),
            MEDIA_PART: generated.read(MEDIA_PART),
        }


def next_relationship_id(rels_xml):
    """Primer rIdN libre en esa parte de relaciones."""
    used = {int(value) for value in re.findall(r'Id="rId(\d+)"', rels_xml)}
    return f'rId{max(used | {0}) + 1}'


def patch_content_types(xml):
    """Declara el PNG y la parte del dibujo sin tocar el resto del manifiesto."""
    if 'Extension="png"' not in xml:
        # Justo después de la etiqueta de apertura `<Types ...>`, no después
        # de la declaración XML.
        opening = xml.index('>', xml.index('<Types')) + 1
        xml = (
            xml[:opening]
            + '<Default Extension="png" ContentType="image/png"/>'
            + xml[opening:]
        )
    if DRAWING_PART not in xml:
        xml = xml.replace(
            '</Types>',
            f'<Override PartName="/{DRAWING_PART}" '
            f'ContentType="{DRAWING_CONTENT_TYPE}"/></Types>',
        )
    return xml


def embed(template):
    with zipfile.ZipFile(template) as archive:
        names = archive.namelist()
        if DRAWING_PART in names:
            print(f'  {template.name}: ya tiene el logo, sin cambios.')
            return False
        entries = {name: archive.read(name) for name in names}
        infos = {info.filename: info for info in archive.infolist()}

    with TemporaryDirectory() as raw:
        workdir = Path(raw)
        entries.update(build_drawing_parts(template, workdir))

    sheet_rels = entries[SHEET_RELS_PART].decode('utf-8')
    rel_id = next_relationship_id(sheet_rels)
    entries[SHEET_RELS_PART] = sheet_rels.replace(
        '</Relationships>',
        f'<Relationship Id="{rel_id}" Type="{DRAWING_REL_TYPE}" '
        f'Target="../drawings/drawing1.xml"/></Relationships>',
    ).encode('utf-8')

    sheet = entries[SHEET_PART].decode('utf-8')
    if '<drawing ' in sheet:
        raise SystemExit(f'{template.name}: la hoja ya referencia un dibujo.')
    # `<drawing>` va al final del elemento `worksheet`, después de
    # `pageSetup`, que es donde lo coloca el esquema de OOXML.
    entries[SHEET_PART] = sheet.replace(
        '</worksheet>', f'<drawing r:id="{rel_id}"/></worksheet>',
    ).encode('utf-8')

    entries['[Content_Types].xml'] = patch_content_types(
        entries['[Content_Types].xml'].decode('utf-8'),
    ).encode('utf-8')

    temporary = template.with_suffix('.xlsx.tmp')
    with zipfile.ZipFile(temporary, 'w', zipfile.ZIP_DEFLATED) as target:
        for name, payload in entries.items():
            original = infos.get(name)
            # Se conserva la fecha original de cada parte, pero NO su modo de
            # compresión por defecto: un ZipInfo nuevo nace como ZIP_STORED y
            # eso triplicaba el tamaño del archivo.
            info = zipfile.ZipInfo(
                name,
                date_time=original.date_time if original else (1980, 1, 1, 0, 0, 0),
            )
            info.compress_type = zipfile.ZIP_DEFLATED
            target.writestr(info, payload)
    temporary.replace(template)
    width, height = logo_size()
    print(f'  {template.name}: logo {width}x{height}px anclado en {ANCHOR_CELL}.')
    return True


def main():
    if not LOGO_PATH.exists():
        raise SystemExit(f'No existe el asset {LOGO_PATH}')
    for name in ('plantilla_compra.xlsx', 'plantilla_servicio.xlsx'):
        embed(TEMPLATE_DIR / name)
    return 0


if __name__ == '__main__':
    sys.exit(main())
