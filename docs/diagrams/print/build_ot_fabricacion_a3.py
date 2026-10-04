from pathlib import Path
import json
import math
import subprocess

from PIL import Image
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, Color, white
from reportlab.lib.pagesizes import A3, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from pypdf import PdfReader


ROOT = next(p for p in Path(__file__).resolve().parents if (p / "backend").is_dir() and (p / "frontend").is_dir())
OUT = ROOT / "output" / "pdf"
OUT.mkdir(parents=True, exist_ok=True)
PDF = OUT / "flujo_ot_fabricacion_tareo_A3.pdf"
PNG = OUT / "flujo_ot_fabricacion_tareo_A3.png"
TMP = ROOT / "tmp" / "pdfs"
TMP.mkdir(parents=True, exist_ok=True)
POPLER = Path(r"C:\Users\Usuario\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\poppler\Library\bin")

for name, file in [("Arial", "arial.ttf"), ("ArialB", "arialbd.ttf"), ("ArialI", "ariali.ttf")]:
    pdfmetrics.registerFont(TTFont(name, str(Path(r"C:\Windows\Fonts") / file)))

W, H = landscape(A3)
C = canvas.Canvas(str(PDF), pagesize=(W, H), pageCompression=1)
C.setTitle("Flujo de OT a fin de fabricación con tareo diario - A3")
C.setAuthor("TSM - Flujo para revisión")
C.setSubject("Acuerdos de alcance y PL por lote, propuesta de tareo y reglas actuales de fabricación y cierre")

INK = HexColor("#172C3B")
MUTED = HexColor("#536473")
LINE = HexColor("#536877")
EDGE = HexColor("#BDCBD4")
PANEL = HexColor("#F7F9FA")
AGREED = HexColor("#157254")
PROPOSED = HexColor("#235AA5")
CURRENT = HexColor("#995B15")
TAG_COLOR = {"A": AGREED, "P": PROPOSED, "V": CURRENT}
TAG_FILL = {"A": HexColor("#EAF5EF"), "P": HexColor("#EDF3FC"), "V": HexColor("#FFF4E5")}
FONT = 9.35
LEAD = 11.15
TEXT_BOUNDS = []
NODES = {}


def step_label(number):
    number = int(number)
    return f"{number - 1 if number >= 6 else number:02d}"


def text(x, top, s, size=FONT, font="Arial", color=INK, align="left"):
    C.setFont(font, size)
    C.setFillColor(color)
    y = H - top - size * 0.83
    if align == "center":
        C.drawCentredString(x, y, s)
    elif align == "right":
        C.drawRightString(x, y, s)
    else:
        C.drawString(x, y, s)


def wrap(s, width, font="Arial", size=FONT):
    lines = []
    for para in s.split("\n"):
        words = para.split()
        if not words:
            lines.append("")
            continue
        line = ""
        for word in words:
            candidate = f"{line} {word}".strip()
            if pdfmetrics.stringWidth(candidate, font, size) <= width:
                line = candidate
            else:
                if not line:
                    raise ValueError(f"Word cannot fit: {word}")
                lines.append(line)
                line = word
        lines.append(line)
    return lines


def paragraph(x, top, s, width, size=FONT, lead=LEAD, font="Arial", color=INK, align="left"):
    lines = wrap(s, width, font, size)
    for i, line in enumerate(lines):
        tx = x + width / 2 if align == "center" else x
        text(tx, top + i * lead, line, size, font, color, align)
    return len(lines) * lead


def rect(x, top, w, h, fill=white, stroke=EDGE, radius=6, lw=0.8):
    C.setFillColor(fill)
    C.setStrokeColor(stroke)
    C.setLineWidth(lw)
    C.roundRect(x, H - top - h, w, h, radius, stroke=1, fill=1)


def arrow(points, color=LINE, dashed=False, width=0.9, tip=4):
    C.setStrokeColor(color)
    C.setFillColor(color)
    C.setLineWidth(width)
    C.setDash(3, 2) if dashed else C.setDash()
    p = C.beginPath()
    p.moveTo(points[0][0], H - points[0][1])
    for x, y in points[1:]:
        p.lineTo(x, H - y)
    C.drawPath(p)
    C.setDash()
    x0, y0 = points[-2]
    x1, y1 = points[-1]
    dx, dy = x1 - x0, y1 - y0
    length = math.hypot(dx, dy)
    if not length:
        return
    ux, uy = dx / length, dy / length
    p = C.beginPath()
    p.moveTo(x1, H - y1)
    p.lineTo(x1 - ux * tip - uy * tip * 0.45, H - (y1 - uy * tip + ux * tip * 0.45))
    p.lineTo(x1 - ux * tip + uy * tip * 0.45, H - (y1 - uy * tip - ux * tip * 0.45))
    p.close()
    C.drawPath(p, stroke=0, fill=1)


def connector(x, top, label, radius=10, color=LINE):
    C.setStrokeColor(color)
    C.setFillColor(white)
    C.setLineWidth(0.85)
    C.circle(x, H - top, radius, stroke=1, fill=1)
    display = step_label(label) if str(label).isdigit() else str(label)
    text(x, top - 4.15, display, 8.7, "ArialB", color, "center")


def box(number, title, body, x, top, w, tag="A", min_h=0, final=False):
    tl = wrap(title, w - 48, "ArialB", 10.15)
    bl = wrap(body, w - 16, "Arial", FONT) if body else []
    h = max(min_h, 10 + len(tl) * 11.5 + (4 if bl else 0) + len(bl) * LEAD + 3)
    rect(x, top, w, h, TAG_FILL[tag] if final else white, TAG_COLOR[tag] if final else EDGE)
    text(x + 8, top + 8, step_label(number), 9.5, "ArialB", TAG_COLOR[tag])
    for i, s in enumerate(tl):
        text(x + 29, top + 8 + i * 11.5, s, 10.15, "ArialB")
    rect(x + w - 19, top + 7, 12, 13, TAG_FILL[tag], TAG_COLOR[tag], 2, 0.5)
    text(x + w - 13, top + 9.2, tag, 8.15, "ArialB", TAG_COLOR[tag], "center")
    y = top + 10 + len(tl) * 11.5 + 4
    for s in bl:
        text(x + 8, y, s)
        y += LEAD
    assert y <= top + h - 6 + LEAD, (number, "overflow")
    TEXT_BOUNDS.append({"step": number, "top": top, "height": h, "font": FONT})
    NODES[number] = {"x": x, "top": top, "w": w, "h": h}
    return h


def decision(label, cx, top, w=158, h=51, back=None, back_label="NO", down_label="SÍ"):
    # Dedicated right-side numbered connector makes return branches unambiguous.
    C.setFillColor(HexColor("#F2F5F7"))
    C.setStrokeColor(LINE)
    C.setLineWidth(0.85)
    p = C.beginPath()
    p.moveTo(cx, H - top)
    p.lineTo(cx + w / 2, H - top - h / 2)
    p.lineTo(cx, H - top - h)
    p.lineTo(cx - w / 2, H - top - h / 2)
    p.close()
    C.drawPath(p, fill=1, stroke=1)
    ls = wrap(label, w * 0.74, "ArialB", 9.15)
    assert len(ls) <= 3, (label, ls)
    tt = top + h / 2 - len(ls) * 10.5 / 2
    for i, s in enumerate(ls):
        text(cx, tt + i * 10.5, s, 9.15, "ArialB", INK, "center")
    if back is not None:
        cr = cx + 99
        arrow([(cx + w / 2, top + h / 2), (cr - 10, top + h / 2)], tip=3)
        connector(cr, top + h / 2, back)
        text(cr - 8, top + h / 2 - 20, back_label, 8.1, "ArialB", LINE, "center")
    return {"x": cx, "top": top, "h": h, "down": down_label}


def down(cx, top, length=13, label=None):
    arrow([(cx, top), (cx, top + length)], tip=3.5)
    if label:
        text(cx + 8, top + (length - 8) / 2, label, 8.15, "ArialB", LINE)
    return top + length


def exit_phase(cx, top, target, note):
    down(cx, top, 8)
    connector(cx, top + 18, f"{target:02d}", radius=9)
    text(cx, top + 31, note, 8.85, "ArialB", MUTED, "center")


def note(x, top, w, title, body, color=MUTED, size=9.15):
    ls = wrap(body, w - 16, "Arial", size)
    h = 24 + len(ls) * 10.8
    rect(x, top, w, h, PANEL, EDGE, 5, 0.6)
    text(x + 8, top + 7, title, 9.45, "ArialB", color)
    paragraph(x + 8, top + 22, body, w - 16, size=size, lead=10.8, color=MUTED)
    return h


# Page title, scope and legend.
C.setFillColor(white)
C.rect(0, 0, W, H, fill=1, stroke=0)
text(24, 22, "DE CREAR LA OT AL FIN DE FABRICACIÓN", 22.5, "ArialB")
text(24, 52, "Alcance primero · PL separados por lote · Tareo diario antes de capturar fabricación", 11.2)
text(W - 24, 25, "A3 HORIZONTAL", 10, "ArialB", MUTED, "right")
text(W - 24, 43, "Flujo para revisión · 01/10/2026", 9.2, "Arial", MUTED, "right")

legend_x = 24
for tag, label, width in [
    ("A", "ACORDADO: preparación y PL", 246),
    ("P", "PROPUESTA: carga diaria y vínculo al tareo", 295),
    ("V", "VIGENTE: ejecución/cierre por revisar", 284),
]:
    rect(legend_x, 77, 15, 15, TAG_FILL[tag], TAG_COLOR[tag], 3, 0.6)
    text(legend_x + 7.5, 79.5, tag, 9.1, "ArialB", TAG_COLOR[tag], "center")
    text(legend_x + 22, 79.8, label, 9.25, "ArialB", TAG_COLOR[tag])
    legend_x += width
text(legend_x, 79.8, "Rombo = condición · Círculo = ir al paso", 9.0, "Arial", MUTED)

margin, gap = 24, 12
cw = (W - margin * 2 - gap * 4) / 5
xs = [margin + i * (cw + gap) for i in range(5)]
bw = cw - 20
cols = [
    ("1", "OT Y ALCANCE", "Camino habitual desde el alcance", AGREED),
    ("2", "PL Y RUTA", "Un PL operativo por lote separado", AGREED),
    ("3", "TAREO DEL DÍA", "Carga única; no requiere tener PL", PROPOSED),
    ("4", "FABRICACIÓN DEL DÍA", "Cantidades por lote y por proceso", CURRENT),
    ("5", "FIN DE FABRICACIÓN", "Consolidado y acciones de cierre", CURRENT),
]
for i, (n, title, subtitle, color) in enumerate(cols):
    rect(xs[i], 105, cw, 590, PANEL, EDGE, 7, 0.65)
    rect(xs[i] + 9, 116, 21, 21, color, color, 4, 0.5)
    text(xs[i] + 19.5, 120.5, n, 12, "ArialB", white, "center")
    text(xs[i] + 36, 120, title, 10.6, "ArialB", color)
    text(xs[i] + 10, 141, subtitle, 8.65, "Arial", MUTED)

# Column 1.
x, cx, y = xs[0] + 10, xs[0] + cw / 2, 158
h = box(1, "Crear OT", "Manual: completar datos.\nPDF: importar, revisar y corregir.\nIdentidad OT, cliente y datos disponibles.", x, y, bw)
y = down(cx, y + h, 10)
d = decision("¿Datos válidos y código único?", cx, y, back="01", h=47)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(2, "Guardar OT", "Inicio de fabricación opcional.\nSeparar fechas documento/fabricación.\nCorregir fecha sin motivo obligatorio; guardar historial. Tareo disponible (10).", x, y, bw)
y = down(cx, y + h, 10)
d = decision("¿Preparar alcance ahora?", cx, y, back="06", h=47)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(3, "Preparar alcance general", "Sub-OT, cantidades y estructuras.\nSites/destinos; tipos por diseño.\nElegir cuántas estructuras van a cada tipo; señalar datos pendientes.", x, y, bw)
y = down(cx, y + h, 10)
d = decision("¿Cantidades y reparto coherentes?", cx, y, back="03", h=49)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(4, "Confirmar alcance", "Guardar estructuras, tipos y sus vínculos; sites pendientes visibles.", x, y, bw)
exit_phase(cx, y + h, 6, "Continuar en columna 2")

# Column 2.
x, cx, y = xs[1] + 10, xs[1] + cw / 2, 155
h = box(6, "Crear PL operativo del lote", "Nombre propio y avance independiente.\nOT disponible y producción modificable.", x, y, bw)
y = down(cx, y + h, 10)
d = decision("¿Vincular al alcance?", cx, y, back="08", h=47)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(7, "Seleccionar destino del PL", "Con alcance confirmado: elegir Sub-OT, estructuras y sites del lote.\nSin vínculo: PL independiente; se puede relacionar después.", x, y, bw)
y = down(cx, y + h, 10)
h = box(8, "Preparar ruta aplicable", "Fabricables: procesos, orden y pesos.\nActivar con suma de pesos = 100%.\nHoy ruta por OT; por lote, pendiente.", x, y, bw, tag="V")
y = down(cx, y + h, 10)
h = box(9, "Importar y editar vista previa", "Excel separado o fuente conjunta.\nEditar filas y cantidades del lote.\nRecalcular kg/áreas desde unitarios; si faltan, revisar total.\nFabricables a producción; compras a almacén, fuera del % físico.", x, y, bw)
y = down(cx, y + h, 10)
d = decision("¿Cantidades y totales correctos?", cx, y, back="09", h=49)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(10, "Confirmar PL de este lote", "Repetir 05-09 por cada lote.\nOriginal conservado como documento.", x, y, bw)
exit_phase(cx, y + h, 11, "Continuar en columna 3")

# Column 3: daily labor is a parallel source, not dependent on PL import.
x, cx, y = xs[2] + 10, xs[2] + cw / 2, 158
h = box(11, "Abrir tareo del día", "Fecha + cuadrilla en una sola tabla.\nSe puede cargar antes de tener PL.", x, y, bw, tag="P")
y = down(cx, y + h, 10)
h = box(12, "Cargar horas en bloque", "Trabajador + horas + OT/proceso (o centro de costo); pegar varias filas.\nReusar cuadrilla/destinos, confirmando las horas reales de ese día.", x, y, bw, tag="P")
y = down(cx, y + h, 10)
d = decision("¿Personal y horas válidos, sin duplicados?", cx, y, back="12", h=54)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(13, "Guardar una sola vez", "Personal activo; puesto habilitado.\nTotal diario por persona: jornal/extra.\nActual: horas > 0 y máximo 16 h/día.\nRevisar duplicados antes de guardar.", x, y, bw, tag="P")
y = down(cx, y + h, 10)
d = decision("¿Se conoce el lote?", cx, y, w=153, h=47)
by = y + d["h"] + 16
smallw = (bw - 8) / 2
leftcx, rightcx = x + smallw / 2, x + smallw + 8 + smallw / 2
branch_left, branch_right = cx - bw / 2 + 2, cx + bw / 2 - 2
arrow([(cx - 153 / 2, y + 47 / 2), (branch_left, y + 47 / 2), (branch_left, by - 8), (leftcx, by - 8), (leftcx, by)], tip=3.3)
arrow([(cx + 153 / 2, y + 47 / 2), (branch_right, y + 47 / 2), (branch_right, by - 8), (rightcx, by - 8), (rightcx, by)], tip=3.3)
text(leftcx - 12, by - 20, "SÍ", 8.15, "ArialB", LINE)
text(rightcx + 6, by - 20, "NO", 8.15, "ArialB", LINE)
bh = 52
rect(x, by, smallw, bh, white, EDGE)
rect(x + smallw + 8, by, smallw, bh, white, EDGE)
paragraph(x + 5, by + 6, "13  Repartir horas\nElegir lote(s) y sus horas.", smallw - 10, size=9.1, lead=10.6)
paragraph(x + smallw + 13, by + 6, "14  Pendiente\nGuardar sin lote; repartir después.", smallw - 10, size=9.1, lead=10.6)
mergey = by + bh + 11
arrow([(leftcx, by + bh), (leftcx, mergey), (cx, mergey), (cx, mergey + 10)], tip=3.3)
arrow([(rightcx, by + bh), (rightcx, mergey), (cx, mergey)], tip=0)
y = mergey + 10
h = box(16, "Tareo disponible para fabricar", "Personal del día sugerido; elección explícita al registrar producción.\nHoras no completan piezas ni procesos.", x, y, bw, tag="P")
exit_phase(cx, y + h, 17, "Continuar en columna 4")

# Column 4: proposed daily table, with the current normal command gate shown.
x, cx, y = xs[3] + 10, xs[3] + cw / 2, 158
h = box(17, "Capturar fabricación del día", "Elegir fecha, PL/lote, proceso y marcas.\nTabla de cantidades nuevas del día.\nTomar personal sugerido desde tareo.", x, y, bw, tag="P")
y = down(cx, y + h, 10)
h = box(18, "Comprobar antes de registrar", "OT modificable; PL y proceso activos.\nRegistro normal actual: persona asignada + sesión ABIERTA.\nPausar, reanudar y cerrar según trabajo.", x, y, bw, tag="V")
y = down(cx, y + h, 10)
d = decision("¿Cantidad válida y precedencia cumplida?", cx, y, back="17", h=54)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(19, "Guardar avance de este lote", "Sumar solo cantidad nueva, sin superar lo requerido ni lo habilitado por anteriores. No repetir por trabajador.", x, y, bw, tag="V")
y = down(cx, y + h, 10)
d = decision("¿Cantidad del proceso completa?", cx, y, back="17", h=49)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(20, "Finalizar proceso", "Acción explícita en registro normal.\nCerrar sesiones adicionales; la última puede cerrarse con el proceso.", x, y, bw, tag="V")
y = down(cx, y + h, 10)
d = decision("¿Quedan marcas o procesos del lote?", cx, y, back="17", back_label="SÍ", down_label="NO", h=51)
y = down(cx, y + d["h"], 14, "NO")
connector(cx, y + 10, "21")
text(cx, y + 26, "Repetir por lote / continuar en 5", 8.85, "ArialB", MUTED, "center")

# Column 5.
x, cx, y = xs[4] + 10, xs[4] + cw / 2, 158
h = box(21, "Consolidar fabricación", "% proceso: cantidad / requerido.\n% elemento: pesos de ruta.\n% OT: kg fabricables, PL no archivados.\nSin kg válidos: revisar 07-08.", x, y, bw, tag="V")
y = down(cx, y + h, 10)
d = decision("¿OT y cada fabricable al 100% calculable?", cx, y, back="17", h=54)
y = down(cx, y + d["h"], 14, "SÍ")
dtop = y
d = decision("¿Hay sesiones abiertas o pausadas?", cx, y, back="23", back_label="NO", down_label="SÍ", h=51)
y = down(cx, y + d["h"], 14, "SÍ")
h = box(22, "Cerrar sesiones físicas", "Cerrar pendientes y volver a comprobar la condición anterior.", x, y, bw, tag="V")
# Return path in left gutter, outside nodes.
loopx = xs[4] + 5
arrow([(x, y + h / 2), (loopx, y + h / 2), (loopx, dtop + 51 / 2), (cx - 158 / 2, dtop + 51 / 2)], tip=3)
y = y + h + 12
h = box(23, "Revisar antes de terminar", "Revisar horas, datos y pendientes.\nHoy tareo, fotos, calidad/incidencias no bloquean por sí solos; regla por acordar.", x, y, bw, tag="V")
y = down(cx, y + h, 10)
h = box(24, "Marcar producción terminada", "Acción manual: permiso y versión vigente de la OT; no ocurre sola.", x, y, bw, tag="V")
y = down(cx, y + h, 10)
h = box(25, "FIN DE FABRICACIÓN", "COMPLETADA; OT todavía abierta.\nHoy bloquea producción y tareo.\nFecha final = fecha de la acción.", x, y, bw, tag="V", final=True)
y = down(cx, y + h, 10)
h = box(26, "Después: cerrar OT", "Con COMPLETADA + permiso específico. Resultado: OT CERRADA.", x, y, bw, tag="V")

outside = [(n, round(b["top"] + b["h"], 1)) for n, b in NODES.items() if b["top"] + b["h"] > 694]
if outside:
    raise ValueError(f"Steps leave panels: {outside}")

# Lower band: explicit links, precedence and unconfirmed cases.
cards_top = 708
card_gap = 12
cardw = (W - 48 - card_gap * 2) / 3
card_h = 88
cardxs = [24 + i * (cardw + card_gap) for i in range(3)]
for xx in cardxs:
    rect(xx, cards_top, cardw, card_h, white, EDGE, 6)

xx = cardxs[0]
text(xx + 10, cards_top + 8, "OT 2026-0130: UN EXCEL, DOS LOTES", 10.2, "ArialB", AGREED)
text(xx + 10, cards_top + 25, "Fuente: MA = 2 / fabricar 2 mástiles de 1.8 m", 9.5)
text(xx + 10, cards_top + 40, "PL A: MA = 1 · Mástil 01 / site · pintado en curso", 9.3, "ArialB")
text(xx + 10, cards_top + 54, "PL B: MA = 1 · Mástil 02 / site · galvanizado en curso", 9.3, "ArialB")
paragraph(xx + 10, cards_top + 65, "Ambos: galvanizado + pintado, con avance independiente.\nUna estructura puede requerir varias piezas de una marca.", cardw - 20, size=9.1, lead=10.5)

xx = cardxs[1]
text(xx + 10, cards_top + 8, "TAREO Y PROCESOS SEGÚN CADA LOTE", 10.2, "ArialB", PROPOSED)
text(xx + 10, cards_top + 25, "Tareo 8 h: A = 5 h + B = 3 h. Total siempre = 8 h.", 9.5, "ArialB")
text(xx + 10, cards_top + 41, "¿Galvanizado? Sí: incluir y ejecutar. No: omitirlo.", 9.25)
text(xx + 10, cards_top + 54, "¿Pintado? Sí: incluir y ejecutar. No: omitirlo.", 9.25)
paragraph(xx + 10, cards_top + 67,
          "Ruta variable: 4 habilitadas de 10 permiten hasta 4 armadas, dentro del mismo lote. Las sesiones no crean horas de tareo.",
          cardw - 20, size=9.15, lead=10.6)

xx = cardxs[2]
text(xx + 10, cards_top + 8, "EXCEPCIONES Y BLOQUEOS POR ACORDAR", 10.0, "ArialB", CURRENT)
paragraph(xx + 10, cards_top + 25,
          "Materiales, planos/RAL, calidad, stand-by e incidencias; captura diaria/sesiones y obligaciones antes de terminar.\nOT sin fabricables: definir almacén/servicios y cierre.\nPL con historial: no reemplazar al reimportar. Ajustes de cantidad auditados; reapertura de OT por definir.", cardw - 20, size=9.15, lead=10.5)

text(24, 807, "PRECONDICIÓN = requisito previo. SÍ/NO indica la rama. Círculo numerado = ir al paso indicado, también entre columnas.", 9.2, "ArialB", MUTED)
text(24, 823, "Propuestas sin implementar. Fotos opcionales: carga directa o bandeja diaria; cruce por horarios requiere tramos, no solo horas totales.", 9.05, "Arial", MUTED)
text(W - 24, 823, "420 × 297 mm · 1 hoja", 9.05, "Arial", MUTED, "right")

C.showPage()
C.save()

reader = PdfReader(str(PDF))
assert len(reader.pages) == 1
page = reader.pages[0]
assert abs(float(page.mediabox.width) - W) < 0.1
assert abs(float(page.mediabox.height) - H) < 0.1
extracted = page.extract_text()
for required in ["FIN DE FABRICACIÓN", "TAREO DEL DÍA", "2026-0130", "sin motivo obligatorio", "máximo 16 h/día", "COMPLETADA", "CERRADA"]:
    assert required in extracted, required

subprocess.run([str(POPLER / "pdftoppm.exe"), "-r", "300", "-png", "-singlefile", str(PDF), str(PNG.with_suffix(""))], check=True)
with Image.open(PNG) as rendered:
    im = rendered.copy()
with im:
    im.save(PNG, dpi=(300, 300))
    preview = im.copy()
    preview.thumbnail((2200, 1600))
    preview.save(TMP / "flujo_ot_A3_preview.png")
    # Per-column crops make small text and decision connectors reviewable.
    scale = im.width / W
    for i in range(5):
        crop = im.crop((round(xs[i] * scale), round(105 * scale), round((xs[i] + cw) * scale), round(697 * scale)))
        crop.thumbnail((850, 2200))
        crop.save(TMP / f"flujo_ot_A3_col_{i + 1}.png")
    low = im.crop((round(24 * scale), round(705 * scale), round((W - 24) * scale), round(800 * scale)))
    low.thumbnail((2300, 500))
    low.save(TMP / "flujo_ot_A3_footer.png")
    info = {"pdf": str(PDF), "png": str(PNG), "pixels": list(im.size), "dpi": 300, "page_mm": [420, 297], "pages": 1, "font_min_body": 9.05, "node_bounds": TEXT_BOUNDS}
(TMP / "flujo_ot_A3_checks.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({k: v for k, v in info.items() if k != "node_bounds"}, ensure_ascii=False))
