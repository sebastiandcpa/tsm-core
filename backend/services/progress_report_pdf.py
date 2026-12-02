"""Informe general de avance (TSM-PR-FOR-01) como PDF descargable.

Reproduce el formato aprobado que usa Producción para informar el avance de un lote:
encabezado con logo, título y código; A. Datos generales; B. Avance general por
cantidad y por peso con sus cinco estados; C. Avance por código (18 filas en la
primera hoja y 23 en las siguientes); total de fabricación y leyenda de estados; pie
con la razón social y «página X de Y». Todo sale del control de avance: no se edita.
"""
import base64
import io

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as pdf_canvas
from reportlab.platypus import BaseDocTemplate, Flowable, Frame, PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle
from utils.plant_time import plant_day

DOCUMENT_CODE = 'TSM-PR-FOR-01'
DOCUMENT_VERSION = '01'
DOCUMENT_DATE = '26/05/2026'
COMPANY = 'TOP SOLUTION METAL S.A.C.'
PLANT = 'Planta · Urb. Fundo, Av. Chacra Cerro MZ c, Comas 15316'

NAVY = colors.HexColor('#0a2c57')
TITLE = colors.HexColor('#0d2f63')
INK = colors.HexColor('#1b2b3c')
MUTED = colors.HexColor('#6b7f95')
LINE = colors.HexColor('#a9bfd6')
LABEL_BG = colors.HexColor('#dce8f3')
VALUE_BG = colors.HexColor('#f0f5fa')
ZEBRA = colors.HexColor('#f2f6fa')
RED_STRIPE = colors.HexColor('#d92027')

GROUPS = (  # nombre, color de barra, color del rótulo
    ('pending', 'Pendiente', colors.HexColor('#d03a3a')),
    ('fabrication', 'Fabricación', colors.HexColor('#2563c9')),
    ('ready', 'Listo', colors.HexColor('#d4a017')),
    ('galvanized', 'Galvanizado', colors.HexColor('#8a4fbf')),
    ('complete', 'Completo', colors.HexColor('#13896b')),
)
SHEET = (('enabled', 'HAB.'), ('process', 'PROC.'), ('pending', 'PEND.'), ('ready', 'LISTO'), ('galvanized', 'GALV.'), ('complete', 'COMP.'))
CELL_TINT = {
    'enabled': colors.HexColor('#e3f1f1'), 'process': colors.HexColor('#e5eefa'), 'pending': colors.HexColor('#fbe6e6'),
    'ready': colors.HexColor('#fff3d1'), 'galvanized': colors.HexColor('#efe5f8'), 'complete': colors.HexColor('#e1f3ec'),
}
LEGEND = (
    ('Pendiente', colors.HexColor('#d03a3a'), 'Material que aún no se ha habilitado o que no está disponible.'),
    ('Habilitado', colors.HexColor('#4a9a9e'), 'Material habilitado en tronzadora o cizalla.'),
    ('En proceso', colors.HexColor('#2563c9'), 'Material en trazado, perforación, armado, soldadura, codificación o limpieza.'),
    ('Listo', colors.HexColor('#d4a017'), 'Fabricado en fierro negro, pendiente de enviar a galvanizado.'),
    ('Galvanizado', colors.HexColor('#8a4fbf'), 'Elementos enviados a galvanizar, pendientes de retorno.'),
    ('Completo', colors.HexColor('#13896b'), 'Elementos que regresaron del galvanizado o terminados sin requerir ese proceso.'),
)

PAGE_W, PAGE_H = A4
MARGIN = 16
CONTENT_W = PAGE_W - 2 * MARGIN
HEADER_H = 55
FIRST_PAGE_ROWS = 18
NEXT_PAGE_ROWS = 23


def number(value, decimals=0):
    """1469 → «1 469,0» (separador de miles fino y coma decimal, como el formato)."""
    text = f'{float(value or 0):,.{decimals}f}'
    return text.replace(',', ' ').replace('.', ',')


def percent(value):
    return f'{number(value, 2)} %'


def _style(name, size, *, bold=False, color=INK, align=TA_CENTER, leading=None):
    return ParagraphStyle(name, fontName='Helvetica-Bold' if bold else 'Helvetica', fontSize=size,
                          leading=leading or size * 1.2, textColor=color, alignment=align)


CELL = _style('cell', 6.9)
CELL_BOLD = _style('cell_bold', 6.9, bold=True)
HEAD = _style('head', 7.4, bold=True, color=TITLE)


class SectionBand(Flowable):
    """Franja azul con el título de la sección (A., B., C.)."""

    def __init__(self, text):
        super().__init__()
        self.text = text

    def wrap(self, available_width, available_height):
        return CONTENT_W, 17

    def draw(self):
        self.canv.setFillColor(NAVY)
        self.canv.rect(0, 0, CONTENT_W, 17, stroke=0, fill=1)
        self.canv.setFillColor(colors.white)
        self.canv.setFont('Helvetica-Bold', 9.2)
        self.canv.drawString(7, 5.2, self.text)


class ProgressBlock(Flowable):
    """«Por cantidad de elementos» / «Por peso de fabricación»: barra por estados y leyenda."""

    HEIGHT = 64

    def __init__(self, title, total_label, groups, metric):
        super().__init__()
        self.title, self.total_label, self.groups, self.metric = title, total_label, groups, metric

    def wrap(self, available_width, available_height):
        return CONTENT_W, self.HEIGHT

    def draw(self):
        c = self.canv
        top = self.HEIGHT
        c.setFillColor(INK)
        c.setFont('Helvetica-Bold', 8.4)
        c.drawString(8, top - 10, self.title)
        c.drawRightString(CONTENT_W - 8, top - 10, self.total_label)
        bar_x, bar_w, bar_y, bar_h = 8, CONTENT_W - 16, top - 26, 10.5
        x = bar_x
        for key, _label, color in GROUPS:
            share = (self.groups[key][f'{self.metric}_percent'] or 0) / 100
            width = bar_w * share
            if width <= 0:
                continue
            c.setFillColor(color)
            c.rect(x, bar_y, width, bar_h, stroke=0, fill=1)
            if width > 34:
                c.setFillColor(INK if key == 'ready' else colors.white)
                c.setFont('Helvetica-Bold', 6.6)
                c.drawCentredString(x + width / 2, bar_y + 3.2, percent(share * 100))
            x += width
        column = bar_w / 5
        for index, (key, label, color) in enumerate(GROUPS):
            cx = bar_x + column * index + column / 2 - 30
            c.setFillColor(color)
            c.circle(cx - 6, top - 40.5, 1.9, stroke=0, fill=1)
            c.setFont('Helvetica-Bold', 6.9)
            c.drawString(cx, top - 43, label)
            group = self.groups[key]
            amount = f"{number(group['quantity'])} und." if self.metric == 'quantity' else f"{number(group['weight'] or 0, 1)} kg"
            c.setFillColor(INK)
            c.setFont('Helvetica-Bold', 6.9)
            c.drawString(cx, top - 55, f"{amount} | {percent(group[f'{self.metric}_percent'] or 0)}")
        c.setStrokeColor(LINE)
        c.setLineWidth(0.6)
        c.line(0, 1, CONTENT_W, 1)


def _logo_reader(logo_base64):
    data = str(logo_base64 or '')
    if not data:
        return None
    if data.startswith('data:'):
        data = data.split(',', 1)[1]
    try:
        return ImageReader(io.BytesIO(base64.b64decode(data)))
    except Exception:
        return None


class _NumberedCanvas(pdf_canvas.Canvas):
    """Dibuja el encabezado y el pie en cada hoja, con «X de Y» al final."""

    def __init__(self, *args, document_info=None, **kwargs):
        super().__init__(*args, **kwargs)
        self._pages = []
        self._info = document_info

    def showPage(self):
        self._pages.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._pages)
        for state in self._pages:
            self.__dict__.update(state)
            self._decorate(total)
            super().showPage()
        super().save()

    def _decorate(self, total):
        info = self._info
        top = PAGE_H - 12
        # Encabezado: logo | título | código, versión y fecha.
        self.setStrokeColor(NAVY)
        self.setLineWidth(0.9)
        self.rect(MARGIN, top - HEADER_H, CONTENT_W, HEADER_H, stroke=1, fill=0)
        self.setLineWidth(0.6)
        self.line(MARGIN + 101, top - HEADER_H, MARGIN + 101, top)
        self.line(MARGIN + CONTENT_W - 104, top - HEADER_H, MARGIN + CONTENT_W - 104, top)
        if info['logo'] is not None:
            self.drawImage(info['logo'], MARGIN + 8, top - HEADER_H + 7, width=85, height=HEADER_H - 14,
                           preserveAspectRatio=True, anchor='c', mask='auto')
        self.setFillColor(TITLE)
        self.setFont('Helvetica-Bold', 14.5)
        self.drawCentredString(MARGIN + 101 + (CONTENT_W - 205) / 2, top - HEADER_H / 2 - 5, 'INFORME GENERAL DE AVANCE')
        self.setFillColor(INK)
        self.setFont('Helvetica-Bold', 7.2)
        x = MARGIN + CONTENT_W - 98
        for offset, text in ((15, f'CÓDIGO: {DOCUMENT_CODE}'), (27.5, f'VERSIÓN: {DOCUMENT_VERSION}'), (40, f'FECHA: {DOCUMENT_DATE}')):
            self.drawString(x, top - offset, text)
        # Pie: razón social, planta y referencia del informe; franja azul y roja.
        self.setFillColor(NAVY)
        self.setFont('Helvetica-Bold', 8.6)
        self.drawString(MARGIN, 20, COMPANY)
        self.setFillColor(MUTED)
        self.setFont('Helvetica', 6.3)
        self.drawRightString(MARGIN + CONTENT_W, 29, PLANT)
        self.drawRightString(MARGIN + CONTENT_W, 19.5, f"{info['reference']} · {self._pageNumber} de {total}")
        self.setFillColor(NAVY)
        self.rect(MARGIN, 9, CONTENT_W * 0.7, 2.2, stroke=0, fill=1)
        self.setFillColor(RED_STRIPE)
        self.rect(MARGIN + CONTENT_W * 0.7, 9, CONTENT_W * 0.3, 2.2, stroke=0, fill=1)


def _data_table(client, order, scope):
    rows = [[Paragraph('CLIENTE', _style('l', 8, color=INK, align=0)), Paragraph(f'<b>{client}</b>', _style('v', 8, align=0)),
             Paragraph('ORDEN (OT)', _style('l', 8, color=INK, align=0)), Paragraph(f'<b>{order}</b>', _style('v', 8, align=0))],
            [Paragraph('PROCESO', _style('l', 8, color=INK, align=0)), Paragraph('<b>FABRICACIÓN</b>', _style('v', 8, align=0)),
             Paragraph('ALCANCE', _style('l', 8, color=INK, align=0)), Paragraph(f'<b>{scope}</b>', _style('v', 8, align=0))]]
    table = Table(rows, colWidths=[76, 254, 69, CONTENT_W - 399], rowHeights=20)
    table.setStyle(TableStyle([
        ('GRID', (0, 0), (-1, -1), 0.6, LINE), ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('BACKGROUND', (0, 0), (0, -1), LABEL_BG), ('BACKGROUND', (2, 0), (2, -1), LABEL_BG),
        ('BACKGROUND', (1, 0), (1, -1), VALUE_BG), ('BACKGROUND', (3, 0), (3, -1), VALUE_BG),
        ('LEFTPADDING', (0, 0), (-1, -1), 7),
    ]))
    return table


CODE_WIDTHS = [18, 44, 63, 69, 92, 29, 39, 34, 34, 34, 34, 37, 36]


def _escape(text):
    return str(text or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def _code_table(rows, start, total=None):
    header = [Paragraph(text, HEAD) for text in ('N°', 'Código', 'Descripción', 'Ubicación', 'Perfil [mm]', 'Cant.', 'Peso [kg]')] \
        + [Paragraph(label, HEAD) for _key, label in SHEET]
    body, styles = [header], []
    for offset, row in enumerate(rows):
        r = len(body)
        cells = [Paragraph(str(start + offset), CELL), Paragraph(_escape(row['code']), CELL), Paragraph(_escape(row['description']), CELL),
                 Paragraph(_escape(row.get('location')), CELL), Paragraph(_escape(row.get('profile')), CELL),
                 Paragraph(number(row['quantity']), CELL),
                 Paragraph(number(float(row['weight']), 1) if row.get('weight') is not None else '—', CELL)]
        for index, (key, _label) in enumerate(SHEET):
            value = row['counts'].get(key) or 0
            cells.append(Paragraph(number(value) if value else '', CELL))
            if value:
                styles.append(('BACKGROUND', (7 + index, r), (7 + index, r), CELL_TINT[key]))
        body.append(cells)
        if offset % 2 == 0:
            styles.insert(0, ('BACKGROUND', (0, r), (-1, r), ZEBRA))
    if total is not None:
        r = len(body)
        body.append([Paragraph('<b>TOTAL FABRICACIÓN</b>', _style('t', 8.2, bold=True, color=TITLE)), '', '', '', '',
                     Paragraph(number(total['quantity']), CELL_BOLD),
                     Paragraph(number(total['weight'] or 0, 1) if total['weight'] is not None else '—', CELL_BOLD)]
                    + [Paragraph(number(total['states'][key]['quantity']), CELL_BOLD) for key, _label in SHEET])
        styles += [('SPAN', (0, r), (4, r)), ('BACKGROUND', (0, r), (-1, r), LABEL_BG)]
    table = Table(body, colWidths=[w * CONTENT_W / sum(CODE_WIDTHS) for w in CODE_WIDTHS],
                  rowHeights=[18] + [24] * len(rows) + ([23] if total is not None else []))
    table.setStyle(TableStyle([
        ('GRID', (0, 0), (-1, -1), 0.5, LINE), ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('BACKGROUND', (0, 0), (-1, 0), LABEL_BG),
        ('LINEAFTER', (6, 0), (6, -1), 1.1, INK),
        ('LEFTPADDING', (0, 0), (-1, -1), 2), ('RIGHTPADDING', (0, 0), (-1, -1), 2),
        *styles,
    ]))
    return table


def _legend():
    title = Paragraph('<b>LEYENDA DE ESTADOS</b>', _style('lt', 10, bold=True, color=TITLE, align=0))
    rows = [[Paragraph(f'<font color="{color.hexval().replace("0x", "#")}">●</font>', _style('d', 9, align=0)),
             Paragraph(f'<b>{name}</b>', _style('n', 7.8, color=TITLE, align=0)),
             Paragraph(text, _style('x', 7.8, align=0))] for name, color, text in LEGEND]
    table = Table(rows, colWidths=[14, 78, CONTENT_W - 92], rowHeights=13)
    table.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('LEFTPADDING', (0, 0), (-1, -1), 2)]))
    return [Spacer(1, 12), title, Spacer(1, 6), table]


def build_progress_report_pdf(data, *, order_number, client, logo_base64=None, report_date=None):
    """El PDF del informe general de avance de un lote, a partir de ``packing_progress_service.read``."""
    summary = data['summary']
    rows = [row for row in data['rows'] if row.get('included')]
    scope = str(data.get('packing_name') or '').strip()
    when = (report_date or plant_day()).strftime('%d/%m/%Y') if not isinstance(report_date, str) else report_date
    info = dict(logo=_logo_reader(logo_base64), reference=f'OT {order_number} · {scope} · {when}')
    buffer = io.BytesIO()
    doc = BaseDocTemplate(buffer, pagesize=A4, leftMargin=MARGIN, rightMargin=MARGIN, topMargin=12 + HEADER_H + 10, bottomMargin=40,
                          title=f'Informe general de avance · OT {order_number}', author=COMPANY, subject=scope)
    frame = Frame(MARGIN, 40, CONTENT_W, PAGE_H - (12 + HEADER_H + 10) - 40, id='body', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate(id='informe', frames=[frame])])

    story = [SectionBand('A. DATOS GENERALES DEL PROYECTO'), Spacer(1, 6), _data_table(_escape(client or '—'), _escape(order_number), _escape(scope.upper())),
             Spacer(1, 9), SectionBand('B. AVANCE GENERAL'),
             ProgressBlock('Por cantidad de elementos', f"{number(summary['quantity'])} und.", summary['groups'], 'quantity')]
    if summary.get('weight') is not None:
        story.append(ProgressBlock('Por peso de fabricación', f"{number(summary['weight'], 1)} kg", summary['groups'], 'weight'))
    story += [Spacer(1, 22), SectionBand('C. AVANCE POR CÓDIGO'), Spacer(1, 6)]
    chunks = [rows[:FIRST_PAGE_ROWS]] + [rows[i:i + NEXT_PAGE_ROWS] for i in range(FIRST_PAGE_ROWS, len(rows), NEXT_PAGE_ROWS)]
    start = 1
    for index, chunk in enumerate(chunks):
        last = index == len(chunks) - 1
        if index:
            story += [PageBreak(), SectionBand('C. AVANCE POR CÓDIGO - CONTINUACIÓN'), Spacer(1, 6)]
        story.append(_code_table(chunk, start, summary if last else None))
        start += len(chunk)
    story += _legend()
    doc.build(story, canvasmaker=lambda *args, **kwargs: _NumberedCanvas(*args, document_info=info, **kwargs))
    return buffer.getvalue()


def report_filename(order_number):
    return f"Informe_Avance_OT_{str(order_number).replace('-', '_')}.pdf"
