"""Exportación de Requerimientos a las plantillas Excel reales de TSM.

Las dos plantillas viven en `backend/templates_excel/requirements/` y son la
fuente de verdad del formato: este servicio inyecta datos sobre una copia en
memoria y nunca reescribe el archivo del repositorio.

Coordenadas verificadas con openpyxl sobre los XLSX reales, no heredadas del
código anterior:

  plantilla_compra.xlsx   hoja 'Req. Compras'   Nº en E4 (merge E4:F4)
  plantilla_servicio.xlsx hoja 'Req. Servicios' Nº en E4 (merge E4:F4)

Ambas: encabezados en la fila 8, datos desde la fila 9, con 10 filas
preformateadas (9-18).
"""

from copy import copy
from io import BytesIO
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.drawing.image import Image as ExcelImage
from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, OneCellAnchor
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.utils import column_index_from_string, get_column_letter
from openpyxl.utils.units import pixels_to_EMU

from models.requerimiento import TIPO_COMPRA

#: Raíz de plantillas dentro del repositorio. Se resuelve desde este archivo
#: para que el despliegue no dependa del directorio de trabajo ni de la máquina.
TEMPLATE_DIR = Path(__file__).resolve().parent.parent / 'templates_excel' / 'requirements'

PURCHASE_TEMPLATE = TEMPLATE_DIR / 'plantilla_compra.xlsx'
SERVICE_TEMPLATE = TEMPLATE_DIR / 'plantilla_servicio.xlsx'

#: Logotipo del encabezado. Vive dentro del repositorio, junto a las
#: plantillas, para que el contenedor lo lleve consigo: en runtime no existe
#: ninguna carpeta personal desde la que leerlo.
LOGO_PATH = TEMPLATE_DIR / 'tssm.png'
#: Ambas plantillas reservan el bloque combinado B2:C6 para el logotipo.
LOGO_ANCHOR = 'B2'
#: Sangría dentro de ese bloque para que no quede pegado al borde izquierdo.
#: El valor exacto de cada plantilla lo calcula `scripts/embed_requirement_logo`
#: sobre el ancho real del bloque; aquí basta una sangría equivalente para el
#: caso excepcional en que la plantilla llegue sin logotipo.
LOGO_LEFT_OFFSET_PX = 20
#: Alto en píxeles; el ancho se deriva de la proporción real del PNG para no
#: deformarlo. Ver `scripts/embed_requirement_logo.py`.
LOGO_HEIGHT_PX = 92

#: Fila de encabezados y primera fila de datos, idénticas en ambas plantillas.
HEADER_ROW = 8
FIRST_DATA_ROW = 9
#: Filas ya formateadas en la plantilla (9..18).
TEMPLATE_ROWS = 10
#: Celda del «Nº» bajo el título, verificada en ambos archivos.
NUMBER_CELL = 'E4'

#: La nota se imprime dos filas por debajo de la tabla, con la
#: etiqueta del formato. Antes se llamaba «observaciones» en la interfaz;
#: el dato es el mismo, sólo cambió cómo se llama en el papel y en pantalla.
NOTE_ROW_GAP = 2
NOTE_LABEL = 'NOTA:'

#: Mapping de columnas por tipo. Las columnas logísticas existen en el formato
#: pero todavía no forman parte del alcance del módulo, así que se dejan como
#: las define la plantilla: no se inventa información para rellenarlas.
PURCHASE_COLUMNS = {
    'orden': 'B',
    'numero': 'C',
    'fecha': 'D',
    # La columna E se titula «OT / CC» en la propia plantilla: el formato ya
    # contemplaba la imputación a centro de costo, así que el código va ahí y
    # no se inventa una ubicación nueva.
    'ot': 'E',
    'solicitante': 'F',
    # G  = COD                  (fuera de alcance)
    'nombre': 'H',
    'cantidad': 'I',
    'unidad': 'J',
    # K  = FECHA DE ATENCION    (fuera de alcance)
    # L  = LOGISTICO            (fuera de alcance)
    # M  = ATENCIÓN POR STOCK   (fuera de alcance)
    # N  = COMPRA               (fuera de alcance)
}

#: Columna «STATUS» de cada plantilla. Es la última de la tabla en las dos y se
#: elimina del archivo generado: el estado se consulta en TSM Core y en el papel
#: sólo repetía «PENDIENTE» en cada línea.
PURCHASE_STATUS_COLUMN = 'O'
SERVICE_STATUS_COLUMN = 'L'

SERVICE_COLUMNS = {
    'orden': 'B',
    'numero': 'C',
    'fecha': 'D',
    'ot': 'E',
    'solicitante': 'F',
    # G  = COD                  (fuera de alcance)
    'nombre': 'H',
    'descripcion': 'I',
    # J  = FECHA DE ATENCION    (fuera de alcance)
    # K  = LOGISTICO            (fuera de alcance)
}


class RequirementExportError(Exception):
    """La plantilla no está disponible o no puede leerse."""

    def __init__(self, message):
        super().__init__(message)
        self.message = message


class RequirementExportService:
    """Genera el XLSX de un requerimiento sobre su plantilla correspondiente."""

    @staticmethod
    def _text_cell(sheet, address, value):
        cell = sheet[address]
        cell.value = str(value or '')
        # openpyxl otherwise interprets a user-entered leading '=' as a
        # formula. Keep the exact text and the existing template formatting.
        cell.data_type = 's'

    @classmethod
    def export(cls, requerimiento):
        """Devuelve `(BytesIO, filename)` para el requerimiento indicado."""
        if requerimiento.tipo == TIPO_COMPRA:
            return cls.export_purchase(requerimiento)
        return cls.export_service(requerimiento)

    # ------------------------------------------------------------ públicos

    @classmethod
    def export_purchase(cls, requerimiento):
        workbook, sheet = cls._load(PURCHASE_TEMPLATE)
        cls._write(sheet, requerimiento, PURCHASE_COLUMNS, purchase=True)
        cls._drop_status_column(sheet, PURCHASE_STATUS_COLUMN)
        return cls._to_stream(workbook), cls._filename(requerimiento)

    @classmethod
    def export_service(cls, requerimiento):
        workbook, sheet = cls._load(SERVICE_TEMPLATE)
        cls._write(sheet, requerimiento, SERVICE_COLUMNS, purchase=False)
        cls._drop_status_column(sheet, SERVICE_STATUS_COLUMN)
        return cls._to_stream(workbook), cls._filename(requerimiento)

    # ------------------------------------------------------------ privados

    @staticmethod
    def _filename(requerimiento):
        # Se conserva la nomenclatura histórica REQ_<numero>.xlsx. El tipo no
        # se añade al nombre porque el número ya identifica el documento de
        # forma única y el formato deja claro de cuál se trata al abrirlo.
        safe = ''.join(
            character for character in str(requerimiento.numero)
            if character.isalnum() or character in ('-', '_')
        ) or 'SIN_NUMERO'
        return f'REQ_{safe}.xlsx'

    @staticmethod
    def _load(path):
        if not path.exists():
            raise RequirementExportError(
                'La plantilla de Excel no está disponible en el servidor.'
            )
        try:
            workbook = load_workbook(path)
        except Exception:
            raise RequirementExportError(
                'La plantilla de Excel no pudo abrirse.'
            )
        sheet = workbook.active
        RequirementExportService._ensure_logo(sheet)
        return workbook, sheet

    @staticmethod
    def _ensure_logo(sheet):
        """Garantiza que el archivo generado lleve el logotipo.

        Las plantillas ya lo traen incrustado y openpyxl lo conserva al
        cargarlas y guardarlas, así que en el camino normal esto no hace nada.
        Se mantiene para que la exportación no dependa del estado de la
        plantilla: si alguien la reemplaza por una sin logo, el documento
        emitido sigue saliendo con él.
        """
        if sheet._images or not LOGO_PATH.exists():
            return
        image = ExcelImage(LOGO_PATH)
        image.width = round(LOGO_HEIGHT_PX * image.width / image.height)
        image.height = LOGO_HEIGHT_PX
        image.anchor = OneCellAnchor(
            _from=AnchorMarker(
                col=column_index_from_string(LOGO_ANCHOR[0]) - 1,
                colOff=pixels_to_EMU(LOGO_LEFT_OFFSET_PX),
                row=int(LOGO_ANCHOR[1:]) - 1,
                rowOff=0,
            ),
            ext=XDRPositiveSize2D(
                pixels_to_EMU(image.width), pixels_to_EMU(image.height),
            ),
        )
        sheet.add_image(image)

    @staticmethod
    def _to_stream(workbook):
        stream = BytesIO()
        workbook.save(stream)
        stream.seek(0)
        return stream

    @staticmethod
    def _clone_row_style(sheet, source_row, target_row, columns):
        """Copia estilo celda a celda desde la fila plantilla.

        `insert_rows` crea filas sin formato: sin esto, el ítem 11 en adelante
        saldría sin bordes ni alineación y el formato impreso se rompería.
        """
        for column in columns:
            source = sheet[f'{column}{source_row}']
            target = sheet[f'{column}{target_row}']
            target._style = copy(source._style)
        source_height = sheet.row_dimensions[source_row].height
        if source_height is not None:
            sheet.row_dimensions[target_row].height = source_height

    @staticmethod
    def _table_columns(sheet):
        """Columnas que ocupa la tabla, leídas de su propia fila de títulos.

        La tabla es más ancha que los datos que TSM Core escribe: COD, las
        columnas logísticas y STATUS existen en el formato aunque el módulo no
        las rellene. Clonar sólo las columnas escritas dejaba esas otras sin
        bordes a partir del ítem 11, y la tabla se veía partida por la mitad.
        """
        used = [
            cell.column for cell in sheet[HEADER_ROW]
            if cell.value is not None or cell.border.left.style
        ]
        if not used:
            return []
        return [
            get_column_letter(index)
            for index in range(min(used), max(used) + 1)
        ]

    @classmethod
    def _ensure_rows(cls, sheet, needed, columns):
        """Amplía la tabla más allá de las 10 filas preformateadas.

        Se insertan filas justo antes de la última fila de la plantilla y se
        les clona su estilo, de modo que bordes, fuentes, alineación, formato
        numérico y altura se conservan. Con 10 ítems o menos no se toca nada y
        el archivo conserva su aspecto original.
        """
        if needed <= TEMPLATE_ROWS:
            return
        extra = needed - TEMPLATE_ROWS
        last_template_row = FIRST_DATA_ROW + TEMPLATE_ROWS - 1
        sheet.insert_rows(last_template_row + 1, amount=extra)
        for offset in range(extra):
            cls._clone_row_style(
                sheet, last_template_row, last_template_row + 1 + offset, columns,
            )
        cls._extend_print_area(sheet, extra)

    @staticmethod
    def _drop_status_column(sheet, column_letter):
        """Elimina la columna «STATUS» del archivo generado.

        Es la última columna de la tabla en las dos plantillas, así que
        quitarla no desplaza ningún dato ni parte ninguna celda combinada (las
        tres que existen quedan a su izquierda). La plantilla del repositorio
        no se toca: esto ocurre sobre la copia en memoria.
        """
        index = column_index_from_string(column_letter)
        sheet.delete_cols(index)
        RequirementExportService._shrink_print_area(sheet, column_letter)

    @staticmethod
    def _shrink_print_area(sheet, removed_column):
        """Recorta el área de impresión si terminaba en la columna eliminada."""
        area = sheet.print_area
        if not area:
            return
        reference = area[0] if isinstance(area, (list, tuple)) else area
        if '!' in reference:
            _, reference = reference.split('!', 1)
        try:
            start, end = reference.replace('$', '').split(':')
            end_column = ''.join(ch for ch in end if ch.isalpha())
            end_row = ''.join(ch for ch in end if ch.isdigit())
        except (ValueError, IndexError):
            return
        removed = column_index_from_string(removed_column)
        last = column_index_from_string(end_column)
        if last < removed:
            return
        sheet.print_area = f'{start}:{get_column_letter(last - 1)}{end_row}'

    @staticmethod
    def _extend_print_area(sheet, extra_rows):
        """Mantiene el área de impresión cubriendo las filas añadidas."""
        area = sheet.print_area
        if not area:
            return
        reference = area[0] if isinstance(area, (list, tuple)) else area
        if '!' in reference:
            _, reference = reference.split('!', 1)
        try:
            start, end = reference.replace('$', '').split(':')
            end_column = ''.join(ch for ch in end if ch.isalpha())
            end_row = int(''.join(ch for ch in end if ch.isdigit()))
        except (ValueError, IndexError):
            return
        sheet.print_area = f'{start}:{end_column}{end_row + extra_rows}'

    @classmethod
    def _write(cls, sheet, requerimiento, columns, *, purchase):
        # Número del requerimiento, bajo el título.
        cls._text_cell(sheet, NUMBER_CELL, requerimiento.numero)

        detalles = list(requerimiento.detalles)
        cls._ensure_rows(sheet, len(detalles), cls._table_columns(sheet))

        # «OT / CC»: se imprime el código imputado, sea OT o centro de costo.
        # El área del centro de costo NO se añade aquí: la celda es estrecha
        # (≈14 caracteres) y la plantilla no tiene una columna para el área,
        # así que meterla desbordaría el formato impreso.
        referencia = requerimiento.referencia_codigo or ''
        solicitante = requerimiento.solicitante_nombre or (
            requerimiento.solicitante.nombre if requerimiento.solicitante else ''
        )

        for index, detalle in enumerate(detalles):
            row = FIRST_DATA_ROW + index
            sheet[f"{columns['orden']}{row}"] = index + 1
            cls._text_cell(sheet, f"{columns['numero']}{row}", requerimiento.numero)
            # Se escribe un date real; el formato de la celda lo impone la
            # plantilla, que es la que manda sobre la presentación.
            sheet[f"{columns['fecha']}{row}"] = requerimiento.fecha
            cls._text_cell(sheet, f"{columns['ot']}{row}", referencia)
            cls._text_cell(sheet, f"{columns['solicitante']}{row}", solicitante)
            cls._text_cell(sheet, f"{columns['nombre']}{row}", detalle.nombre)
            if purchase:
                sheet[f"{columns['cantidad']}{row}"] = (
                    float(detalle.cantidad) if detalle.cantidad is not None else None
                )
                cls._text_cell(sheet, f"{columns['unidad']}{row}", detalle.unidad)
            else:
                cls._text_cell(sheet, f"{columns['descripcion']}{row}", detalle.descripcion)

        cls._write_note(sheet, requerimiento, len(detalles))

    @classmethod
    def _write_note(cls, sheet, requerimiento, item_count):
        """Escribe la nota del requerimiento debajo de la tabla.

        Va en la primera columna de la tabla, dos filas por debajo de donde
        ésta termina —que es la última fila preformateada o el último ítem, lo
        que quede más abajo—, separada de ella para que no parezca una línea
        más. Se escribe siempre la etiqueta: en el papel es un campo del
        formato, esté o no relleno.
        """
        columns = cls._table_columns(sheet)
        if not columns:
            return
        last_table_row = FIRST_DATA_ROW + max(item_count, TEMPLATE_ROWS) - 1
        row = last_table_row + NOTE_ROW_GAP
        texto = (requerimiento.observaciones or '').strip()
        sheet[f'{columns[0]}{row}'] = f'{NOTE_LABEL} {texto}'.rstrip()
        cls._include_row_in_print_area(sheet, row)

    @staticmethod
    def _include_row_in_print_area(sheet, row):
        """Amplía el área de impresión si la fila indicada queda fuera."""
        area = sheet.print_area
        if not area:
            return
        reference = area[0] if isinstance(area, (list, tuple)) else area
        if '!' in reference:
            _, reference = reference.split('!', 1)
        try:
            start, end = reference.replace('$', '').split(':')
            end_column = ''.join(ch for ch in end if ch.isalpha())
            end_row = int(''.join(ch for ch in end if ch.isdigit()))
        except (ValueError, IndexError):
            return
        if end_row >= row:
            return
        sheet.print_area = f'{start}:{end_column}{row}'
