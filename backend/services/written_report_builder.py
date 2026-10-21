"""Approved progress/production documents. No Drive access or operational writes."""
import base64
from functools import lru_cache
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

PROGRESS_TEMPLATES = ('avance_fichas', 'avance_control', 'avance_dossier')
TEMPLATE_NAMES = dict(zip(PROGRESS_TEMPLATES, (
    'Fichas enmarcadas', 'Formato de control', 'Dossier de campo',
)))
_ROOT = Path(__file__).resolve().parent.parent / 'templates' / 'reports'
_env = Environment(loader=FileSystemLoader(str(_ROOT)), autoescape=select_autoescape(['html']))
_TEXT_LIMITS = {
    'client': 200, 'order': 50, 'structure': 500, 'period': 100,
    'date': 20, 'subject': 500, 'summary': 2000, 'pending': 2000,
    'next': 2000, 'notes': 3000, 'preparedBy': 150, 'validatedBy': 150,
}


def validate_written_report(value, kind, *, allow_empty=False):
    if kind not in ('progress', 'production') or not isinstance(value, dict):
        raise ValueError('El contenido del informe no es válido.')
    report = {}
    for key, limit in _TEXT_LIMITS.items():
        text = value.get(key, '')
        if not isinstance(text, str) or len(text) > limit:
            raise ValueError(f'Revisa el campo {key}: admite hasta {limit} caracteres.')
        report[key] = text.strip()
    for key in ('showPreparedBy', 'showValidatedBy'):
        flag = value.get(key, True)
        if not isinstance(flag, bool):
            raise ValueError('La opción de responsables no es válida.')
        report[key] = flag
    if kind == 'progress':
        template = value.get('template', PROGRESS_TEMPLATES[0])
        if template not in PROGRESS_TEMPLATES:
            raise ValueError('La plantilla de avance no es válida.')
        report['template'] = template
        photos = value.get('photos', [])
        if not isinstance(photos, list) or len(photos) > 40:
            raise ValueError('El informe admite hasta 40 fotografías.')
        if not photos and not allow_empty:
            raise ValueError('Selecciona al menos una fotografía.')
        report['photos'] = []
        seen = set()
        for photo in photos:
            if not isinstance(photo, dict):
                raise ValueError('La fotografía no es válida.')
            image_id = photo.get('id')
            if not isinstance(image_id, str) or not image_id or len(image_id) > 200 or image_id in seen:
                raise ValueError('Cada fotografía debe aparecer una sola vez.')
            seen.add(image_id)
            row = {'id': image_id}
            for key, limit in (('title', 150), ('description', 600)):
                text = photo.get(key, '')
                if not isinstance(text, str) or len(text) > limit:
                    raise ValueError(f'Cada {key} de fotografía admite hasta {limit} caracteres.')
                row[key] = text.strip()
            report['photos'].append(row)
    else:
        activities = value.get('activities', [])
        if not isinstance(activities, list) or len(activities) > 40:
            raise ValueError('El informe admite hasta 40 trabajos.')
        report['activities'] = []
        for row in activities:
            if not isinstance(row, dict):
                raise ValueError('El trabajo no es válido.')
            cleaned = {}
            for key, limit in (('item', 150), ('detail', 1000), ('status', 100)):
                text = row.get(key, '')
                if not isinstance(text, str) or len(text) > limit:
                    raise ValueError('Revisa la extensión de los trabajos realizados.')
                cleaned[key] = text.strip()
            if any(cleaned.values()):
                report['activities'].append(cleaned)
        if not allow_empty and not any((report['summary'], report['activities'], report['pending'], report['next'], report['notes'])):
            raise ValueError('Escribe el avance o agrega al menos un trabajo antes de generar el informe.')
    return report


@lru_cache(maxsize=1)
def _css():
    fonts = ''.join(
        "@font-face{font-family:Figtree;src:url(data:font/woff2;base64,"
        + base64.b64encode((_ROOT / 'fonts' / f'figtree-{weight}.woff2').read_bytes()).decode('ascii')
        + f") format('woff2');font-weight:{weight};font-display:swap}}"
        for weight in (400, 500, 600, 700)
    )
    return fonts + (_ROOT / 'documents.css').read_text(encoding='utf-8')


def build_written_report_html(report, kind, logo_base64, *, images=None, preview=False):
    # The final image map comes only from the existing validated OT image pipeline.
    # Previews emit identifiers; the browser attaches its own authenticated thumbnails.
    return _env.get_template(f'{kind}.html').render(
        report=report, logo=(logo_base64 if str(logo_base64).startswith('data:image/') else f'data:image/png;base64,{logo_base64}'), css=_css(), images=images or {},
        preview=preview, names=TEMPLATE_NAMES,
        classes=dict(zip(PROGRESS_TEMPLATES, ('framed-one', 'framed-four', 'framed-five'))),
    )
