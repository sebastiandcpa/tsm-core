from pathlib import Path
import json
import math
import subprocess

from PIL import Image
import pdfplumber
from pypdf import PdfReader
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A3
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = next(p for p in Path(__file__).resolve().parents if (p / "backend").is_dir() and (p / "frontend").is_dir())
OUT = ROOT / "output" / "pdf"
TMP = ROOT / "tmp" / "pdfs"
OUT.mkdir(parents=True, exist_ok=True)
TMP.mkdir(parents=True, exist_ok=True)
PDF = OUT / "flujo_ot_fabricacion_fotos_carriles_A3.pdf"
PNG = OUT / "flujo_ot_fabricacion_fotos_carriles_A3.png"
POPLER = Path(r"C:\Users\Usuario\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\poppler\Library\bin")
for name, file in [("Arial", "arial.ttf"), ("ArialB", "arialbd.ttf")]:
    pdfmetrics.registerFont(TTFont(name, str(Path(r"C:\Windows\Fonts") / file)))

W, H = A3
C = canvas.Canvas(str(PDF), pagesize=A3, pageCompression=1)
C.setTitle("OT a fin de fabricación - Flujo por columnas con tareo y fotos - A3")
C.setAuthor("TSM - Diagrama de revisión")
C.setSubject("Creación de OT, alcance, PL separados por lote, tareo y distribución de fotos por horarios y personal")

INK = HexColor("#142B3B")
BLUE = HexColor("#2770A5")
FILL = HexColor("#DFEDF7")
HEAD = HexColor("#79AED5")
GRAY = HexColor("#566775")
NOTE = HexColor("#F6F8FA")
NODES = {}
EDGES = []
TEXT = []
MARGIN = 18
LANE_W = (W - MARGIN * 2) / 4
CENTERS = [MARGIN + LANE_W * (i + 0.5) for i in range(4)]
NODE_W = 164
FONT = 11.6
LEAD = 13.8


def text(x, top, s, size=FONT, font="Arial", color=INK, align="left"):
    width = pdfmetrics.stringWidth(s, font, size)
    left = x - width / 2 if align == "center" else x - width if align == "right" else x
    assert left >= 0 and left + width <= W + 0.1, (s, left, width)
    C.setFont(font, size)
    C.setFillColor(color)
    if align == "center":
        C.drawCentredString(x, H - top - size * 0.83, s)
    elif align == "right":
        C.drawRightString(x, H - top - size * 0.83, s)
    else:
        C.drawString(x, H - top - size * 0.83, s)
    TEXT.append((left, top, width, size, s))


def wrap(s, width, font="Arial", size=FONT):
    result = []
    for para in s.split("\n"):
        line = ""
        for word in para.split():
            nxt = (line + " " + word).strip()
            if pdfmetrics.stringWidth(nxt, font, size) <= width:
                line = nxt
            else:
                assert line, (word, width)
                result.append(line)
                line = word
        result.append(line)
    return result


def centered(cx, top, w, h, s, size=FONT, bold=False, pad=10):
    font = "ArialB" if bold else "Arial"
    ls = wrap(s, w - pad * 2, font, size)
    leading = size * 1.2
    height = leading * len(ls)
    assert height <= h - 9, (s, height, h)
    start = top + (h - height) / 2 + 1
    for i, line in enumerate(ls):
        text(cx, start + i * leading, line, size, font, align="center")


def node(key, lane, top, h, s, kind="process", w=NODE_W, size=FONT):
    cx = CENTERS[lane]
    x = cx - w / 2
    C.setFillColor(FILL)
    C.setStrokeColor(BLUE)
    C.setLineWidth(1)
    if kind == "end":
        C.roundRect(x, H - top - h, w, h, h / 2, fill=1, stroke=1)
    elif kind == "document":
        p = C.beginPath()
        p.moveTo(x, H - top)
        p.lineTo(x + w, H - top)
        p.lineTo(x + w, H - top - h + 5)
        p.curveTo(x + w * 0.65, H - top - h - 4, x + w * 0.35, H - top - h + 15, x, H - top - h + 5)
        p.close()
        C.drawPath(p, fill=1, stroke=1)
    elif kind == "decision":
        p = C.beginPath()
        p.moveTo(cx, H - top)
        p.lineTo(cx + w / 2, H - top - h / 2)
        p.lineTo(cx, H - top - h)
        p.lineTo(cx - w / 2, H - top - h / 2)
        p.close()
        C.drawPath(p, fill=1, stroke=1)
    else:
        C.rect(x, H - top - h, w, h, fill=1, stroke=1)
    centered(cx, top, w, h - (6 if kind == "document" else 0), s, size=size, bold=kind in {"decision", "end"}, pad=23 if kind == "decision" else 9)
    NODES[key] = {"lane": lane, "x": x, "top": top, "w": w, "h": h, "kind": kind}
    return key


def port(key, side):
    b = NODES[key]
    x, y, w, h = b["x"], b["top"], b["w"], b["h"]
    return {"top": (x + w / 2, y), "bottom": (x + w / 2, y + h), "left": (x, y + h / 2), "right": (x + w, y + h / 2)}[side]


def line(points, dashed=False, arrow=True, color=BLUE, label=None, label_at=None, width=1):
    C.setLineWidth(width)
    C.setStrokeColor(color)
    C.setFillColor(color)
    C.setDash(4, 2.5) if dashed else C.setDash()
    p = C.beginPath()
    p.moveTo(points[0][0], H - points[0][1])
    for x, y in points[1:]:
        p.lineTo(x, H - y)
    C.drawPath(p)
    C.setDash()
    if arrow:
        x0, y0 = points[-2]
        x1, y1 = points[-1]
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        if length:
            ux, uy = dx / length, dy / length
            tip = 5
            p = C.beginPath()
            p.moveTo(x1, H - y1)
            p.lineTo(x1 - ux * tip - uy * 2.3, H - (y1 - uy * tip + ux * 2.3))
            p.lineTo(x1 - ux * tip + uy * 2.3, H - (y1 - uy * tip - ux * 2.3))
            p.close()
            C.drawPath(p, fill=1, stroke=0)
    if label:
        lx, ly = label_at
        lw = pdfmetrics.stringWidth(label, "ArialB", 10.4)
        C.setFillColor(white)
        C.rect(lx - 2, H - ly - 11, lw + 4, 13, fill=1, stroke=0)
        text(lx, ly, label, 10.4, "ArialB", BLUE)
    EDGES.append(points)


def connect(a, b, start="bottom", end="top", via=None, **kwargs):
    line([port(a, start), *(via or []), port(b, end)], **kwargs)


def note(lane, top, title, body, h):
    cx = CENTERS[lane]
    x = cx - NODE_W / 2
    C.setFillColor(NOTE)
    C.setStrokeColor(HexColor("#BCC8D1"))
    C.setLineWidth(0.6)
    C.rect(x, H - top - h, NODE_W, h, fill=1, stroke=1)
    text(cx, top + 9, title, 11.1, "ArialB", GRAY, "center")
    ls = wrap(body, NODE_W - 18, "Arial", 11.0)
    assert 27 + 13.0 * len(ls) <= h + 3, (title, ls, h)
    for i, s in enumerate(ls):
        text(cx, top + 27 + i * 13, s, 11.0, "Arial", GRAY, "center")


# Traditional vertical swimlanes, as in the user's visual reference.
C.setFillColor(white)
C.rect(0, 0, W, H, stroke=0, fill=1)
text(W / 2, 18, "DE CREAR LA OT AL FIN DE FABRICACIÓN", 20, "ArialB", align="center")
text(W / 2, 47, "Flujo por columnas · Tareo diario y distribución de fotos · A3 vertical", 11.3, align="center")
top, bottom = 76, 1159
C.setFillColor(HEAD)
C.rect(MARGIN, H - top - 39, W - MARGIN * 2, 39, fill=1, stroke=0)
C.setStrokeColor(INK)
C.setLineWidth(1.0)
C.rect(MARGIN, H - bottom, W - MARGIN * 2, bottom - top, fill=0, stroke=1)
for i in range(1, 4):
    x = MARGIN + i * LANE_W
    line([(x, top), (x, bottom)], arrow=False, color=INK, width=0.8)
line([(MARGIN, top + 39), (W - MARGIN, top + 39)], arrow=False, color=INK, width=0.8)
for i, s in enumerate(["1. OT Y ALCANCE", "2. PACKING LIST Y RUTA", "3. TAREO DIARIO", "4. FABRICACIÓN Y FOTOS"]):
    text(CENTERS[i], 89, s, 11.5, "ArialB", align="center")

# Lane 1: OT and scope; fabrication dates are not a compulsory input.
node("start", 0, 130, 31, "Inicio", "end", w=124, size=12)
node("create", 0, 185, 65, "Crear OT\nManual o PDF\nrevisado")
node("valid_ot", 0, 274, 58, "¿Datos válidos?", "decision", size=11.5)
node("save_ot", 0, 356, 63, "Guardar OT\nInicio de fabricación\nopcional", "document")
node("scope", 0, 441, 79, "Definir y confirmar\nalcance\nSub-OT, cantidades,\nestructuras, tipos y sites")
connect("start", "create")
connect("create", "valid_ot")
connect("valid_ot", "save_ot", label="Sí", label_at=(CENTERS[0] + 8, 340))
g1 = MARGIN + 8
connect("valid_ot", "create", start="left", end="left", via=[(g1, 303), (g1, 217.5)], label="No", label_at=(g1 + 2, 259))
connect("save_ot", "scope")

# Lane 2: one operating packing list for each independently tracked lot.
note(1, 147, "PL separados por lote", "Un Excel conjunto puede\nsepararse antes de importar\no editarse al cargar.\nEjemplo MA = 2:\nPL A = 1 y PL B = 1.", 98)
node("create_pl", 1, 453, 58, "Crear PL del lote\nAvance independiente")
node("link_scope", 1, 535, 61, "¿Vincular\nal alcance?", "decision", size=11.5)
node("destination", 1, 620, 65, "Elegir Sub-OT,\nestructuras y sites\ndel alcance confirmado")
node("prepare_pl", 1, 708, 78, "Preparar PL y ruta\nEditar filas y cantidades\ndel lote; recalcular kg/área\nProcesos y pesos = 100%", size=11.3)
node("valid_pl", 1, 808, 61, "¿PL y ruta\ncorrectos?", "decision", size=11.5)
node("confirm_pl", 1, 893, 63, "Confirmar PL del lote\nRepetir preparación\npor cada lote", "document")
connect("scope", "create_pl", start="right", end="left", via=[(MARGIN + LANE_W + 7, 480.5)])
connect("create_pl", "link_scope")
connect("link_scope", "destination", label="Sí", label_at=(CENTERS[1] + 8, 602))
connect("destination", "prepare_pl")
g2 = MARGIN + LANE_W + 8
connect("link_scope", "prepare_pl", start="left", end="left", via=[(g2, 565.5), (g2, 747)], label="No", label_at=(g2 + 2, 517))
connect("prepare_pl", "valid_pl")
connect("valid_pl", "confirm_pl", label="Sí", label_at=(CENTERS[1] + 8, 875))
connect("valid_pl", "prepare_pl", start="left", end="left", via=[(g2, 838.5), (g2, 747)], label="No", label_at=(g2 + 2, 793))

# OT exists -> tareo may start in parallel, even without a PL.
note(2, 144, "Cruce automático de fotos", "Fecha/hora + personas\ncontra tramos del tareo.\nCada persona: un tramo.\nTodos: misma OT/proceso.\nLote: solo si identificado.", 100)
node("daily_labor", 2, 356, 65, "Cargar tareo del día\nPersonal + OT/proceso\n+ horas")
node("valid_labor", 2, 446, 61, "¿Tareo válido?", "decision", size=11.5)
node("save_labor", 2, 550, 76, "Guardar tareo y tramos\nHora inicio / fin\nOT y proceso\nLote opcional", "document")
save_right = port("save_ot", "right")
daily_left = port("daily_labor", "left")
forkx = CENTERS[1]
line([save_right, (forkx, save_right[1]), daily_left], label="En paralelo", label_at=(forkx + 16, 367))
line([(forkx, save_right[1]), port("create_pl", "top")], label="PL independiente", label_at=(forkx - 38, 424))
C.setFillColor(BLUE)
C.circle(forkx, H - save_right[1], 2, stroke=0, fill=1)
connect("daily_labor", "valid_labor")
connect("valid_labor", "save_labor", label="Sí", label_at=(CENTERS[2] + 8, 521))
g3 = MARGIN + 2 * LANE_W + 8
connect("valid_labor", "daily_labor", start="left", end="left", via=[(g3, 476.5), (g3, 388.5)], label="No", label_at=(g3 + 2, 433))
note(2, 647, "Una sola carga de horas", "No duplicar horas por lote.\nSi el lote no se conoce,\nguardar y repartir después.", 68)

# Lane 4: photos are related by capture timestamp and identified personnel.
node("photo_start", 3, 346, 32, "Fotos del trabajo", "end", w=150, size=11.5)
node("photo_upload", 3, 422, 76, "Tomar / subir fotos\nFecha y hora de captura\nPersonal identificado", "document")
node("photo_match", 3, 551, 66, "¿Coincide con\nel tareo?", "decision", size=11.5)
node("auto_photo", 3, 643, 67, "Distribuir fotos\nautomáticamente\nOT y proceso\nLote, si está identificado")
node("photos_ready", 3, 728, 31, "Fotos relacionadas", "end", w=152, size=11.4)
node("review_photo", 2, 736, 77, "Revisar foto y tareo\nCorregir hora / personas\no el destino del tramo")
connect("photo_start", "photo_upload")
connect("photo_upload", "photo_match")
connect("save_labor", "photo_match", start="right", end="left", via=[(MARGIN + 3 * LANE_W - 5, 588), (MARGIN + 3 * LANE_W - 5, 584)], dashed=True)
connect("photo_match", "auto_photo", label="Sí", label_at=(CENTERS[3] + 8, 627))
connect("auto_photo", "photos_ready")
photo_out = W - MARGIN - 15
photo_back = W - MARGIN - 7
connect("photo_match", "review_photo", start="right", end="right", via=[(photo_out, 584), (photo_out, 774.5)], label="No", label_at=(photo_out - 18, 565))
connect("review_photo", "photo_upload", start="bottom", end="right", via=[(CENTERS[2], 833), (photo_back, 833), (photo_back, 460)])

# Fabrication record is separate from the photographic evidence.
node("work_input", 3, 893, 66, "Fabricar por lote\ny proceso\nPersonal del tareo\nCantidad del día")
node("valid_work", 3, 980, 62, "¿Cantidad y orden\ncorrectos?", "decision", size=11.4)
node("save_work", 2, 978, 66, "Guardar avance\ndel lote y proceso\nSin repetir por trabajador", "document")
connect("confirm_pl", "work_input", start="right", end="left")
connect("work_input", "valid_work")
connect("valid_work", "save_work", start="left", end="right", via=[(MARGIN + 3 * LANE_W - 4, 1011), (MARGIN + 3 * LANE_W - 4, 1011)], label="Sí", label_at=(MARGIN + 3 * LANE_W - 16, 990))
work_back = W - MARGIN - 7
connect("valid_work", "work_input", start="right", end="right", via=[(work_back, 1011), (work_back, 924.5)], label="No", label_at=(work_back - 18, 991))

# Completion returns to the OT lane, with no detached continuation circles.
note(0, 570, "Fechas de fabricación", "Documento y fabricación\nconservan fechas distintas.\nCorregir fabricación\nsin motivo obligatorio.", 83)
note(0, 716, "Antes de terminar", "Todos los lotes y piezas\ncon fabricación completa.\nKg y ruta válidos.\nCerrar sesiones de\nfabricación pendientes.", 100)
node("complete_gate", 0, 975, 66, "¿100% calculable\ny sin sesiones?", "decision", size=11.4)
node("finish_pending", 1, 981, 64, "Completar / corregir\ntrabajo y cerrar\nsesiones pendientes")
node("complete", 0, 1057, 51, "Marcar fabricación\ncomo terminada\nAcción autorizada", size=11.3)
node("end", 0, 1117, 36, "Fin de fabricación\nOT sigue abierta", "end", w=167, size=11.0)
node("close", 1, 1108, 49, "Cerrar OT\ncon autorización\nOT CERRADA", size=10.9)
save_left = port("save_work", "left")
row = 965
line([save_left, (MARGIN + 2 * LANE_W + 4, save_left[1]), (MARGIN + 2 * LANE_W + 4, row), (CENTERS[0], row), port("complete_gate", "top")])
connect("complete_gate", "finish_pending", start="right", end="left", via=[(MARGIN + LANE_W + 6, 1008)], label="No", label_at=(MARGIN + LANE_W - 9, 990))
connect("finish_pending", "complete_gate", start="top", end="top", via=[(CENTERS[1], 971), (CENTERS[0], 971)])
connect("complete_gate", "complete", label="Sí", label_at=(CENTERS[0] + 8, 1043))
connect("complete", "end")
connect("end", "close", start="right", end="left", dashed=True)
text(MARGIN + LANE_W - 15, 1094, "Después", 10.4, "ArialB", BLUE)

# Compact legend in unused lane 1 space; plain process explanations.
note(0, 864, "Regla de fabricación", "Avance separado por lote.\nNo superar cantidades\nni procesos anteriores.\nFotos y horas no fabrican\npiezas automáticamente.", 95)
note(3, 145, "Ruta de cada lote", "Procesos según la ruta.\nGalvanizado / pintado\nsolo si corresponden.\nCada lote tiene su avance.", 88)

text(MARGIN, 1172, "Flecha continua: recorrido. Flecha discontinua: datos / acción posterior. Sí / No: decisión.", 9.3, "Arial", GRAY)
text(W - MARGIN, 1172, "Flujo propuesto para revisión · 01/10/2026", 9.3, "Arial", GRAY, "right")

# Fit checks include all diagram text and its diagram nodes.
for key, b in NODES.items():
    assert b["top"] >= top + 39 and b["top"] + b["h"] <= bottom, (key, b)
for a, ba in NODES.items():
    for b, bb in NODES.items():
        if a >= b or ba["lane"] != bb["lane"]:
            continue
        assert ba["top"] + ba["h"] <= bb["top"] or bb["top"] + bb["h"] <= ba["top"], (a, b)

C.showPage()
C.save()
reader = PdfReader(str(PDF))
assert len(reader.pages) == 1
with pdfplumber.open(PDF) as doc:
    page = doc.pages[0]
    assert not [c for c in page.chars if c["x0"] < 0 or c["x1"] > W + 0.1 or c["top"] < 0 or c["bottom"] > H + 0.1]
    content = page.extract_text()
    for s in ["Fecha y hora de captura", "Personal identificado", "Guardar tareo y tramos", "Distribuir fotos", "Fin de fabricación", "Inicio de fabricación"]:
        assert s in content, s

subprocess.run([str(POPLER / "pdftoppm.exe"), "-r", "300", "-png", "-singlefile", str(PDF), str(PNG.with_suffix(""))], check=True)
with Image.open(PNG) as source:
    im = source.copy()
im.save(PNG, dpi=(300, 300))
preview = im.copy()
preview.thumbnail((1700, 2400))
preview.save(TMP / "ot_carriles_a3_preview.png")
scale = im.width / W
for i in range(4):
    crop = im.crop((int((MARGIN + LANE_W * i) * scale), int(76 * scale), int((MARGIN + LANE_W * (i + 1)) * scale), int(1159 * scale)))
    crop.thumbnail((750, 2800))
    crop.save(TMP / f"ot_carriles_a3_col_{i + 1}.png")
for key, bounds in [("photos", (MARGIN + 2 * LANE_W, 320, W - MARGIN, 860)), ("finish", (MARGIN, 946, W - MARGIN, 1159))]:
    crop = im.crop(tuple(int(v * scale) for v in bounds))
    crop.thumbnail((1800, 2300))
    crop.save(TMP / f"ot_carriles_a3_{key}.png")
info = {"pdf": str(PDF), "png": str(PNG), "pixels": list(im.size), "dpi": 300, "paper_mm": [297, 420], "orientation": "portrait", "pages": 1, "body_font_min": 10.9, "diagram_nodes": len(NODES)}
(TMP / "ot_carriles_a3_checks.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(info, ensure_ascii=False))
