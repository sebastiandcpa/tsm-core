"""Reusable OT control documents, matching the four approved production sheets.

These are presentation snapshots. No production, stock or packing-list writes.
"""
import math
from functools import lru_cache

from services.written_report_builder import _env, validate_written_report

CONTROL_REPORTS = {
    'weekly': 'Reporte semanal de avance',
    'evidence': 'Evidencia fotográfica',
    'manufacturing': 'Estado de fabricación',
    'logistics': 'Estado logístico',
}
PHOTO_KINDS = ('weekly', 'evidence')
SUPPLY_STATES = ('Por confirmar', 'Disponible', 'Parcial', 'Pendiente', 'No aplica')
COMPONENT_LIMIT = 1000


def validate_control_report(value, kind, *, allow_empty=False):
    if kind not in CONTROL_REPORTS or not isinstance(value, dict):
        raise ValueError('El tipo de informe no es válido.')
    # Retain the shared limits and escaping contract of the existing editors.
    report = validate_written_report(value, 'production', allow_empty=True)
    for key, limit in (('lot', 150), ('photoContext', 1000), ('scope', 2000),
                       ('criteria', 2000), ('packingName', 200)):
        text = value.get(key, '')
        if not isinstance(text, str) or len(text) > limit:
            raise ValueError('Revisa la extensión de los datos del informe.')
        report[key] = text.strip()
    percent = value.get('progressPercent', '')
    if not isinstance(percent, str) or len(percent) > 10:
        raise ValueError('El avance debe estar entre 0 y 100 %.')
    if percent.strip():
        try:
            number = float(percent.replace(',', '.'))
        except ValueError:
            raise ValueError('El avance debe estar entre 0 y 100 %.') from None
        if not math.isfinite(number) or not 0 <= number <= 100:
            raise ValueError('El avance debe estar entre 0 y 100 %.')
        report['progressPercent'] = f'{number:g}'
    else:
        report['progressPercent'] = ''
    crop = value.get('cropBottom', 12)
    if isinstance(crop, bool) or not isinstance(crop, (int, float)) or not math.isfinite(crop) or not 0 <= crop <= 40:
        raise ValueError('El recorte inferior admite de 0 a 40 %.')
    report['cropBottom'] = crop
    report['photos'] = []
    if kind in PHOTO_KINDS:
        report['photos'] = validate_written_report(
            {**value, 'template': 'avance_fichas'}, 'progress',
            allow_empty=allow_empty or kind == 'weekly',
        )['photos']
        for photo, source in zip(report['photos'], value.get('photos', [])):
            prepared = source.get('prepared', False)
            if not isinstance(prepared, bool):
                raise ValueError('La edición de la fotografía no es válida.')
            photo['prepared'] = prepared
    components = value.get('components', []) if kind == 'logistics' else []
    if not isinstance(components, list) or len(components) > COMPONENT_LIMIT:
        raise ValueError(f'El informe admite hasta {COMPONENT_LIMIT} componentes.')
    report['components'] = []
    for row in components:
        if not isinstance(row, dict):
            raise ValueError('Revisa los componentes del packing list.')
        clean = {}
        for key, limit in (('mark', 150), ('quantity', 30), ('detail', 600), ('profile', 150), ('status', 40)):
            text = row.get(key, '')
            if not isinstance(text, str) or len(text) > limit:
                raise ValueError('Revisa los datos de los componentes.')
            clean[key] = text.strip()
        if clean['status'] not in SUPPLY_STATES:
            raise ValueError('Selecciona una disponibilidad válida para cada componente.')
        report['components'].append(clean)
    if not allow_empty:
        if not report['period']:
            raise ValueError('Indica el período del informe.')
        if kind != 'evidence' and not any((report['summary'], report['activities'],
                                          report['components'], report['next'], report['notes'])):
            raise ValueError('Completa el contenido antes de generar el informe.')
    report['template'] = kind
    return report


@lru_cache(maxsize=1)
def _css():
    from services.written_report_builder import _ROOT
    return (_ROOT / 'control.css').read_text(encoding='utf-8')


def build_control_report_html(report, kind, logo_base64, *, images=None, preview=False):
    logo = str(logo_base64 or '')
    if logo and not logo.startswith('data:image/'):
        logo = 'data:image/png;base64,' + logo
    return _env.get_template('control.html').render(
        report=report, kind=kind, title=CONTROL_REPORTS[kind], logo=logo,
        css=_css(), images=images or {}, preview=preview,
    )
