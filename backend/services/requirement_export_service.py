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

from models.requerimiento import TIPO_COMPRA

#: Raíz de plantillas dentro del repositorio. Se resuelve desde este archivo
#: para que el despliegue no dependa del directorio de trabajo ni de la máquina.
TEMPLATE_DIR = Path(__file__).resolve().parent.parent / 'templates_excel' / 'requirements'

PURCHASE_TEMPLATE = TEMPLATE_DIR / 'plantilla_compra.xlsx'
SERVICE_TEMPLATE = TEMPLATE_DIR / 'plantilla_servicio.xlsx'

#: Fila de encabezados y primera fila de datos, idénticas en ambas plantillas.
HEADER_ROW = 8
FIRST_DATA_ROW = 9
#: Filas ya formateadas en la plantilla (9..18).
TEMPLATE_ROWS = 10
#: Celda del «Nº» bajo el título, verificada en ambos archivos.
NUMBER_CELL = 'E4'

#: Mapping de columnas por tipo. Las columnas logísticas existen en el formato
#: pero todavía no forman parte del alcance del módulo, así que se dejan como
#: las define la plantilla: no se inventa información para rellenarlas.
PURCHASE_COLUMNS = {
    'orden': 'B',
    'numero': 'C',
    'fecha': 'D',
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
    'estatus': 'O',
}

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
    'estatus': 'L',
}

#: Etiqueta legible del estado dentro del Excel.
STATUS_LABELS = {
    'PENDIENTE': 'PENDIENTE',
    'EN_PROCESO': 'EN PROCESO',
    'ENTREGADO': 'ENTREGADO',
    'COMPLETADO': 'COMPLETADO',
}


class RequirementExportError(Exception):
    """La plantilla no está disponible o no puede leerse."""

    def __init__(self, message):
        super().__init__(message)
        self.message = message


class RequirementExportService:
    """Genera el XLSX de un requerimiento sobre su plantilla correspondiente."""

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
        return cls._to_stream(workbook), cls._filename(requerimiento)

    @classmethod
    def export_service(cls, requerimiento):
        workbook, sheet = cls._load(SERVICE_TEMPLATE)
        cls._write(sheet, requerimiento, SERVICE_COLUMNS, purchase=False)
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
        return workbook, workbook.active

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
        sheet[NUMBER_CELL] = requerimiento.numero

        detalles = list(requerimiento.detalles)
        all_columns = sorted(set(columns.values()))
        cls._ensure_rows(sheet, len(detalles), all_columns)

        ot_numero = requerimiento.ot_numero or ''
        solicitante = requerimiento.solicitante_nombre or (
            requerimiento.solicitante.nombre if requerimiento.solicitante else ''
        )

        for index, detalle in enumerate(detalles):
            row = FIRST_DATA_ROW + index
            sheet[f"{columns['orden']}{row}"] = index + 1
            sheet[f"{columns['numero']}{row}"] = requerimiento.numero
            # Se escribe un date real; el formato de la celda lo impone la
            # plantilla, que es la que manda sobre la presentación.
            sheet[f"{columns['fecha']}{row}"] = requerimiento.fecha
            sheet[f"{columns['ot']}{row}"] = ot_numero
            sheet[f"{columns['solicitante']}{row}"] = solicitante
            sheet[f"{columns['nombre']}{row}"] = detalle.nombre or ''
            if purchase:
                sheet[f"{columns['cantidad']}{row}"] = (
                    float(detalle.cantidad) if detalle.cantidad is not None else None
                )
                sheet[f"{columns['unidad']}{row}"] = detalle.unidad or ''
            else:
                sheet[f"{columns['descripcion']}{row}"] = detalle.descripcion or ''
            sheet[f"{columns['estatus']}{row}"] = STATUS_LABELS.get(
                detalle.estatus, detalle.estatus or '',
            )

        # Observaciones: la inspección de ambas plantillas confirmó que las
        # filas por debajo de la tabla están vacías y SIN formato, es decir que
        # no existe una zona destinada a observaciones. La implementación
        # anterior escribía en B21, encima del formato. Aquí no se escriben:
        # quedan registradas en TSM Core hasta que el formato defina un lugar.
