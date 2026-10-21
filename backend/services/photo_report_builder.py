"""Constructor puro del HTML del reporte fotográfico (sin Jinja).

Reconstruye la salida visual del antiguo `templates/reporte_plantilla.html`
(eliminado en el corte a React) como un módulo Python puro: sin
`flask.render_template`, sin lectura de archivos, sin dependencia de Flask.
Toda cadena interpolada pasa por un único punto de escape (`_esc`/`_esc_data_uri`/
`_esc_http_url`) para evitar inyección de HTML en campos controlados por el
usuario (descripción de la OT, estructura/fecha personalizadas, nombres de
proceso, etiquetas de imagen).
"""

from __future__ import annotations

import html

PHOTOS_PER_ROW = 3
TSM_BLUE = '#002B5C'
TSM_RED = '#D92027'
DEFAULT_ORGANIZATION_NAME = 'TSM Core'
DEFAULT_ORGANIZATION_WEBSITE = 'https://tsmcore.com'
DOCUMENT_CODE = 'TSM-PR-FOR-01'
DOCUMENT_VERSION = '02'
DOCUMENT_REVISION_DATE = '26/05/2026'
REPORT_TITLE = 'REPORTE FOTOGRÁFICO DE FABRICACIÓN'
REPORT_SUBTITLE = 'DEPARTAMENTO DE PRODUCCIÓN'
PRINT_BUTTON_LABEL = 'Guardar PDF'
PRINT_BUTTON_TITLE = 'Descargar e Imprimir PDF'

#: Plantillas del reporte. La de proceso es el formato histórico; las dos de
#: avance las eligió el dueño en el muestrario del 2026-09-27 (opciones E y F).
TEMPLATE_BY_PROCESS = 'proceso'
TEMPLATE_PROGRESS_FORM = 'avance_formato'
TEMPLATE_PROGRESS_MOSAIC = 'avance_mosaico'
REPORT_TEMPLATES = (TEMPLATE_BY_PROCESS, TEMPLATE_PROGRESS_FORM, TEMPLATE_PROGRESS_MOSAIC)

PROGRESS_REPORT_TITLE = 'AVANCE FOTOGRÁFICO DE PRODUCCIÓN'
PROGRESS_PROCESS_LABEL = 'AVANCE DE PRODUCCIÓN'
#: Datos de control de los formatos de avance. Provisionales hasta que el área
#: de calidad asigne los definitivos: sólo hay que cambiarlos aquí.
PROGRESS_FORMATS = {
    TEMPLATE_PROGRESS_FORM: {'code': 'TSM-PR-FOR-02', 'version': '01', 'date': '27/09/2026'},
    TEMPLATE_PROGRESS_MOSAIC: {'code': 'TSM-PR-FOR-03', 'version': '01', 'date': '27/09/2026'},
}


def _esc(value) -> str:
    """Único punto de escape para texto interpolado en el documento."""
    return html.escape(str(value if value is not None else ''), quote=True)


def _esc_data_uri(value) -> str:
    """Permite únicamente `data:image/...` como origen de imagen; si no,
    devuelve cadena vacía (el llamador decide el respaldo)."""
    text = str(value or '')
    if not text.startswith('data:image/'):
        return ''
    return _esc(text)


def _esc_http_url(value, fallback: str) -> str:
    """Permite únicamente enlaces http(s); si no, usa el respaldo."""
    text = str(value or '').strip()
    if not (text.startswith('http://') or text.startswith('https://')):
        text = fallback
    return _esc(text)


def _chunk(items, size):
    items = list(items or ())
    return [items[i:i + size] for i in range(0, len(items), size)]


def _clean_process_name(name) -> str:
    """Quita un prefijo numérico inicial ('01_' o '01 '), igual que el
    antiguo filtro Jinja en línea."""
    text = str(name or '')
    if '_' in text:
        head, _, tail = text.partition('_')
        if head.isdigit():
            return tail
        return text
    if ' ' in text:
        head, _, tail = text.partition(' ')
        if head.isdigit():
            return tail
        return text
    return text


def _report_css() -> str:
    return f"""
        :root {{
            --tsm-blue: {TSM_BLUE};
            --tsm-red: {TSM_RED};
            --border-color: {TSM_BLUE};
            --bg-viewer: #e5e7eb;
            --photo-border: 2px;
        }}

        @page {{
            size: A4 portrait;
            margin: 12mm 15mm 14mm 15mm;
        }}

        * {{ box-sizing: border-box; }}

        body {{
            font-family: 'Roboto', 'Segoe UI', Arial, sans-serif;
            font-size: 11px;
            margin: 0;
            padding: 0;
            background: var(--bg-viewer);
            color: #222;
            display: flex;
            flex-direction: column;
            align-items: center;
            min-height: 100vh;
            position: relative;
        }}

        .btn-flotante {{
            position: fixed;
            right: 30px;
            top: 30px;
            background-color: var(--tsm-blue);
            color: white;
            border: none;
            padding: 12px 20px;
            border-radius: 8px;
            font-family: 'Inter', 'Segoe UI', Arial, sans-serif;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 10px;
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);
            transition: transform 0.2s ease, background-color 0.2s ease;
            z-index: 9999;
        }}

        .btn-flotante:hover {{ transform: scale(1.05); background-color: #001f44; }}
        .btn-flotante svg {{ width: 18px; height: 18px; }}

        .hoja-preview {{
            width: 210mm;
            background: white;
            padding: 12mm 15mm 14mm 15mm;
            margin: 40px 0;
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.15);
            border-radius: 2px;
        }}

        table.main-wrapper {{ width: 100%; border-collapse: collapse; border: none !important; }}
        .report-heading {{ break-inside: avoid; page-break-inside: avoid; }}
        table.main-wrapper > thead > tr > td,
        table.main-wrapper > tbody > tr > td,
        table.main-wrapper > tfoot > tr > td {{ border: none !important; padding: 0; }}

        .header-box {{
            display: flex;
            width: 100%;
            border: 1px solid var(--border-color);
            margin-bottom: 15px;
            background: #fff;
            min-height: 85px;
        }}

        .header-logo {{
            width: 20%;
            flex-shrink: 0;
            padding: 5px;
            border-right: 1px solid var(--border-color);
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
        }}

        .header-logo img {{ width: 100%; height: 100%; max-width: none; object-fit: contain; display: block; }}

        .header-title {{
            width: 60%;
            min-width: 0;
            text-align: center;
            padding: 5px 15px;
            display: flex;
            flex-direction: column;
            justify-content: center;
        }}

        .header-title h1 {{ margin: 0; color: var(--tsm-blue); font-size: 14px; font-weight: 700; }}
        .header-title p {{ margin: 2px 0 0; font-size: 11px; color: #555; font-weight: 700; }}

        .header-meta {{
            width: 20%;
            flex-shrink: 0;
            min-width: 0;
            border-left: 1px solid var(--border-color);
            display: flex;
            flex-direction: column;
            justify-content: space-evenly;
            padding: 2px 5px 2px 10px;
            font-size: 10px;
            line-height: 1.2;
        }}

        .header-meta strong {{ color: var(--tsm-blue); }}

        .section-title-box {{
            background-color: var(--tsm-blue);
            color: white;
            padding: 4px 8px;
            font-size: 11px;
            font-weight: 700;
            margin-bottom: 8px;
            display: flex;
            align-items: center;
            gap: 4px;
        }}

        .section-title-box .num {{ flex: 0 0 auto; white-space: nowrap; }}

        .data-table {{ width: 100%; border-collapse: collapse; margin-bottom: 15px; border: 1px solid var(--border-color); }}
        .data-table td {{ border: 1px solid var(--border-color); padding: 5px 8px; vertical-align: middle; }}
        .data-table .label {{ color: var(--tsm-blue); font-weight: 700; width: 15%; }}
        .data-table .value {{ width: 35%; text-transform: uppercase; color: #333; }}

        .process-block {{ width: 100%; margin-bottom: 14px; background: white; }}

        .keep-together {{
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            width: 100%;
            display: block;
        }}

        .photo-grid {{
            display: flex;
            justify-content: center;
            align-items: center;
            width: 100%;
            background: #fff;
            border: var(--photo-border) solid var(--border-color);
            page-break-inside: avoid !important;
            break-inside: avoid !important;
        }}

        .photo-grid + .photo-grid,
        .photo-grid + .keep-together {{ margin-top: -2px; }}

        .photo-cell {{
            flex: 0 0 calc(100% / 3);
            max-width: calc(100% / 3);
            height: 165px;
            background: #fff;
            overflow: hidden;
            padding: 4px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-left: var(--photo-border) solid var(--border-color);
            border-right: var(--photo-border) solid var(--border-color);
        }}

        .photo-cell:first-child:nth-last-child(3),
        .photo-cell:last-child:nth-child(3) {{ border-left: none; border-right: none; }}
        .photo-cell:last-child:nth-child(2) {{ border-left: none; }}
        .photo-cell img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}

        .process-footer {{
            width: 100%;
            min-height: 20px;
            background-color: var(--tsm-blue);
            color: white;
            border: var(--photo-border) solid var(--border-color);
            margin-top: -2px;
            padding: 2px 10px;
            display: flex;
            align-items: center;
            justify-content: flex-start;
            gap: 5px;
            font-size: 11px;
            font-weight: 700;
            line-height: 1.15;
            box-sizing: border-box;
        }}

        .process-footer .badge {{ flex: 0 0 auto; margin: 0; white-space: nowrap; font-size: 11px; font-weight: 700; }}
        .process-footer .title {{
            flex: 1 1 auto;
            margin: 0;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            overflow-wrap: anywhere;
        }}

        /* ---- Avance · Formato controlado ---- */
        .fc-head {{ width: 100%; border-collapse: collapse; margin-bottom: 12px; }}
        .fc-head td {{ border: 1px solid #1f2328; padding: 4px 8px; font-size: 10px; }}
        .fc-head .logo {{ width: 22%; padding: 4px; text-align: center; }}
        .fc-head .logo img {{ width: 100%; height: auto; display: block; }}
        .fc-head .title {{ text-align: center; font-weight: 700; font-size: 15px; color: var(--tsm-blue); letter-spacing: .02em; }}
        .fc-head .sub {{ text-align: center; font-weight: 700; color: #3d4752; }}
        .fc-head .k {{ width: 11%; font-weight: 700; background: #f1f4f7; }}
        .fc-head .v {{ width: 15%; }}
        .fc-cap {{ margin: 0 0 6px; padding: 4px 8px; border: 1px solid #1f2328; background: #f1f4f7; font-weight: 700; font-size: 10.5px; letter-spacing: .04em; }}
        .fc-data {{ width: 100%; border-collapse: collapse; margin-bottom: 14px; }}
        .fc-data td {{ border: 1px solid #1f2328; padding: 5px 8px; text-transform: uppercase; }}
        .fc-data .k {{ width: 14%; font-weight: 700; text-transform: none; background: #fafbfc; }}
        .fc-photos {{ width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 12px; }}
        .fc-photos td {{ border: 1px solid #1f2328; padding: 4px; vertical-align: top; }}
        .fc-photos .proc td {{ background: var(--tsm-blue); color: #fff; font-weight: 700; font-size: 10.5px; letter-spacing: .04em; padding: 4px 8px; }}
        .fc-photos .img {{ height: 165px; }}
        .fc-photos .img img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
        .fc-photos .lbl {{ padding: 3px 6px; font-size: 9.5px; font-weight: 700; background: #fafbfc; }}
        .fc-photos .lbl span {{ color: #5a6470; font-weight: 400; }}
        .fc-photos tbody {{ page-break-inside: avoid; break-inside: avoid; }}

        /* ---- Avance · Mosaico ---- */
        .mo-head {{ display: grid; grid-template-columns: 22% minmax(0, 1fr) 30%; align-items: stretch; border: 1px solid var(--tsm-blue); }}
        .mo-logo {{ display: flex; align-items: center; justify-content: center; padding: 12px; border-right: 1px solid var(--tsm-blue); }}
        .mo-head img {{ max-height: 72px; width: 100%; height: auto; object-fit: contain; display: block; }}
        .mo-head strong {{ font-size: 16px; color: var(--tsm-blue); }}
        .mo-head .mo-control {{ align-self: center; justify-self: stretch; margin: 12px; }}
        .mo-control {{ border-collapse: collapse; font-size: 9.5px; }}
        .mo-control th {{ padding: 4px 6px; border: 1px solid var(--tsm-blue); background: var(--tsm-blue); color: #fff; font-size: 9px; font-weight: 700; text-align: left; }}
        .mo-control td {{ padding: 4px 6px; border: 1px solid var(--tsm-blue); color: #1f2328; font-size: 9px; font-weight: 600; }}
        .mo-bars {{ display: flex; height: 5px; margin-bottom: 16px; }}
        .mo-bars i {{ display: block; }}
        .mo-bars i:first-child {{ flex: 7; background: var(--tsm-blue); }}
        .mo-bars i:last-child {{ flex: 3; background: var(--tsm-red); }}
        .mo-title {{ display: grid; align-content: center; gap: 8px; min-width: 0; padding: 16px 12px; border-right: 1px solid var(--tsm-blue); text-align: center; }}
        .mo-title h1 {{ margin: 0; color: var(--tsm-blue); font-size: 18px; font-weight: 800; letter-spacing: -.01em; line-height: 1.2; }}
        .mo-title p {{ margin: 0; color: #3d4752; font-weight: 700; font-size: 8.5px; letter-spacing: .06em; }}
        .mo-data {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px 20px; margin: 0 0 16px; padding: 16px; background: #f3f5f7; }}
        .mo-data small {{ display: block; color: #6a7580; font-size: 8.5px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; }}
        .mo-data span {{ display: block; font-weight: 700; text-transform: uppercase; overflow-wrap: anywhere; }}
        .mo-proc {{ margin-bottom: 14px; }}
        .mo-grid {{ position: relative; display: grid; gap: 6px; page-break-inside: avoid; break-inside: avoid; }}
        .mo-grid.n1 {{ grid-template-columns: 1fr; grid-template-rows: 300px; }}
        .mo-grid.n2 {{ grid-template-columns: 1fr 1fr; grid-template-rows: 200px; }}
        .mo-grid.n3 {{ grid-template-columns: 1.6fr 1fr; grid-template-rows: 120px 120px; }}
        .mo-grid.n3 .big {{ grid-row: span 2; }}
        .mo-grid.rest {{ grid-template-columns: repeat(3, 1fr); grid-auto-rows: 140px; margin-top: 6px; }}
        .mo-grid div {{ overflow: hidden; background: #eef1f4; }}
        .mo-grid img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
        .mo-tag {{ position: absolute; left: 8px; top: 8px; z-index: 1; padding: 4px 10px; background: var(--tsm-blue); color: #fff; font-weight: 800; font-size: 10.5px; letter-spacing: .04em; text-transform: uppercase; }}
        .mo-tag i {{ font-style: normal; color: #ff9aa0; margin-right: 6px; }}

        /* ---- Descripción de un proceso (las tres plantillas) ---- */
        .process-note {{ margin: -2px 0 14px; padding: 6px 10px; border: var(--photo-border) solid var(--border-color); border-top: 0; font-size: 10.5px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }}
        .process-note b, .fc-note b, .mo-note b {{ color: var(--tsm-blue); }}
        .fc-photos .fc-note td {{ padding: 5px 8px; font-size: 10px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }}
        .mo-note {{ margin: 6px 0 0; padding: 6px 10px; border-left: 3px solid var(--tsm-blue); background: #f3f5f7; font-size: 10.5px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }}

        tfoot {{ display: table-footer-group; }}
        .footer-spacer {{ height: 40px; background: transparent; }}
        .footer-wrapper {{ width: 100%; background: white; padding-top: 10px; }}
        .footer-table {{ width: 100%; border-collapse: collapse; }}
        .footer-brand {{ font-size: 11px; font-weight: 700; color: var(--tsm-blue); width: 40%; }}
        .footer-contact {{ font-size: 9px; color: #555; text-align: right; width: 60%; line-height: 1.3; }}
        .footer-contact a {{ color: inherit; text-decoration: none; }}
        .footer-bars {{ display: flex; height: 6px; margin-top: 6px; }}
        .bar-blue {{ background: var(--tsm-blue); flex: 7; }}
        .bar-red {{ background: var(--tsm-red); flex: 3; }}

        @media print {{
            body {{ background: white; padding: 0; display: block; }}
            .btn-flotante {{ display: none !important; }}
            .hoja-preview {{ width: 100%; padding: 0; box-shadow: none; margin: 0; }}
            html, body {{ -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }}
            .footer-wrapper {{
                position: fixed !important;
                bottom: 0 !important;
                left: 0 !important;
                right: 0 !important;
                width: 100% !important;
                padding: 0 !important;
                margin: 0 !important;
                background-color: white !important;
                z-index: 9999 !important;
                box-sizing: border-box !important;
            }}
        }}
    """


def _render_header(ot: dict, logo_data_uri: str, product_name: str, organization_name: str) -> str:
    """Cabecera del formato.

    El recuadro de control lleva exactamente tres datos —CÓDIGO, VERSIÓN y
    FECHA— que son los del formato, no los de la impresión. La fecha en que
    se generó el documento no forma parte de él: aparecía como una cuarta
    línea «GENERADO» y se retiró, así que la cabecera ya no la recibe.
    """
    logo_uri = _esc_data_uri(logo_data_uri)
    brand_alt = _esc(organization_name or product_name)
    if logo_uri:
        logo_html = f'<img src="{logo_uri}" alt="{brand_alt}">'
    else:
        logo_html = f'<strong>{_esc((product_name or DEFAULT_ORGANIZATION_NAME).upper())}</strong>'

    return f'''
        <div class="header-box">
            <div class="header-logo">{logo_html}</div>
            <div class="header-title">
                <h1>{_esc(REPORT_TITLE)}</h1>
                <p>{_esc(REPORT_SUBTITLE)}</p>
            </div>
            <div class="header-meta">
                <div><strong>CÓDIGO:</strong> {_esc(DOCUMENT_CODE)}</div>
                <div><strong>VERSIÓN:</strong> {_esc(DOCUMENT_VERSION)}</div>
                <div><strong>FECHA:</strong> {_esc(DOCUMENT_REVISION_DATE)}</div>
            </div>
        </div>

        <div class="section-title-box"><span class="num">A.</span><span>DATOS GENERALES DEL PROYECTO</span></div>

        <table class="data-table">
            <tr>
                <td class="label">CLIENTE:</td>
                <td class="value">{_esc(ot.get('cliente'))}</td>
                <td class="label">SITE:</td>
                <td class="value">{_esc(ot.get('site') or '-')}</td>
            </tr>
            <tr>
                <td class="label">ESTRUCTURA:</td>
                <td class="value">{_esc(ot.get('descripcion'))}</td>
                <td class="label">ORDEN (OT):</td>
                <td class="value">{_esc(ot.get('ot'))}</td>
            </tr>
            <tr>
                <td class="label">PROCESO:</td>
                <td class="value">{_esc(ot.get('proceso', 'REPORTE DE PROCESOS'))}</td>
                <td class="label">FECHA INICIO:</td>
                <td class="value">{_esc(ot.get('fecha_iniciado'))}</td>
            </tr>
        </table>

        <div class="section-title-box"><span class="num">B.</span><span>REGISTRO FOTOGRÁFICO</span></div>
    '''


def _render_photo(imagen: dict) -> str:
    src = _esc_data_uri((imagen or {}).get('url'))
    if not src:
        return ''
    return f'<div class="photo-cell"><img src="{src}" alt="Evidencia fotográfica"></div>'


def _render_photo_row(imagenes) -> str:
    cells = ''.join(_render_photo(imagen) for imagen in imagenes)
    return f'<div class="photo-grid">{cells}</div>'


def _render_process_footer(index: int, nombre: str) -> str:
    badge = _esc(f'{index:02d}.')
    title = _esc(_clean_process_name(nombre))
    return (
        '<div class="process-footer">'
        f'<span class="badge">{badge}</span>'
        f'<span class="title">{title}</span>'
        '</div>'
    )


def _render_process_block(index: int, proceso: dict) -> str:
    imagenes = (proceso or {}).get('imagenes') or []
    rows = _chunk(imagenes, PHOTOS_PER_ROW)
    if not rows:
        return ''

    parts = [_render_photo_row(row) for row in rows[:-1]]
    last_row_html = _render_photo_row(rows[-1])
    footer_html = _render_process_footer(index, (proceso or {}).get('nombre'))
    description = _description_of(proceso)
    note_html = (
        f'<div class="process-note"><b>Descripción:</b> {_esc(description)}</div>'
        if description else ''
    )
    parts.append(f'<div class="keep-together">{last_row_html}{footer_html}{note_html}</div>')

    return f'<div class="process-block">{"".join(parts)}</div>'


def _logo_html(logo_data_uri: str, product_name: str, organization_name: str) -> str:
    logo_uri = _esc_data_uri(logo_data_uri)
    if logo_uri:
        return f'<img src="{logo_uri}" alt="{_esc(organization_name or product_name)}">'
    return f'<strong>{_esc((product_name or DEFAULT_ORGANIZATION_NAME).upper())}</strong>'


def _general_data(ot: dict):
    """Los mismos seis datos del formato histórico, en el mismo orden.

    El site sale del Packing List de la OT o de lo que la persona escribió; sin
    él se imprime «-», como en el formato de proceso, en lugar de inventarlo.
    """
    return (
        ('Cliente', ot.get('cliente')),
        ('Site', ot.get('site') or '-'),
        ('Estructura', ot.get('descripcion')),
        ('Orden (OT)', ot.get('ot')),
        ('Proceso', ot.get('proceso', PROGRESS_PROCESS_LABEL)),
        ('Fecha inicio', ot.get('fecha_iniciado')),
    )


def _photo_img(imagen: dict) -> str:
    src = _esc_data_uri((imagen or {}).get('url'))
    return f'<img src="{src}" alt="Evidencia fotográfica">' if src else ''


def _description_of(proceso: dict) -> str:
    return str((proceso or {}).get('descripcion') or '').strip()


def _photos_of(proceso: dict) -> list:
    return [imagen for imagen in ((proceso or {}).get('imagenes') or []) if _photo_img(imagen)]


# --- Avance · Formato controlado ---------------------------------------------

def _render_form_header(logo_data_uri: str, product_name: str, organization_name: str) -> str:
    control = PROGRESS_FORMATS[TEMPLATE_PROGRESS_FORM]
    logo_html = _logo_html(logo_data_uri, product_name, organization_name)
    return (
        '<table class="fc-head">'
        f'<tr><td class="logo" rowspan="3">{logo_html}</td>'
        f'<td class="title">{_esc(PROGRESS_REPORT_TITLE)}</td>'
        f'<td class="k">Código</td><td class="v">{_esc(control["code"])}</td></tr>'
        f'<tr><td class="sub">{_esc(REPORT_SUBTITLE)}</td>'
        f'<td class="k">Versión</td><td class="v">{_esc(control["version"])}</td></tr>'
        '<tr><td class="sub">ÁREA: PRODUCCIÓN</td>'
        f'<td class="k">Fecha</td><td class="v">{_esc(control["date"])}</td></tr>'
        '</table>'
    )


def _render_form_process(index: int, proceso: dict) -> str:
    imagenes = _photos_of(proceso)
    if not imagenes:
        return ''
    name = _esc(_clean_process_name((proceso or {}).get('nombre')))
    chunks = []
    for chunk_index, chunk in enumerate(_chunk(imagenes, PHOTOS_PER_ROW)):
        cells = ''.join(f'<td><div class="img">{_photo_img(imagen)}</div></td>' for imagen in chunk)
        labels = ''.join(
            f'<td class="lbl">Foto {index:02d}.{chunk_index * PHOTOS_PER_ROW + position} '
            f'<span>· {name}</span></td>'
            for position, _ in enumerate(chunk, start=1)
        )
        empty = PHOTOS_PER_ROW - len(chunk)
        cells += '<td></td>' * empty
        labels += '<td class="lbl"></td>' * empty
        # Cada fila de fotos viaja con su rótulo: una hoja no los separa.
        chunks.append(f'<tbody><tr>{cells}</tr><tr>{labels}</tr></tbody>')
    description = _description_of(proceso)
    if description:
        chunks.append(
            f'<tbody class="fc-note"><tr><td colspan="{PHOTOS_PER_ROW}">'
            f'<b>Descripción:</b> {_esc(description)}</td></tr></tbody>'
        )
    return (
        '<table class="fc-photos">'
        f'<thead><tr class="proc"><td colspan="{PHOTOS_PER_ROW}">{index:02d}. {name}</td></tr></thead>'
        f'{"".join(chunks)}</table>'
    )


def _render_form_body(ot: dict, processes) -> str:
    pairs = _general_data(ot)
    rows = ''.join(
        '<tr>'
        f'<td class="k">{_esc(pairs[i][0])}</td><td>{_esc(pairs[i][1])}</td>'
        f'<td class="k">{_esc(pairs[i + 1][0])}</td><td>{_esc(pairs[i + 1][1])}</td>'
        '</tr>'
        for i in range(0, len(pairs), 2)
    )
    blocks = ''.join(
        _render_form_process(index, proceso)
        for index, proceso in enumerate(processes or (), start=1)
    )
    return (
        '<div class="fc-cap">A. DATOS GENERALES DEL PROYECTO</div>'
        f'<table class="fc-data">{rows}</table>'
        '<div class="fc-cap">B. REGISTRO FOTOGRÁFICO</div>'
        f'{blocks}'
    )


# --- Avance · Mosaico -----------------------------------------------------------

def _render_mosaic_header(logo_data_uri: str, product_name: str, organization_name: str) -> str:
    control = PROGRESS_FORMATS[TEMPLATE_PROGRESS_MOSAIC]
    return (
        '<div class="mo-head">'
        f'<div class="mo-logo">{_logo_html(logo_data_uri, product_name, organization_name)}</div>'
        # El título va en la cabecera, entre el logo y el cuadro de control:
        # así se lee desde arriba y se repite en cada hoja impresa.
        '<div class="mo-title"><h1>Avance fotográfico<br>de producción</h1>'
        f'<p>{_esc(REPORT_SUBTITLE)}</p></div>'
        '<table class="mo-control">'
        f'<tr><th>CÓDIGO</th><td>{_esc(control["code"])}</td></tr>'
        f'<tr><th>VERSIÓN</th><td>{_esc(control["version"])}</td></tr>'
        f'<tr><th>FECHA</th><td>{_esc(control["date"])}</td></tr>'
        '</table></div>'
        # Franja azul y roja: el mismo cierre que el pie, arriba.
        '<div class="mo-bars"><i></i><i></i></div>'
    )


def _render_mosaic_process(index: int, proceso: dict) -> str:
    """La primera foto en grande y hasta dos al costado; el resto, de a tres."""
    imagenes = _photos_of(proceso)
    if not imagenes:
        return ''
    name = _esc(_clean_process_name((proceso or {}).get('nombre')))
    lead, rest = imagenes[:3], imagenes[3:]
    tiles = ''.join(
        f'<div class="{"big" if position == 0 else ""}">{_photo_img(imagen)}</div>'
        for position, imagen in enumerate(lead)
    )
    parts = [
        f'<div class="mo-grid n{len(lead)}">'
        f'<span class="mo-tag"><i>{index:02d}</i>{name}</span>{tiles}</div>'
    ]
    for chunk in _chunk(rest, PHOTOS_PER_ROW):
        cells = ''.join(f'<div>{_photo_img(imagen)}</div>' for imagen in chunk)
        parts.append(f'<div class="mo-grid rest">{cells}</div>')
    description = _description_of(proceso)
    if description:
        parts.append(f'<p class="mo-note"><b>Descripción:</b> {_esc(description)}</p>')
    return f'<div class="mo-proc">{"".join(parts)}</div>'


def _render_mosaic_body(ot: dict, processes) -> str:
    data = ''.join(
        f'<div><small>{_esc(label)}</small><span>{_esc(value)}</span></div>'
        for label, value in _general_data(ot)
    )
    procs = ''.join(
        _render_mosaic_process(index, proceso)
        for index, proceso in enumerate(processes or (), start=1)
    )
    # Los datos van sólo en la primera hoja; lo que se repite en cada hoja
    # es la cabecera, con el título.
    return f'<div class="mo-data">{data}</div>{procs}'


def _render_footer(organization_name: str, organization_website: str, organization_contact: str, product_name: str) -> str:
    return f'''
        <div class="footer-spacer"></div>
        <div class="footer-wrapper">
            <table class="footer-table">
                <tr>
                    <td class="footer-brand">TOP SOLUTION METAL S.A.C.</td>
                    <td class="footer-contact">
                        Planta: Urb. Fundo, Av. Chacra Cerro MZ c, Comas 15316<br>
                        Web: www.topsolutionmetal.com | Email: roxana.cardenas@topsolutionmetal.com
                    </td>
                </tr>
            </table>
            <div class="footer-bars"><div class="bar-blue"></div><div class="bar-red"></div></div>
        </div>
    '''


def _render_print_button() -> str:
    return f'''
        <button type="button" class="no-print btn-flotante" data-photo-report-print title="{_esc(PRINT_BUTTON_TITLE)}">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            {_esc(PRINT_BUTTON_LABEL)}
        </button>
    '''


def _page_shell(title: str, body_html: str) -> str:
    return (
        '<!DOCTYPE html>'
        '<html lang="es"><head><meta charset="UTF-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<title>{_esc(title)}</title>'
        f'<style>{_report_css()}</style>'
        f'</head><body>{body_html}</body></html>'
    )


def build_photo_report_html(
    ot: dict,
    processes: list,
    logo_data_uri: str = '',
    # Se sigue aceptando porque el llamador la calcula, pero el formato no
    # imprime la fecha de generación: su cabecera sólo lleva la del formato.
    generated_at: str = '',
    *,
    organization_name: str = DEFAULT_ORGANIZATION_NAME,
    organization_website: str = DEFAULT_ORGANIZATION_WEBSITE,
    organization_contact: str = '',
    product_name: str = DEFAULT_ORGANIZATION_NAME,
    template: str = TEMPLATE_BY_PROCESS,
) -> str:
    """Ensambla el documento HTML autocontenido del reporte fotográfico.

    Ninguna dependencia de Flask/Jinja: recibe únicamente datos ya resueltos
    por el llamador. Toda cadena proveniente de datos de usuario (descripción
    de la OT, fecha/estructura personalizadas, nombres de proceso, etiquetas)
    se escapa mediante `_esc`/`_esc_data_uri`/`_esc_http_url` antes de
    interpolarse.
    """
    ot = ot or {}
    if template not in REPORT_TEMPLATES:
        raise ValueError(f'Plantilla de reporte desconocida: {template!r}')

    if template == TEMPLATE_PROGRESS_FORM:
        header_html = _render_form_header(logo_data_uri, product_name, organization_name)
        content_html = _render_form_body(ot, processes)
    elif template == TEMPLATE_PROGRESS_MOSAIC:
        header_html = _render_mosaic_header(logo_data_uri, product_name, organization_name)
        content_html = _render_mosaic_body(ot, processes)
    else:
        header_html = _render_header(ot, logo_data_uri, product_name, organization_name)
        content_html = ''.join(
            _render_process_block(index, proceso)
            for index, proceso in enumerate(processes or (), start=1)
        )

    # El reporte por proceso lleva la cabecera una sola vez. Las plantillas de
    # avance conservan su membrete repetido en cada hoja.
    if template == TEMPLATE_BY_PROCESS:
        heading = f'<tbody class="report-heading"><tr><td>{header_html}</td></tr></tbody>'
    else:
        heading = f'<thead><tr><td>{header_html}</td></tr></thead>'
    body_html = (
        _render_print_button()
        + '<div class="hoja-preview"><table class="main-wrapper">'
        + heading
        + f'<tbody><tr><td>{content_html}</td></tr></tbody>'
        + f'<tfoot><tr><td>{_render_footer(organization_name, organization_website, organization_contact, product_name)}</td></tr></tfoot>'
        + '</table></div>'
    )

    title = f"Reporte {product_name or DEFAULT_ORGANIZATION_NAME} - OT {ot.get('ot', '')}"
    return _page_shell(title, body_html)
