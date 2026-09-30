"""Genera diagramas editables de diagrams.net y vistas PNG/SVG.

Fuentes: PDF de flujo TSM entregado por el usuario (22/06/2026) y
docs/PROPUESTA_MEJORA_PROCESO_COMERCIAL_TSM.md. Los diagramas futuros son
propuestas académicas; el As-Is distingue los vacíos del documento fuente.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
import html
import math
import xml.etree.ElementTree as ET

from PIL import Image, ImageDraw, ImageFont


OUT = Path(__file__).resolve().parent
INK = "#263445"
MUTED = "#64748B"
BLUE = "#25689B"
PALE_BLUE = "#EAF2F9"
GREEN = "#2D715D"
PALE_GREEN = "#EAF4EE"
AMBER = "#A36B1D"
PALE_AMBER = "#FFF5E4"
LINE = "#A7B4C2"
LIGHT = "#F5F7F9"
WHITE = "#FFFFFF"
FONT_REG = Path("C:/Windows/Fonts/arial.ttf")
FONT_BOLD = Path("C:/Windows/Fonts/arialbd.ttf")


@dataclass
class Box:
    id: str
    text: str
    x: int
    y: int
    w: int
    h: int
    kind: str = "rect"  # rect, diamond, lane, label, table, circle
    fill: str = WHITE
    stroke: str = LINE
    color: str = INK
    size: int = 27
    weight: str = "regular"
    align: str = "center"
    dash: bool = False


@dataclass
class Edge:
    source: str
    target: str
    points: list[tuple[int, int]]
    text: str = ""
    label_at: tuple[int, int] | None = None
    color: str = LINE
    dashed: bool = False


@dataclass
class Diagram:
    filename: str
    title: str
    subtitle: str
    w: int
    h: int
    boxes: list[Box] = field(default_factory=list)
    edges: list[Edge] = field(default_factory=list)

    def add(self, *boxes: Box) -> None:
        self.boxes.extend(boxes)

    def link(self, source: str, target: str, *points: tuple[int, int], text: str = "",
             label_at: tuple[int, int] | None = None, color: str = LINE,
             dashed: bool = False) -> None:
        self.edges.append(Edge(source, target, list(points), text, label_at, color, dashed))


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_BOLD if bold else FONT_REG), size)


def text_lines(draw: ImageDraw.ImageDraw, text: str, maxw: int, size: int,
               bold: bool = False) -> list[str]:
    ft = font(size, bold)
    lines: list[str] = []
    for para in text.split("\n"):
        if not para:
            lines.append("")
            continue
        words = para.split(" ")
        line = ""
        for word in words:
            candidate = (line + " " + word).strip()
            if line and draw.textlength(candidate, font=ft) > maxw:
                lines.append(line)
                line = word
            else:
                line = candidate
        lines.append(line)
    return lines


def draw_text(draw: ImageDraw.ImageDraw, box: Box, scale: int = 1) -> None:
    bold = box.weight == "bold"
    size = box.size * scale
    ft = font(size, bold)
    pad = (16 if box.kind not in ("label", "table") else 7) * scale
    maxw = box.w * scale - 2 * pad
    lines = text_lines(draw, box.text, maxw, size, bold)
    lineh = int(size * 1.27)
    totalh = len(lines) * lineh
    if box.kind in ("label", "table") or box.align == "left":
        y = (box.y + 9) * scale
    else:
        y = box.y * scale + (box.h * scale - totalh) // 2
    for line in lines:
        width = draw.textlength(line, font=ft)
        if box.align == "left" or box.kind == "table":
            x = (box.x + 16) * scale
        else:
            x = box.x * scale + (box.w * scale - width) / 2
        draw.text((x, y), line, fill=box.color, font=ft)
        y += lineh


def draw_box(draw: ImageDraw.ImageDraw, box: Box, scale: int = 1) -> None:
    x0, y0 = box.x * scale, box.y * scale
    x1, y1 = (box.x + box.w) * scale, (box.y + box.h) * scale
    width = 3 * scale
    if box.kind == "label":
        draw_text(draw, box, scale)
        return
    if box.kind == "diamond":
        pts = [((x0+x1)//2,y0),(x1,(y0+y1)//2),((x0+x1)//2,y1),(x0,(y0+y1)//2)]
        draw.polygon(pts, fill=box.fill)
        draw.line(pts + [pts[0]], fill=box.stroke, width=width, joint="curve")
    elif box.kind == "circle":
        draw.ellipse((x0,y0,x1,y1), fill=box.fill, outline=box.stroke, width=width)
    elif box.kind == "lane":
        draw.rounded_rectangle((x0,y0,x1,y1), radius=18*scale,
                               fill=box.fill, outline=box.stroke, width=2*scale)
    else:
        draw.rounded_rectangle((x0,y0,x1,y1), radius=(14 if box.kind != "table" else 8)*scale,
                               fill=box.fill, outline=box.stroke, width=width)
    draw_text(draw, box, scale)


def draw_edge(draw: ImageDraw.ImageDraw, edge: Edge, scale: int = 1) -> None:
    pts = [(x*scale,y*scale) for x,y in edge.points]
    if len(pts) < 2:
        return
    if edge.dashed:
        for a,b in zip(pts,pts[1:]):
            dist = math.dist(a,b)
            n = max(1,int(dist/(17*scale)))
            for i in range(0,n,2):
                t0,t1 = i/n,min(i+1,n)/n
                p0=(a[0]+(b[0]-a[0])*t0,a[1]+(b[1]-a[1])*t0)
                p1=(a[0]+(b[0]-a[0])*t1,a[1]+(b[1]-a[1])*t1)
                draw.line((p0,p1),fill=edge.color,width=3*scale)
    else:
        draw.line(pts, fill=edge.color, width=3*scale, joint="curve")
    a,b=pts[-2],pts[-1]
    angle=math.atan2(b[1]-a[1],b[0]-a[0])
    length=13*scale
    wing=6*scale
    poly=[b,(b[0]-length*math.cos(angle)+wing*math.sin(angle),
             b[1]-length*math.sin(angle)-wing*math.cos(angle)),
          (b[0]-length*math.cos(angle)-wing*math.sin(angle),
             b[1]-length*math.sin(angle)+wing*math.cos(angle))]
    draw.polygon(poly,fill=edge.color)
    if edge.text and edge.label_at:
        ft=font(20*scale,True)
        lx,ly=edge.label_at[0]*scale,edge.label_at[1]*scale
        tw=draw.textlength(edge.text,font=ft)
        draw.rounded_rectangle((lx-8*scale,ly-5*scale,lx+tw+8*scale,ly+25*scale),
                               radius=6*scale,fill=WHITE)
        draw.text((lx,ly),edge.text,font=ft,fill=edge.color)


def render_png(d: Diagram) -> None:
    scale=2
    im=Image.new("RGB",(d.w*scale,d.h*scale),WHITE)
    draw=ImageDraw.Draw(im)
    draw.rectangle((0,0,d.w*scale,12*scale),fill=BLUE)
    draw.text((66*scale,36*scale),d.title,font=font(39*scale,True),fill=INK)
    draw.text((67*scale,90*scale),d.subtitle,font=font(23*scale),fill=MUTED)
    for b in d.boxes:
        draw_box(draw,b,scale)
    for e in d.edges:
        draw_edge(draw,e,scale)
    im.save(OUT / f"{d.filename}.png", optimize=True)


def svg_text(box: Box) -> str:
    # The browser wraps through foreignObject, retaining explicit newlines.
    weight="700" if box.weight=="bold" else "400"
    align="left" if box.align=="left" or box.kind=="table" else "center"
    justify="flex-start" if align=="left" else "center"
    pad="16px" if align=="left" else "10px"
    escaped=html.escape(box.text).replace("\n","<br/>")
    return (f'<foreignObject x="{box.x}" y="{box.y}" width="{box.w}" height="{box.h}">'
            f'<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;'
            f'display:flex;align-items:center;justify-content:{justify};padding:{pad};box-sizing:border-box;'
            f'font: {weight} {box.size}px Arial,sans-serif;color:{box.color};text-align:{align};line-height:1.2">'
            f'<span>{escaped}</span></div></foreignObject>')


def render_svg(d: Diagram) -> None:
    parts=[f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="{d.w}" height="{d.h}" viewBox="0 0 {d.w} {d.h}">',
           '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#A7B4C2"/></marker></defs>',
           f'<rect width="{d.w}" height="{d.h}" fill="{WHITE}"/>',
           f'<rect width="{d.w}" height="12" fill="{BLUE}"/>',
           f'<text x="66" y="70" font-family="Arial" font-size="39" font-weight="700" fill="{INK}">{html.escape(d.title)}</text>',
           f'<text x="67" y="113" font-family="Arial" font-size="23" fill="{MUTED}">{html.escape(d.subtitle)}</text>']
    for b in d.boxes:
        stroke_dash=' stroke-dasharray="10 7"' if b.dash else ""
        if b.kind=="label":
            parts.append(svg_text(b))
            continue
        if b.kind=="diamond":
            points=f"{b.x+b.w/2},{b.y} {b.x+b.w},{b.y+b.h/2} {b.x+b.w/2},{b.y+b.h} {b.x},{b.y+b.h/2}"
            parts.append(f'<polygon points="{points}" fill="{b.fill}" stroke="{b.stroke}" stroke-width="3"{stroke_dash}/>')
        elif b.kind=="circle":
            parts.append(f'<ellipse cx="{b.x+b.w/2}" cy="{b.y+b.h/2}" rx="{b.w/2}" ry="{b.h/2}" fill="{b.fill}" stroke="{b.stroke}" stroke-width="3"/>')
        else:
            parts.append(f'<rect x="{b.x}" y="{b.y}" width="{b.w}" height="{b.h}" rx="14" fill="{b.fill}" stroke="{b.stroke}" stroke-width="3"{stroke_dash}/>')
        parts.append(svg_text(b))
    for e in d.edges:
        pts=" ".join(f"{x},{y}" for x,y in e.points)
        dash=' stroke-dasharray="10 7"' if e.dashed else ""
        parts.append(f'<polyline points="{pts}" fill="none" stroke="{e.color}" stroke-width="3" marker-end="url(#arrow)"{dash}/>')
        if e.text and e.label_at:
            x,y=e.label_at
            parts.append(f'<text x="{x}" y="{y+20}" font-family="Arial" font-size="20" font-weight="700" fill="{e.color}">{html.escape(e.text)}</text>')
    parts.append("</svg>")
    (OUT / f"{d.filename}.svg").write_text("\n".join(parts),encoding="utf-8")


def render_drawio(d: Diagram) -> None:
    root=ET.Element("mxfile", {"host":"app.diagrams.net","modified":"2026-09-27T00:00:00.000Z",
                              "agent":"Codex","version":"24.7.17","type":"device"})
    diagram=ET.SubElement(root,"diagram",{"id":d.filename,"name":d.title})
    model=ET.SubElement(diagram,"mxGraphModel",{"dx":str(d.w),"dy":str(d.h),"grid":"1",
                 "gridSize":"10","guides":"1","tooltips":"1","connect":"1","arrows":"1",
                 "fold":"1","page":"1","pageScale":"1","pageWidth":str(d.w),"pageHeight":str(d.h),
                 "math":"0","shadow":"0"})
    cells=ET.SubElement(model,"root")
    ET.SubElement(cells,"mxCell",{"id":"0"})
    ET.SubElement(cells,"mxCell",{"id":"1","parent":"0"})
    title_boxes=[Box("titulo",d.title,66,30,d.w-132,56,"label",color=INK,size=39,weight="bold",align="left"),
                 Box("subtitulo",d.subtitle,67,84,d.w-134,42,"label",color=MUTED,size=23,align="left")]
    for b in title_boxes+d.boxes:
        if b.kind=="diamond":
            shape="rhombus"
        elif b.kind=="circle":
            shape="ellipse"
        else:
            shape="rectangle"
        style=(f"shape={shape};rounded={'1' if b.kind in ('rect','lane','table') else '0'};"
               f"whiteSpace=wrap;html=0;fillColor={b.fill if b.kind!='label' else 'none'};"
               f"strokeColor={b.stroke if b.kind!='label' else 'none'};fontColor={b.color};"
               f"fontFamily=Arial;fontSize={b.size};fontStyle={'1' if b.weight=='bold' else '0'};"
               f"align={'left' if b.align=='left' or b.kind=='table' else 'center'};verticalAlign=middle;"
               f"spacingLeft={'14' if b.align=='left' or b.kind=='table' else '0'};"
               f"dashed={'1' if b.dash else '0'};strokeWidth={'2' if b.kind=='lane' else '3'};")
        cell=ET.SubElement(cells,"mxCell",{"id":b.id,"value":b.text,"style":style,"vertex":"1","parent":"1"})
        ET.SubElement(cell,"mxGeometry",{"x":str(b.x),"y":str(b.y),"width":str(b.w),"height":str(b.h),"as":"geometry"})
    for i,e in enumerate(d.edges,1):
        style=(f"edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=0;"
               f"endArrow=block;endFill=1;strokeColor={e.color};strokeWidth=3;"
               f"dashed={'1' if e.dashed else '0'};fontColor={e.color};fontSize=20;fontStyle=1;")
        cell=ET.SubElement(cells,"mxCell",{"id":f"edge_{i}","value":e.text,"style":style,
                                             "edge":"1","parent":"1","source":e.source,"target":e.target})
        geo=ET.SubElement(cell,"mxGeometry",{"relative":"1","as":"geometry"})
        if len(e.points)>2:
            arr=ET.SubElement(geo,"Array",{"as":"points"})
            for x,y in e.points[1:-1]:
                ET.SubElement(arr,"mxPoint",{"x":str(x),"y":str(y)})
    ET.indent(root,space="  ")
    ET.ElementTree(root).write(OUT / f"{d.filename}.drawio",encoding="utf-8",xml_declaration=True)


def output(d: Diagram) -> None:
    render_png(d)
    render_svg(d)
    render_drawio(d)


def b(id: str, text: str, x: int, y: int, w: int, h: int,
      color: str = "blue", kind: str = "rect", size: int = 27,
      weight: str = "regular", align: str = "center") -> Box:
    palettes={
        "blue":(PALE_BLUE,BLUE,INK),"green":(PALE_GREEN,GREEN,INK),
        "amber":(PALE_AMBER,AMBER,INK),"gray":(LIGHT,LINE,INK),
        "white":(WHITE,LINE,INK),"navy":(INK,INK,WHITE),
    }
    fill,stroke,txt=palettes[color]
    return Box(id,text,x,y,w,h,kind,fill,stroke,txt,size,weight,align)


def process_map() -> Diagram:
    d=Diagram("01_mapa_procesos","Mapa de procesos","Top Solution Metal S.A.C. · vista propuesta para el análisis comercial",1400,1010)
    d.add(
        b("n_cliente","NECESIDAD DEL CLIENTE",65,165,270,65,"gray",size=24,weight="bold"),
        b("r_estrategico","ESTRATÉGICOS",65,260,270,80,"navy",size=27,weight="bold"),
        b("e_gerencia","Dirección general",380,255,400,90,"white",size=28),
        b("e_metas","Metas y criterios de rentabilidad\n(propuesto)",825,255,490,90,"white",size=26),
        b("r_misional","MISIONALES",65,420,270,105,"navy",size=27,weight="bold"),
        b("m_comercial","Comercial\nSolicitud, cotización y cierre",375,410,205,120,"blue",size=20,weight="bold"),
        b("m_ot","OT\naprobada",605,415,170,110,"blue",size=22,weight="bold"),
        b("m_ingenieria","Ingeniería\nPlanos y materiales",800,415,205,110,"blue",size=22,weight="bold"),
        b("m_fabricacion","Fabricación",1030,415,135,110,"blue",size=22,weight="bold"),
        b("m_entrega","Entrega",1190,415,135,110,"blue",size=22,weight="bold"),
        b("r_apoyo","DE APOYO",65,655,270,80,"navy",size=27,weight="bold"),
        b("a_costos","Costos y\npresupuestos",375,645,205,100,"gray",size=24),
        b("a_logistica","Logística y\ncompras",605,645,205,100,"gray",size=24),
        b("a_almacen","Almacén",835,645,205,100,"gray",size=24),
        b("a_admin","Administración\ny finanzas",1065,645,260,100,"gray",size=24),
        b("resultado","Producto entregado · venta cumplida · opción de recompra",375,835,950,76,"green",size=26,weight="bold"),
        Box("nota","El orden de categorías es una propuesta académica; las áreas y el flujo OT provienen del documento entregado.",65,935,1260,40,"label",color=MUTED,size=20,align="left"),
    )
    for src,tgt,p in [
        ("n_cliente","m_comercial",[(335,197),(350,197),(350,470),(375,470)]),
        ("m_comercial","m_ot",[(580,470),(605,470)]),
        ("m_ot","m_ingenieria",[(775,470),(800,470)]),
        ("m_ingenieria","m_fabricacion",[(1005,470),(1030,470)]),
        ("m_fabricacion","m_entrega",[(1165,470),(1190,470)]),
        ("e_metas","m_comercial",[(1070,345),(1070,375),(475,375),(475,415)]),
        ("a_costos","m_comercial",[(475,645),(475,525)]),
        ("a_logistica","m_ingenieria",[(705,645),(705,580),(900,580),(900,525)]),
        ("a_almacen","m_entrega",[(940,645),(940,590),(1255,590),(1255,525)]),
        ("m_entrega","resultado",[(1325,470),(1350,470),(1350,873),(1325,873)]),
    ]:
        d.link(src,tgt,*p)
    return d


def as_is() -> Diagram:
    d=Diagram("02_flujograma_as_is","Flujograma As-Is","Tramo comercial documentado · fuente: PDF entregado por la empresa",1300,1250)
    d.add(
        b("lane_com","",75,165,375,935,"gray",kind="lane",size=25,weight="bold"),
        b("lane_cli","",462,165,370,935,"gray",kind="lane",size=25,weight="bold"),
        b("lane_ing","",844,165,380,935,"gray",kind="lane",size=25,weight="bold"),
        Box("lane_label_com","COMERCIAL",100,180,325,55,"label",color=INK,size=27,weight="bold"),
        Box("lane_label_cli","CLIENTE",485,180,325,55,"label",color=INK,size=27,weight="bold"),
        Box("lane_label_ing","INGENIERÍA",865,180,335,55,"label",color=INK,size=27,weight="bold"),
        b("a1","Prepara cotización y presupuesto\n(materiales, mano de obra y servicios)",100,285,325,145,"blue",size=24),
        b("a2","Envía cotización al cliente",100,495,325,95,"blue",size=25),
        b("d1","¿Cliente aprueba la cotización?",510,475,270,140,"white",kind="diamond",size=23,weight="bold"),
        b("nd","Ruta no detallada\nen el documento",505,680,290,100,"amber",size=24),
        b("a3","Genera la OT con el alcance\nmediante macro",100,835,325,115,"blue",size=25),
        b("a4","Elabora planos, requerimiento de materiales y packing list",868,825,330,135,"blue",size=23),
        b("a5","Continúan Logística, Producción y Almacén",868,990,330,86,"gray",size=23),
        Box("note","El PDF no describe cómo se registra la solicitud inicial, el seguimiento de la oferta o los cambios pedidos por el cliente.",75,1140,1130,70,"label",color=MUTED,size=21,align="left"),
    )
    d.link("a1","a2",(262,430),(262,495))
    d.link("a2","d1",(425,542),(510,542))
    d.link("d1","a3",(645,615),(450,615),(450,795),(262,795),(262,835),text="Sí",label_at=(459,635))
    d.link("d1","nd",(645,615),(645,680),text="No / cambio",label_at=(655,635),color=AMBER,dashed=True)
    d.link("a3","a4",(425,892),(868,892))
    d.link("a4","a5",(1033,960),(1033,990))
    return d


def to_be() -> Diagram:
    d=Diagram("03_flujograma_to_be","Flujograma To-Be","Propuesta: atención, seguimiento y cierre de oportunidades con margen",1300,1740)
    d.add(
        b("t1","Cliente solicita un producto o servicio",435,160,430,76,"blue",size=25),
        b("t2","Comercial registra oportunidad y responsable",435,270,430,86,"blue",size=25),
        b("t3","¿Datos completos?",510,390,280,115,"white",kind="diamond",size=24,weight="bold"),
        b("t3n","Pedir información faltante",50,402,330,86,"amber",size=24),
        b("t4","Costos y Comercial preparan presupuesto y cotización",435,535,430,105,"blue",size=24),
        b("t5","¿Cumple criterio de margen?",510,675,280,120,"white",kind="diamond",size=23,weight="bold"),
        b("t5n","Revisar precio o alcance / solicitar autorización",50,685,330,98,"amber",size=22),
        b("t6","Enviar versión y programar siguiente contacto",435,830,430,92,"blue",size=24),
        b("t7","¿Respuesta del cliente?",510,960,280,115,"white",kind="diamond",size=23,weight="bold"),
        b("t7n","Sin respuesta:\nrecordatorio y contacto",50,958,330,100,"amber",size=23),
        b("t7c","Pide cambio:\nnueva versión",50,1125,330,100,"amber",size=23),
        b("t7r","Rechaza:\nregistrar motivo",915,1125,330,95,"gray",size=23),
        b("t8","Acepta: guardar evidencia y versión exacta",435,1120,430,93,"green",size=24),
        b("t9","Activar OT desde la oferta aceptada",435,1255,430,90,"green",size=24),
        b("t10","Producción registra hitos; Comercial los consulta",435,1385,430,100,"green",size=23),
        b("t11","Informar al cliente y detectar recompra",435,1525,430,89,"green",size=24),
        Box("to_note","Diseño propuesto: cada oferta conserva sus versiones; la OT solo se activa con aceptación registrada.",55,1655,1180,50,"label",color=MUTED,size=21,align="left"),
    )
    d.link("t1","t2",(650,236),(650,270))
    d.link("t2","t3",(650,356),(650,390))
    d.link("t3","t3n",(510,447),(380,447),text="No",label_at=(420,415),color=AMBER)
    d.link("t3n","t3",(215,402),(215,372),(650,372),(650,390),color=AMBER,dashed=True)
    d.link("t3","t4",(650,505),(650,535),text="Sí",label_at=(670,501))
    d.link("t4","t5",(650,640),(650,675))
    d.link("t5","t5n",(510,735),(380,735),text="No",label_at=(420,700),color=AMBER)
    d.link("t5n","t4",(215,685),(215,655),(650,655),(650,640),color=AMBER,dashed=True)
    d.link("t5","t6",(650,795),(650,830),text="Sí",label_at=(670,792))
    d.link("t6","t7",(650,922),(650,960))
    d.link("t7","t7n",(510,1018),(380,1018),text="Pendiente",label_at=(385,982),color=AMBER)
    d.link("t7n","t7",(215,958),(215,939),(650,939),(650,960),color=AMBER,dashed=True)
    d.link("t7","t7c",(590,1050),(590,1095),(405,1095),(405,1175),(380,1175),text="Cambio",label_at=(405,1100),color=AMBER)
    d.link("t7c","t4",(50,1175),(25,1175),(25,580),(435,580),color=AMBER,dashed=True)
    d.link("t7","t7r",(790,1018),(1080,1018),(1080,1125),text="Rechazo",label_at=(930,980))
    d.link("t7","t8",(650,1075),(650,1120),text="Acepta",label_at=(670,1080),color=GREEN)
    d.link("t8","t9",(650,1213),(650,1255),color=GREEN)
    d.link("t9","t10",(650,1345),(650,1385),color=GREEN)
    d.link("t10","t11",(650,1485),(650,1525),color=GREEN)
    return d


def to_be_word() -> Diagram:
    """Variante de dos columnas que cabe completa en una hoja carta vertical."""
    d=Diagram("03_flujograma_to_be_word","Flujograma To-Be",
              "Proceso comercial propuesto · coordinación con el cliente",1200,1110)
    d.add(
      b("wl_hdr","1 · Preparar la oferta",65,155,480,55,"navy",size=25,weight="bold"),
      b("wr_hdr","2 · Cerrar y activar OT",655,155,480,55,"navy",size=25,weight="bold"),
      b("wl1","Solicitud del cliente",150,240,345,65,"blue",size=24),
      b("wl2","Registrar oportunidad\ny responsable",150,330,345,78,"blue",size=23),
      b("wl3","¿Datos\ncompletos?",260,432,160,90,"white",kind="diamond",size=20,weight="bold"),
      b("wl3n","Pedir datos\nfaltantes",65,437,170,80,"amber",size=21),
      b("wl4","Preparar presupuesto\ny cotización",150,555,345,78,"blue",size=23),
      b("wl5","¿Margen\naceptable?",260,660,160,90,"white",kind="diamond",size=20,weight="bold"),
      b("wl5n","Revisar precio, alcance\no autorización",65,660,170,92,"amber",size=20),
      b("wl6","Enviar versión y programar\nseguimiento",150,805,345,80,"blue",size=23),
      b("wr1","¿Respuesta\ndel cliente?",760,240,170,100,"white",kind="diamond",size=20,weight="bold"),
      b("wr_p","Sin respuesta:\ncontactar",965,240,175,75,"amber",size=21),
      b("wr_c","Pide cambio:\nnueva versión",965,375,175,75,"amber",size=21),
      b("wr_r","Rechaza:\nregistrar motivo",965,510,175,95,"gray",size=20),
      b("wr_a","Acepta: guardar evidencia\ny versión exacta",695,555,245,85,"green",size=21),
      b("wr_ot","Activar OT desde\nla oferta aceptada",695,665,245,75,"green",size=21),
      b("wr_h","Operaciones registra hitos;\nComercial los consulta",695,770,245,85,"green",size=20),
      b("wr_i","Informar al cliente\ny detectar recompra",695,905,245,80,"green",size=21),
      Box("word_note","Propuesta: conservar versiones y activar la OT solo con aceptación registrada.",65,1030,1080,47,"label",color=MUTED,size=21,align="left"),
    )
    d.link("wl1","wl2",(322,305),(322,330))
    d.link("wl2","wl3",(322,408),(322,432))
    d.link("wl3","wl3n",(260,477),(235,477),color=AMBER)
    d.link("wl3n","wl3",(150,437),(150,420),(340,420),(340,432),color=AMBER,dashed=True)
    d.link("wl3","wl4",(340,522),(340,555))
    d.link("wl4","wl5",(340,633),(340,660))
    d.link("wl5","wl5n",(260,705),(235,705),color=AMBER)
    d.link("wl5n","wl5",(150,660),(150,645),(340,645),(340,660),color=AMBER,dashed=True)
    d.link("wl5","wl6",(340,750),(340,805))
    d.link("wl6","wr1",(495,845),(585,845),(585,290),(760,290))
    d.link("wr1","wr_p",(930,290),(965,278),color=AMBER)
    d.link("wr_p","wr1",(1052,240),(1052,220),(845,220),(845,240),color=AMBER,dashed=True)
    d.link("wr1","wr_c",(905,325),(945,325),(945,412),(965,412),color=AMBER)
    d.link("wr_c","wl4",(965,412),(620,412),(620,594),(495,594),color=AMBER,dashed=True)
    d.link("wr1","wr_r",(845,340),(845,480),(945,480),(945,548),(965,548))
    d.link("wr1","wr_a",(790,325),(670,325),(670,597),(695,597),color=GREEN)
    d.link("wr_a","wr_ot",(817,640),(817,665),color=GREEN)
    d.link("wr_ot","wr_h",(817,740),(817,770),color=GREEN)
    d.link("wr_h","wr_i",(817,855),(817,905),color=GREEN)
    return d


def er() -> Diagram:
    d=Diagram("04_modelo_base_datos","Modelo entidad-relación","Propuesta lógica simplificada · PK clave primaria · FK clave foránea",1500,1530)
    entities=[
      ("cliente","CLIENTE\nid PK\nruc · razón_social",70,190),
      ("oportunidad","OPORTUNIDAD\nid PK · cliente_id FK\nresponsable_id FK",555,190),
      ("cotizacion","COTIZACIÓN\nid PK\noportunidad_id FK · versión",1040,190),
      ("contacto","CONTACTO\nid PK\ncliente_id FK · correo",70,520),
      ("actividad","ACTIVIDAD COMERCIAL\nid PK · oportunidad_id FK\nusuario_id FK",555,520),
      ("item","COTIZACIÓN ITEM\nid PK · cotizacion_id FK\nprecio_unitario",1040,520),
      ("usuario","USUARIO\nid PK\nnombre · rol",70,850),
      ("aceptacion","ACEPTACIÓN\nid PK\ncotizacion_id FK [único] · evidencia",555,850),
      ("ot","OT_REF (orden de trabajo)\nid PK · aceptacion_id FK único\nnúmero OT",1040,850),
      ("hito","HITO_OT\nid PK\norden_trabajo_ref_id FK · fecha",1040,1190),
    ]
    for id,txt,x,y in entities:
        d.add(b(id,txt,x,y,390,150,"blue" if id in ("cliente","oportunidad","cotizacion","aceptacion","ot") else "gray",size=24,align="left"))
    d.add(Box("er_note","La OT y sus avances siguen en el sistema operativo; este modelo conserva su referencia para Comercial.",70,1410,1330,70,"label",color=MUTED,size=21,align="left"))
    d.link("cliente","oportunidad",(460,265),(555,265),text="1 : N",label_at=(485,225))
    d.link("oportunidad","cotizacion",(945,265),(1040,265),text="1 : N",label_at=(970,225))
    d.link("cliente","contacto",(265,340),(265,520),text="1 : N",label_at=(278,390))
    d.link("oportunidad","actividad",(750,340),(750,520),text="1 : N",label_at=(762,390))
    d.link("cotizacion","item",(1235,340),(1235,520),text="1 : N",label_at=(1248,390))
    d.link("usuario","oportunidad",(265,850),(265,780),(505,780),(505,265),(555,265),text="1 : N",label_at=(275,745))
    d.link("usuario","actividad",(460,925),(525,925),(525,595),(555,595),text="1 : N",label_at=(467,880))
    d.link("cotizacion","aceptacion",(1430,265),(1460,265),(1460,760),(750,760),(750,850),text="1 : 0..1",label_at=(1190,727))
    d.link("aceptacion","ot",(945,925),(1040,925),text="1 : 0..1",label_at=(964,888))
    d.link("ot","hito",(1235,1000),(1235,1190),text="1 : N",label_at=(1248,1065))
    return d


def prototype_dashboard() -> Diagram:
    d=Diagram("05_prototipo_tablero","Prototipo A · tablero comercial",
              "Boceto funcional de baja fidelidad · los valores se completan con datos reales",1400,970)
    d.add(
      b("dash_frame","",60,155,1280,755,"white",size=20),
      b("dash_bar","",85,180,1230,75,"navy",size=22),
      Box("dash_bar_title","GESTIÓN COMERCIAL",110,191,400,50,"label",color=WHITE,size=23,weight="bold",align="left"),
      Box("dash_bar_filters","Periodo [elegir]  ·  Responsable [todos]  ·  [+ Nueva]",600,191,680,50,"label",color=WHITE,size=20,align="left"),
      b("dash_m1","Solicitudes\n[dato]",95,290,280,112,"blue",size=25,weight="bold"),
      b("dash_m2","Cotizadas\n[dato]",405,290,280,112,"blue",size=25,weight="bold"),
      b("dash_m3","Aceptadas\n[dato]",715,290,280,112,"green",size=25,weight="bold"),
      b("dash_m4","Ventas adjudicadas\nS/ [dato]",1025,290,280,112,"green",size=25,weight="bold"),
      b("dash_table","PRIORIDAD DE HOY",95,450,830,58,"navy",size=25,weight="bold"),
      b("dash_h1","Cliente",105,525,200,50,"gray",size=21,weight="bold"),
      b("dash_h2","Oferta",315,525,180,50,"gray",size=21,weight="bold"),
      b("dash_h3","Próximo contacto",505,525,240,50,"gray",size=21,weight="bold"),
      b("dash_h4","Acción",755,525,160,50,"gray",size=21,weight="bold"),
      b("dash_r1","[cliente]",105,590,200,62,"white",size=22),
      b("dash_r2","[versión]",315,590,180,62,"white",size=22),
      b("dash_r3","[fecha]",505,590,240,62,"white",size=22),
      b("dash_r4","[contactar]",755,590,160,62,"blue",size=22),
      b("dash_r5","[cliente]",105,665,200,62,"white",size=22),
      b("dash_r6","[versión]",315,665,180,62,"white",size=22),
      b("dash_r7","[fecha]",505,665,240,62,"white",size=22),
      b("dash_r8","[contactar]",755,665,160,62,"blue",size=22),
      b("dash_side","EMBUDO DE VENTAS",970,450,335,58,"navy",size=24,weight="bold"),
      b("dash_side2","Solicitadas → Cotizadas\n→ Aceptadas",970,525,335,170,"white",size=25),
      b("dash_side3","Conversión\n[dato del periodo]",970,720,335,112,"green",size=25),
      Box("dash_note","La lista muestra a quién contactar hoy para recuperar cotizaciones pendientes.",95,845,1200,42,"label",color=MUTED,size=21,align="left"),
    )
    return d


def prototype_quote() -> Diagram:
    d=Diagram("06_prototipo_oportunidad_cotizacion","Prototipo B · oportunidad y cotización",
              "Boceto funcional de baja fidelidad · campos y totales ilustrativos",1400,1030)
    d.add(
      b("quote_frame","",60,155,1280,810,"white",size=20),
      b("quote_bar","",85,180,1230,75,"navy",size=22),
      Box("quote_bar_title","COTIZACIÓN · VERSIÓN [n]",110,191,480,50,"label",color=WHITE,size=23,weight="bold",align="left"),
      Box("quote_bar_actions","[Guardar]   [Enviar al cliente]",870,191,400,50,"label",color=WHITE,size=21,align="left"),
      b("quote_header","Datos de la oportunidad",95,300,760,58,"blue",size=25,weight="bold"),
      b("quote_customer","Cliente  [buscar / crear]",95,380,760,62,"white",size=23,align="left"),
      b("quote_contact","Contacto  [seleccionar]",95,460,760,62,"white",size=23,align="left"),
      b("quote_scope","Producto y alcance  [descripción]",95,540,760,85,"white",size=23,align="left"),
      b("quote_qty","Cantidad  [dato]                  Fecha requerida  [fecha]",95,645,760,64,"white",size=23,align="left"),
      b("quote_cost","Presupuesto",900,300,405,58,"blue",size=25,weight="bold"),
      b("quote_c1","Materiales             S/ [dato]",900,380,405,62,"white",size=23,align="left"),
      b("quote_c2","Mano de obra        S/ [dato]",900,460,405,62,"white",size=23,align="left"),
      b("quote_c3","Servicios               S/ [dato]",900,540,405,62,"white",size=23,align="left"),
      b("quote_total","Precio sin IGV       S/ [dato]\nMargen estimado     [dato]",900,635,405,105,"green",size=24,weight="bold",align="left"),
      b("quote_follow","Próximo contacto [fecha]     Responsable [usuario]     Vigencia [fecha]",95,760,1210,75,"gray",size=23,align="left"),
      Box("quote_note","Cada envío crea una versión consultable; una corrección no borra la oferta anterior.",95,875,1200,50,"label",color=MUTED,size=21,align="left"),
    )
    return d


def prototype_ot() -> Diagram:
    d=Diagram("07_prototipo_seguimiento_ot","Prototipo C · venta aprobada y OT",
              "Boceto funcional de baja fidelidad · los avances deben venir del área operativa",1400,940)
    d.add(
      b("ot_frame","",60,155,1280,710,"white",size=20),
      b("ot_bar","",85,180,1230,75,"navy",size=22),
      Box("ot_bar_title","VENTA APROBADA · OT [número]",110,191,550,50,"label",color=WHITE,size=23,weight="bold",align="left"),
      Box("ot_bar_actions","[Ver OT]   [Registrar contacto]",870,191,400,50,"label",color=WHITE,size=21,align="left"),
      b("ot_c1","Cliente\n[razón social]",95,300,330,115,"blue",size=24),
      b("ot_c2","Oferta aceptada\n[versión exacta]",445,300,330,115,"green",size=24),
      b("ot_c3","Evidencia\n[ver documento]",795,300,510,115,"green",size=24),
      b("ot_scope","Alcance pactado [resumen]            Entrega ofrecida [fecha]",95,460,1210,73,"white",size=24,align="left"),
      b("ot_mile","HITOS CONFIRMADOS",95,580,1210,58,"navy",size=24,weight="bold"),
      b("ot_m1","Ingeniería\n[estado]",95,665,275,90,"gray",size=23),
      b("ot_m2","Fabricación\n[estado]",405,665,275,90,"gray",size=23),
      b("ot_m3","Despacho\n[estado]",715,665,275,90,"gray",size=23),
      b("ot_m4","Última actualización\n[fecha y fuente]",1025,665,280,90,"blue",size=22),
      Box("ot_note","Comercial responde al cliente con hitos validados y registra la conversación.",95,795,1200,45,"label",color=MUTED,size=21,align="left"),
    )
    return d


if __name__ == "__main__":
    for diagram in [process_map(), as_is(), to_be(), to_be_word(), er(),
                    prototype_dashboard(), prototype_quote(), prototype_ot()]:
        output(diagram)
    print("Generados 4 diagramas, una variante Word y 3 prototipos en", OUT)
