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
            text-align: center;
            padding: 5px 15px;
            display: flex;
            flex-direction: column;
            justify-content: center;
        }}

        .header-title h1 {{ margin: 0; color: var(--tsm-blue); font-size: 16px; font-weight: 700; white-space: nowrap; }}
        .header-title p {{ margin: 2px 0 0; font-size: 11px; color: #555; font-weight: 700; }}

        .header-meta {{
            width: 20%;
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
                <td class="value">-</td>
            </tr>
            <tr>
                <td class="label">ESTRUCTURA:</td>
                <td class="value">{_esc(ot.get('descripcion'))}</td>
                <td class="label">ORDEN (OT):</td>
                <td class="value">{_esc(ot.get('ot'))}</td>
            </tr>
            <tr>
                <td class="label">PROCESO:</td>
                <td class="value">REPORTE DE PROCESOS</td>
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
    parts.append(f'<div class="keep-together">{last_row_html}{footer_html}</div>')

    return f'<div class="process-block">{"".join(parts)}</div>'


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
        <button class="no-print btn-flotante" onclick="window.print()" title="{_esc(PRINT_BUTTON_TITLE)}">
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
) -> str:
    """Ensambla el documento HTML autocontenido del reporte fotográfico.

    Ninguna dependencia de Flask/Jinja: recibe únicamente datos ya resueltos
    por el llamador. Toda cadena proveniente de datos de usuario (descripción
    de la OT, fecha/estructura personalizadas, nombres de proceso, etiquetas)
    se escapa mediante `_esc`/`_esc_data_uri`/`_esc_http_url` antes de
    interpolarse.
    """
    ot = ot or {}
    process_blocks = ''.join(
        _render_process_block(index, proceso)
        for index, proceso in enumerate(processes or (), start=1)
    )

    body_html = (
        _render_print_button()
        + '<div class="hoja-preview"><table class="main-wrapper">'
        + f'<thead><tr><td>{_render_header(ot, logo_data_uri, product_name, organization_name)}</td></tr></thead>'
        + f'<tbody><tr><td>{process_blocks}</td></tr></tbody>'
        + f'<tfoot><tr><td>{_render_footer(organization_name, organization_website, organization_contact, product_name)}</td></tr></tfoot>'
        + '</table></div>'
    )

    title = f"Reporte {product_name or DEFAULT_ORGANIZATION_NAME} - OT {ot.get('ot', '')}"
    return _page_shell(title, body_html)
