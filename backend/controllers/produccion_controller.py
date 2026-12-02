import os
import re
import unicodedata
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from uuid import uuid4

from db_config import db
from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user, login_required
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload, selectinload
from utils.auth import permission_required, scope_edit_required
from utils.production_lifecycle_guard import production_write_guard
from utils.plant_time import plant_day

from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AsignacionPersonalProceso,
    AsignacionPersonalProcesoV5,
    AvanceElementoProceso,
    AvanceElementoProcesoV5,
    BitacoraOT,
    ComponenteOT,
    ComponenteOTV5,
    ImportacionPackingList,
    ImportacionPackingListV5,
    PackingList,
    PackingListV5,
    PersonalProduccion,
    ProcesoProduccion,
    RutaProceso,
    RutaProduccion,
    RutaProduccionOT,
    RutaVersion,
    RutaVersionProceso,
    utc_now,
)
from utils.production_schema import ensure_production_storage_schema
from services.production_metrics import (
    normalize_active_processes,
    normalize_process_weights,
    process_settings,
)
from services.production_progress import production_progress_summary
from utils.schema_capabilities import get_schema_capabilities
from services.production_execution_service import (
    ProductionExecutionError,
    ProductionExecutionService,
)
from services.scope_integrity import has_execution_history, has_operational_history
from services import notification_service
from services.packing_scope_service import link_lot, sync_lot_site
from services.ot_scope_service import ScopeError
from services.packing_progress_service import ProgressError


produccion_bp = Blueprint('produccion_bp', __name__)

EDITABLE_COMPONENT_FIELDS = {
    'marca',
    'cantidad',
    'descripcion',
    'longitud',
    'tipo',
    'estado_suministro',
    'operario',
    'fecha_realizacion',
    'fecha_inicio_real',
    'fecha_termino_real',
    'categoria',
    'subcategoria',
    'unidad',
    'ubicacion',
    'perfil',
    'material',
    'longitud_mm',
    'area_unitaria_m2',
    'area_total_m2',
    'peso_unitario_kg',
    'peso_total_kg',
    'hab_real',
    'arm_real',
    'sol_real',
    'lim_real',
    'lib_real',
    'gal_real',
    'are_real',
    'pin_real',
    'des_real',
    'alerta',
}

PROCESS_FIELDS = {
    'hab_real',
    'arm_real',
    'sol_real',
    'lim_real',
    'lib_real',
    'gal_real',
    'are_real',
    'pin_real',
    'des_real',
}

AUDIT_FIELD_LABELS = {
    'marca': 'marca',
    'cantidad': 'cantidad',
    'descripcion': 'descripción',
    'longitud': 'longitud',
    'tipo': 'tipo',
    'estado_suministro': 'estado de suministro',
    'operario': 'personal asignado',
    'fecha_realizacion': 'fecha de fabricación',
    'fecha_inicio_real': 'fecha de inicio del elemento',
    'fecha_termino_real': 'fecha de término del elemento',
    'categoria': 'categoría',
    'subcategoria': 'subcategoría',
    'unidad': 'unidad',
    'ubicacion': 'ubicación',
    'perfil': 'perfil',
    'material': 'material',
    'longitud_mm': 'longitud técnica',
    'area_unitaria_m2': 'área unitaria',
    'area_total_m2': 'área total',
    'peso_unitario_kg': 'peso unitario',
    'peso_total_kg': 'peso total',
    'hab_real': 'avance habilitado',
    'arm_real': 'avance armado',
    'sol_real': 'avance soldado',
    'lim_real': 'avance limpieza',
    'lib_real': 'avance liberación',
    'gal_real': 'avance galvanizado',
    'are_real': 'avance arenado',
    'pin_real': 'avance pintado',
    'des_real': 'avance despacho',
    'alerta': 'alerta',
}

ALLOWED_COMPONENT_TYPES = {
    'fab',
    'fabricacion',
    'p_template',
    'p_torre',
    'c_vida',
    'vientos',
    'suministro',
    'perneria',
    'otro',
}

ALLOWED_ITEM_CATEGORIES = {
    'FABRICACION',
    'PERNERIA',
    'SUMINISTRO',
    'OTRO',
}

LEGACY_PROCESS_FIELDS = {
    'hab': 'hab_real',
    'arm': 'arm_real',
    'sol': 'sol_real',
    'lim': 'lim_real',
    'lib': 'lib_real',
    'gal': 'gal_real',
    'are': 'are_real',
    'pin': 'pin_real',
    'des': 'des_real',
}

PROCESS_NAMES = {
    'hab': 'Habilitado',
    'arm': 'Armado',
    'sol': 'Soldadura',
    'lim': 'Limpieza',
    'lib': 'Liberación',
    'gal': 'Galvanizado',
    'are': 'Arenado',
    'pin': 'Pintado',
    'des': 'Despacho',
}

DECIMAL_ITEM_FIELDS = {
    'longitud_mm': (14, 3),
    'area_unitaria_m2': (14, 4),
    'area_total_m2': (14, 4),
    'peso_unitario_kg': (14, 4),
    'peso_total_kg': (14, 4),
}

ALLOWED_SUPPLY_STATES = {
    'Pendiente',
    'No requerido',
    'No comprado',
    'En compra',
    'Comprado',
    'En almacén',
    'Despachado',
}

MIN_TRACKING_CODE_LENGTH = 2
MAX_TRACKING_RESULTS = 200
MAX_IMPORT_COMPONENTS = max(
    1,
    int(os.environ.get('MAX_IMPORT_COMPONENTS', '5000')),
)
MAX_MESSAGE_LENGTH = max(
    100,
    int(os.environ.get('MAX_MESSAGE_LENGTH', '2000')),
)
REQUIRE_IMPORT_VERSION = os.environ.get(
    'REQUIRE_IMPORT_VERSION',
    'True',
).lower() == 'true'
REQUIRE_COMPONENT_VERSION = os.environ.get(
    'REQUIRE_COMPONENT_VERSION',
    'True',
).lower() == 'true'


class ValidationError(ValueError):
    pass


@produccion_bp.before_request
def _prepare_production_schema():
    ensure_production_storage_schema()


def _invalidate_operational_dashboard_cache():
    """Mantiene Catálogo, Dashboard y Almacén sincronizados tras guardar."""
    from controllers.mes_controller import invalidate_dashboard_cache

    invalidate_dashboard_cache()


def _get_json_object():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValidationError('El cuerpo JSON no es válido.')
    return data


def _coerce_int(value, field_name, minimum=0, maximum=1_000_000):
    if isinstance(value, bool):
        raise ValidationError(f'El campo {field_name} debe ser numérico.')
    try:
        parsed = int(value)
        numeric = Decimal(str(value))
        if not numeric.is_finite() or numeric != parsed:
            raise ValueError
    except (TypeError, ValueError, OverflowError, InvalidOperation):
        raise ValidationError(
            f'El campo {field_name} debe ser numérico.'
        ) from None
    if parsed < minimum or parsed > maximum:
        raise ValidationError(
            f'El campo {field_name} debe estar entre {minimum} y {maximum}.'
        )
    return parsed


def _coerce_optional_int(value, field_name, minimum=0, maximum=1_000_000):
    if value is None or value == '':
        return None
    return _coerce_int(
        value,
        field_name,
        minimum=minimum,
        maximum=maximum,
    )


def _coerce_optional_decimal(
        value,
        field_name,
        precision=14,
        scale=4,
        minimum=Decimal('0'),
):
    if value is None or value == '':
        return None
    if isinstance(value, bool):
        raise ValidationError(f'El campo {field_name} debe ser numérico.')
    try:
        parsed = Decimal(str(value).strip())
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError(
            f'El campo {field_name} debe ser numérico.'
        ) from None
    if not parsed.is_finite() or parsed < minimum:
        raise ValidationError(
            f'El campo {field_name} debe ser mayor o igual a {minimum}.'
        )
    maximum = (Decimal(10) ** (precision - scale)) - (
        Decimal(10) ** -scale
    )
    if parsed > maximum:
        raise ValidationError(
            f'El campo {field_name} supera el máximo permitido.'
        )
    quantum = Decimal(1).scaleb(-scale)
    rounded = parsed.quantize(quantum, rounding=ROUND_HALF_UP)
    if rounded > maximum:
        raise ValidationError(f'El campo {field_name} supera el máximo permitido.')
    return rounded


def _canonical_ot_code(value):
    """Normaliza OT 26-098, 26-0098 y 2026-0098 al código oficial."""
    raw = unicodedata.normalize('NFKC', str(value or '')).upper().strip()
    if not raw:
        return ''
    match = re.search(
        r'(?:\bOT\b|N[º°O.]?\s*O\.?\s*T\.?)?\s*'
        r'(20\d{2}|\d{2})\s*[-_/]\s*(\d{1,4})\b',
        raw,
    )
    if not match:
        return raw
    year = match.group(1)
    if len(year) == 2:
        year = f'20{year}'
    return f'{year}-{int(match.group(2)):04d}'


def _validate_import_ot(
        work_order,
        detected_codes,
        source_file=None,
        mismatch_confirmed=False,
):
    if detected_codes is None:
        return []
    if not isinstance(detected_codes, list):
        raise ValidationError('Los códigos OT detectados no son válidos.')
    canonical_codes = []
    for raw_code in detected_codes[:20]:
        code = _canonical_ot_code(raw_code)
        if code and code not in canonical_codes:
            canonical_codes.append(code)
    expected = _canonical_ot_code(work_order.ot)
    mismatches = [code for code in canonical_codes if code != expected]
    if mismatches:
        file_code = _canonical_ot_code(source_file)
        can_accept_stale_header = (
            mismatch_confirmed
            and file_code == expected
            and len(canonical_codes) == 1
        )
        if not can_accept_stale_header:
            raise ValidationError(
                'El Excel no corresponde a esta OT. Se esperaba '
                f'{expected}, pero se detectó {", ".join(mismatches)}.'
            )
    return canonical_codes, bool(mismatches)


def _classification(component_type, requested_category=None):
    legacy_type = str(component_type or 'fabricacion').strip().lower()
    requested = str(requested_category or '').strip().upper()
    if requested:
        if requested not in ALLOWED_ITEM_CATEGORIES:
            raise ValidationError('La categoría del elemento no es válida.')
        category = requested
    elif legacy_type in {'fab', 'fabricacion'}:
        category = 'FABRICACION'
    elif legacy_type in {'p_template', 'p_torre', 'perneria'}:
        category = 'PERNERIA'
    elif legacy_type in {'c_vida', 'vientos', 'suministro'}:
        category = 'SUMINISTRO'
    else:
        category = 'OTRO'

    subtype = {
        'p_template': 'TEMPLATE',
        'p_torre': 'TORRE',
        'c_vida': 'CABLE_DE_VIDA',
        'vientos': 'SISTEMA_DE_VIENTOS',
    }.get(legacy_type)
    return category, subtype


def _validated_import_metadata(data):
    raw = data.get('import_meta') or {}
    if not isinstance(raw, dict):
        raise ValidationError('Los metadatos de importación no son válidos.')
    warnings = raw.get('advertencias') or []
    if not isinstance(warnings, list):
        raise ValidationError('Las advertencias de importación no son válidas.')
    mismatch_confirmed = raw.get('ot_diferencia_confirmada', False)
    if not isinstance(mismatch_confirmed, bool):
        raise ValidationError(
            'La confirmación de diferencia de OT no es válida.'
        )
    changes = raw.get('ajustes') or []
    if not isinstance(changes, list) or len(changes) > 5000 or any(not isinstance(row, dict) for row in changes):
        raise ValidationError('Los ajustes de la vista previa no son válidos.')
    scope = raw.get('alcance_fabricacion')
    if scope is not None:
        if not isinstance(scope, dict) or scope.get('base') not in ('total', 'estructura'):
            raise ValidationError('Indica si las cantidades del Excel son totales o por estructura.')
        units = _coerce_optional_int(scope.get('estructuras'), 'estructuras', minimum=1, maximum=100000)
        if scope['base'] == 'estructura' and units is None:
            raise ValidationError('Indica cuántas estructuras se fabricarán.')
        scope = {'base': scope['base'], 'estructuras': units}
    progress_only = raw.get('avance_sin_ruta', False)
    if type(progress_only) is not bool:
        raise ValidationError('La modalidad de Avance no es válida.')
    return {
        'ajustes': changes,
        'alcance_fabricacion': scope,
        'avance_sin_ruta': progress_only,
        'schema_version': _coerce_optional_int(
            raw.get('schema_version'),
            'schema_version',
            minimum=1,
            maximum=10,
        ) or 1,
        'archivo': _coerce_text(raw.get('archivo'), 'archivo', 255),
        'hoja': _coerce_text(raw.get('hoja'), 'hoja', 100),
        'site': _coerce_text(raw.get('site'), 'site', 150),
        'ruta_codigo': _coerce_text(
            raw.get('ruta_codigo'), 'ruta_codigo', 40
        ).upper(),
        'ot_detectadas': raw.get('ot_detectadas') or [],
        'ot_diferencia_confirmada': mismatch_confirmed,
        'advertencias': [
            _coerce_text(item, 'advertencia', 500)
            for item in warnings[:50]
            if str(item or '').strip()
        ],
    }


def _coerce_text(value, field_name, maximum, required=False):
    parsed = '' if value is None else str(value).strip()
    if required and not parsed:
        raise ValidationError(f'El campo {field_name} es obligatorio.')
    if len(parsed) > maximum:
        raise ValidationError(
            f'El campo {field_name} supera el máximo de {maximum} caracteres.'
        )
    return parsed


def _coerce_optional_date(value, field_name):
    if value is None or value == '':
        return None
    if not isinstance(value, str):
        raise ValidationError(f'El campo {field_name} debe ser una fecha.')
    try:
        return date.fromisoformat(value.strip())
    except ValueError:
        raise ValidationError(
            f'El campo {field_name} debe tener formato AAAA-MM-DD.'
        ) from None


def _validate_real_period(start_value, end_value):
    start_date = _coerce_optional_date(start_value, 'fecha_inicio_real')
    end_date = _coerce_optional_date(end_value, 'fecha_termino_real')
    if start_date and end_date and end_date < start_date:
        raise ValidationError(
            'La fecha real de término no puede ser anterior al inicio.'
        )
    return start_date, end_date


def _coerce_personnel_ids(value, field_name):
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValidationError(f'El campo {field_name} debe ser una lista.')
    parsed = []
    seen = set()
    for item in value:
        personnel_id = _coerce_int(item, field_name, minimum=1)
        if personnel_id in seen:
            continue
        seen.add(personnel_id)
        parsed.append(personnel_id)
    return parsed


def _personnel_key(value):
    normalized = unicodedata.normalize('NFKD', str(value or ''))
    without_accents = ''.join(
        character
        for character in normalized
        if not unicodedata.combining(character)
    )
    return re.sub(r'\s+', ' ', without_accents).strip().casefold()


def _get_or_create_personnel(name):
    clean_name = _coerce_text(name, 'nombre del personal', 120, required=True)
    key = _personnel_key(clean_name)
    if not key:
        raise ValidationError('El nombre del personal no es válido.')

    person = PersonalProduccion.query.filter_by(nombre_clave=key).first()
    if person is None:
        person = PersonalProduccion(
            nombre=clean_name,
            nombre_clave=key,
        )
        db.session.add(person)
        db.session.flush()
    return person


def _canonicalize_personnel_assignments(raw_value):
    raw_value = _coerce_text(raw_value, 'operario', 500)
    if not raw_value:
        return ''

    canonical_segments = []
    for raw_segment in raw_value.split('|'):
        segment = raw_segment.strip()
        if not segment:
            continue
        if ':' in segment:
            process_key, raw_names = segment.split(':', 1)
            process_key = process_key.strip().lower()
        else:
            process_key, raw_names = 'general', segment

        names = []
        seen = set()
        for raw_name in re.split(r'[,;\n]+', raw_names):
            raw_name = raw_name.strip()
            if not raw_name:
                continue
            person = _get_or_create_personnel(raw_name)
            if person.nombre_clave in seen:
                continue
            seen.add(person.nombre_clave)
            names.append(person.nombre)
        if names:
            canonical_segments.append(
                f'{process_key}:{", ".join(names)}'
            )

    canonical = '|'.join(canonical_segments)
    if len(canonical) > 500:
        raise ValidationError(
            'La asignación de personal supera el máximo de 500 caracteres.'
        )
    return canonical


def _personnel_assignment_segments(canonical_value):
    """Devuelve pares proceso/persona desde el espejo de compatibilidad."""
    assignments = []
    for raw_segment in str(canonical_value or '').split('|'):
        segment = raw_segment.strip()
        if not segment:
            continue
        if ':' in segment:
            process_key, raw_names = segment.split(':', 1)
            process_key = process_key.strip().lower()
        else:
            process_key, raw_names = 'general', segment
        for raw_name in raw_names.split(','):
            name = raw_name.strip()
            if name:
                assignments.append((process_key, name))
    return assignments


def _sync_personnel_assignments(component, canonical_value, user_id):
    """Sincroniza el texto V1 con la relación normalizada pieza/proceso/persona."""
    progress_rows = AvanceElementoProceso.query.filter_by(
        componente_id=component.id,
    ).all()
    progress_by_code = {
        row.proceso.codigo: row
        for row in progress_rows
        if row.proceso is not None
    }
    progress_ids = [row.id for row in progress_rows]
    if progress_ids:
        AsignacionPersonalProceso.query.filter(
            AsignacionPersonalProceso.avance_id.in_(progress_ids)
        ).delete(synchronize_session=False)

    seen = set()
    for process_key, name in _personnel_assignment_segments(canonical_value):
        progress = progress_by_code.get(process_key)
        if progress is None:
            process = ProcesoProduccion.query.filter_by(
                codigo=process_key,
                activo=True,
            ).one_or_none()
            if process is None:
                # Los valores generales V1 se conservan solo en el espejo.
                continue
            applies = process_key in _component_process_sequence(component)
            values = dict(
                componente_id=component.id,
                proceso_id=process.id,
                orden=process.orden,
                aplica=applies,
                cantidad_completada=None,
                actualizado_por_id=user_id,
            )
            # Sin la guarda, esto creaba la fila por la clase base, donde
            # ``estado`` ni siquiera está mapeada: el INSERT omitía la columna
            # y la base aplicaba su server_default 'PENDIENTE'. Con ``aplica``
            # en falso eso viola ``ck_avance_omitido_v5`` —«aplica OR estado =
            # 'OMITIDO'»—, que la base real impone desde la revisión 0024, así
            # que la asignación fallaba con IntegrityError en cuanto tocaba un
            # proceso que la pieza no atraviesa. Es la misma forma que ya usa
            # ``_normalized_progress_rows``.
            if get_schema_capabilities().supports_v5_production_execution:
                values['estado'] = 'PENDIENTE' if applies else 'OMITIDO'
                progress = AvanceElementoProcesoV5(**values)
            else:
                progress = AvanceElementoProceso(**values)
            db.session.add(progress)
            db.session.flush()
            progress_by_code[process_key] = progress
        person = _get_or_create_personnel(name)
        assignment_key = (progress.id, person.id)
        if assignment_key in seen:
            continue
        seen.add(assignment_key)
        assignment = dict(
            avance_id=progress.id,
            personal_id=person.id,
            asignado_por_id=user_id,
        )
        # La asignación heredada dejaba ``vigente_desde`` en NULL, así que no
        # constaba desde cuándo trabaja esa persona en la pieza. Las demás
        # columnas V5 sí las cubría su server_default, pero ésta no tiene uno.
        if get_schema_capabilities().supports_v5_production_execution:
            db.session.add(AsignacionPersonalProcesoV5(
                **assignment, rol_trabajo='RESPONSABLE', estado='ACTIVA',
                vigente_desde=utc_now(),
            ))
        else:
            db.session.add(AsignacionPersonalProceso(**assignment))


def _packing_list_name(value):
    return _coerce_text(
        value,
        'nombre',
        150,
        required=True,
    ).upper()


def _packing_list_name_exists(ot_id, name, excluded_id=None):
    query = select(PackingList.nombre).where(PackingList.ot_id == ot_id, PackingList.archivado.is_(False))
    if excluded_id is not None:
        query = query.where(PackingList.id != excluded_id)
    name_key = unicodedata.normalize('NFC', name.casefold())
    return any(unicodedata.normalize('NFC', existing.casefold()) == name_key for existing in db.session.scalars(query))


def _locked_packing_lists_for_ot(ot_id):
    statement = (
        select(PackingList)
        .where(
            PackingList.ot_id == ot_id,
            PackingList.archivado.is_(False),
        )
        .order_by(PackingList.orden.asc(), PackingList.id.asc())
        .with_for_update()
    )
    return list(db.session.execute(statement).scalars())


def _apply_packing_list_order(packing_lists, ordered_ids=None):
    if ordered_ids is None:
        ordered = sorted(
            packing_lists,
            key=lambda item: (item.orden, item.id),
        )
    else:
        by_id = {packing_list.id: packing_list for packing_list in packing_lists}
        ordered = [by_id[packing_list_id] for packing_list_id in ordered_ids]

    # La restricción UNIQUE (ot_id, orden) exige liberar primero los valores
    # actuales. Usamos valores temporales positivos para respetar también el
    # CHECK que prohíbe órdenes negativos.
    #
    # El máximo debe calcularse sobre TODAS las packing lists de la OT, no solo
    # sobre las que se reordenan: al archivar, la lista archivada conserva un
    # orden más alto y sigue participando del UNIQUE, de modo que un rango
    # temporal basado únicamente en las restantes colisionaba con ella.
    ot_ids = {packing_list.ot_id for packing_list in packing_lists}
    highest = max(
        (packing_list.orden for packing_list in packing_lists),
        default=-1,
    )
    if ot_ids:
        stored_maximum = db.session.execute(
            select(func.max(PackingList.orden)).where(
                PackingList.ot_id.in_(ot_ids)
            )
        ).scalar_one_or_none()
        if stored_maximum is not None:
            highest = max(highest, int(stored_maximum))
    temporary_base = highest + len(ordered) + 1
    for index, packing_list in enumerate(ordered):
        packing_list.orden = temporary_base + index
    db.session.flush()

    for index, packing_list in enumerate(ordered):
        packing_list.orden = index
    db.session.flush()


def _validate_component_value(component, field_name, value):
    if field_name not in EDITABLE_COMPONENT_FIELDS:
        raise ValidationError('El campo solicitado no se puede editar.')

    if field_name == 'marca':
        return _coerce_text(value, field_name, 100, required=True)
    if field_name == 'descripcion':
        return _coerce_text(value, field_name, 5000)
    if field_name == 'longitud':
        return _coerce_text(value, field_name, 50)
    if field_name == 'categoria':
        parsed = _coerce_text(value, field_name, 30, required=True).upper()
        if parsed not in ALLOWED_ITEM_CATEGORIES:
            raise ValidationError('La categoría del elemento no es válida.')
        return parsed
    if field_name == 'subcategoria':
        return _coerce_text(value, field_name, 50).upper() or None
    if field_name == 'unidad':
        return _coerce_text(value, field_name, 20, required=True).upper()
    if field_name == 'ubicacion':
        return _coerce_text(value, field_name, 255)
    if field_name == 'perfil':
        return _coerce_text(value, field_name, 150)
    if field_name == 'material':
        return _coerce_text(value, field_name, 150)
    if field_name in DECIMAL_ITEM_FIELDS:
        precision, scale = DECIMAL_ITEM_FIELDS[field_name]
        return _coerce_optional_decimal(
            value,
            field_name,
            precision=precision,
            scale=scale,
        )
    if field_name == 'operario':
        return _canonicalize_personnel_assignments(value)
    if field_name == 'fecha_realizacion':
        return _coerce_optional_date(value, field_name)
    if field_name in {'fecha_inicio_real', 'fecha_termino_real'}:
        parsed = _coerce_optional_date(value, field_name)
        start_date = parsed if field_name == 'fecha_inicio_real' else component.fecha_inicio_real
        end_date = parsed if field_name == 'fecha_termino_real' else component.fecha_termino_real
        if start_date and end_date and end_date < start_date:
            raise ValidationError(
                'La fecha de término del elemento no puede ser anterior al inicio.'
            )
        return parsed
    if field_name == 'cantidad':
        quantity = _coerce_int(value, field_name)
        current_progress = [
            getattr(component, process_field) or 0
            for process_field in PROCESS_FIELDS
            if process_field != 'des_real'
        ]
        if any(progress > quantity for progress in current_progress):
            raise ValidationError(
                'La cantidad no puede ser menor que el avance ya registrado.'
            )
        if (component.des_real or 0) > quantity:
            raise ValidationError(
                'La cantidad no puede ser menor que el despacho registrado.'
            )
        return quantity
    if field_name in PROCESS_FIELDS:
        if field_name != 'des_real' and (value is None or value == ''):
            return None
        return _coerce_int(
            value,
            field_name,
            minimum=0,
            maximum=max(component.cantidad or 0, 0),
        )
    if field_name == 'tipo':
        parsed = _coerce_text(value, field_name, 20, required=True)
        if parsed not in ALLOWED_COMPONENT_TYPES:
            raise ValidationError('El tipo de elemento no es válido.')
        return parsed
    if field_name == 'estado_suministro':
        parsed = _coerce_text(value, field_name, 30, required=True)
        if parsed not in ALLOWED_SUPPLY_STATES:
            raise ValidationError('El estado de suministro no es válido.')
        return parsed
    if field_name == 'alerta':
        if not isinstance(value, bool):
            raise ValidationError(
                'El campo alerta debe ser verdadero o falso.'
            )
        return value
    raise ValidationError('El campo solicitado no se puede editar.')


def _validate_import_component(component, *, progress_only=False):
    if not isinstance(component, dict):
        raise ValidationError('Cada elemento debe ser un objeto JSON.')

    component_type = _coerce_text(
        component.get('tipo', 'fabricacion'),
        'tipo',
        20,
        required=True,
    )
    if component_type not in ALLOWED_COMPONENT_TYPES:
        raise ValidationError('El tipo de elemento no es válido.')

    category, inferred_subcategory = _classification(
        component_type,
        component.get('categoria'),
    )
    subcategory = _coerce_text(
        component.get('subcategoria') or inferred_subcategory,
        'subcategoria',
        50,
    ).upper() or None

    supply_state = _coerce_text(
        component.get('estado_suministro', 'No requerido'),
        'estado_suministro',
        30,
        required=True,
    )
    if supply_state not in ALLOWED_SUPPLY_STATES:
        raise ValidationError('El estado de suministro no es válido.')

    quantity = _coerce_int(component.get('cantidad', 0), 'cantidad')

    decimals = {}
    for field_name, (precision, scale) in DECIMAL_ITEM_FIELDS.items():
        decimals[field_name] = _coerce_optional_decimal(
            component.get(field_name),
            field_name,
            precision=precision,
            scale=scale,
        )
    if decimals['longitud_mm'] is None:
        raw_length = component.get('longitud')
        try:
            decimals['longitud_mm'] = _coerce_optional_decimal(
                raw_length,
                'longitud_mm',
                precision=14,
                scale=3,
            )
        except ValidationError:
            decimals['longitud_mm'] = None

    quantity_decimal = Decimal(quantity)
    if (
            decimals['area_total_m2'] is None
            and decimals['area_unitaria_m2'] is not None
    ):
        decimals['area_total_m2'] = (
            decimals['area_unitaria_m2'] * quantity_decimal
        ).quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)
    if (
            'peso_total_kg' not in component
            and decimals['peso_total_kg'] is None
            and decimals['peso_unitario_kg'] is not None
    ):
        decimals['peso_total_kg'] = (
            decimals['peso_unitario_kg'] * quantity_decimal
        ).quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)

    def progress_value(source_name, target_name):
        default = 0 if target_name == 'des_real' else None
        if progress_only:
            return default
        raw_value = component.get(source_name, default)
        if target_name != 'des_real' and (
                raw_value is None or raw_value == '' or raw_value == -1
        ):
            return None
        return _coerce_int(
            raw_value,
            target_name,
            minimum=0,
            maximum=quantity,
        )

    alert = component.get('alerta', False)
    if not isinstance(alert, bool):
        raise ValidationError(
            'El campo alerta debe ser verdadero o falso.'
        )

    element_start = _coerce_optional_date(
        component.get('fecha_inicio_real'),
        'fecha_inicio_real',
    )
    element_end = _coerce_optional_date(
        component.get('fecha_termino_real')
        or component.get('fecha_realizacion'),
        'fecha_termino_real',
    )
    if element_start and element_end and element_end < element_start:
        raise ValidationError(
            'La fecha de término del elemento no puede ser anterior al inicio.'
        )

    return {
        'marca': _coerce_text(
            component.get('marca', 'S/M'),
            'marca',
            100,
            required=True,
        ),
        'cantidad': quantity,
        'descripcion': _coerce_text(
            component.get('descripcion', ''),
            'descripcion',
            5000,
        ),
        'longitud': _coerce_text(
            component.get('longitud', '0.0'),
            'longitud',
            50,
        ),
        'categoria': category,
        'subcategoria': subcategory,
        'unidad': _coerce_text(
            component.get('unidad') or 'UND',
            'unidad',
            20,
            required=True,
        ).upper(),
        'ubicacion': _coerce_text(
            component.get('ubicacion'), 'ubicacion', 255
        ),
        'perfil': _coerce_text(component.get('perfil'), 'perfil', 150),
        'material': _coerce_text(
            component.get('material'), 'material', 150
        ),
        **decimals,
        'fila_origen': _coerce_optional_int(
            component.get('fila_origen'),
            'fila_origen',
            minimum=1,
            maximum=1_000_000,
        ),
        'ruta_codigo': None if progress_only else _coerce_text(
            component.get('ruta_codigo'),
            'ruta_codigo',
            40,
        ).upper() or None,
        'tipo': component_type,
        'estado_suministro': supply_state,
        'operario': '' if progress_only else _canonicalize_personnel_assignments(
            component.get('operario', '')
        ),
        'fecha_realizacion': _coerce_optional_date(
            component.get('fecha_realizacion'),
            'fecha_realizacion',
        ),
        'fecha_inicio_real': element_start,
        'fecha_termino_real': element_end,
        'hab_real': progress_value('hab', 'hab_real'),
        'arm_real': progress_value('arm', 'arm_real'),
        'sol_real': progress_value('sol', 'sol_real'),
        'lim_real': progress_value('lim', 'lim_real'),
        'lib_real': progress_value('lib', 'lib_real'),
        'gal_real': progress_value('gal', 'gal_real'),
        'are_real': progress_value('are', 'are_real'),
        'pin_real': progress_value('pin', 'pin_real'),
        'des_real': progress_value('des', 'des_real'),
        'alerta': alert,
    }


def _packing_list_etag(packing_list):
    return (
        f'packing-list-{packing_list.id}-'
        f'v{int(packing_list.version or 1)}'
    )


def _version_headers(response, packing_list):
    response.headers['X-Packing-List-Version'] = str(
        packing_list.version or 1
    )
    if packing_list.fecha_actualizacion:
        response.headers['X-Packing-List-Updated-At'] = (
            packing_list.fecha_actualizacion.isoformat()
        )
    response.set_etag(_packing_list_etag(packing_list))
    response.headers['Cache-Control'] = 'private, no-cache'
    return response


@produccion_bp.get('/api/produccion/personal')
@login_required
@permission_required('production.personnel.assign')
def listar_personal_produccion():
    personnel = (
        PersonalProduccion.query.filter_by(activo=True)
        .order_by(func.lower(PersonalProduccion.nombre).asc())
        .all()
    )
    # El DNI es un dato personal: sólo lo recibe quien administra el personal,
    # igual que en /api/v1. Asignar personal a un proceso no lo necesita.
    include_identity = current_user.has_permission('users.manage')
    listing = []
    for person in personnel:
        item = person.to_dict()
        if not include_identity:
            item.pop('documento_identidad', None)
        listing.append(item)
    return jsonify({
        'success': True,
        'personal': listing,
    })


@produccion_bp.post('/api/produccion/personal')
@login_required
@permission_required('production.personnel.assign')
def crear_personal_produccion():
    try:
        data = _get_json_object()
        name = _coerce_text(
            data.get('nombre'),
            'nombre del personal',
            120,
            required=True,
        )
        key = _personnel_key(name)
        existing = PersonalProduccion.query.filter_by(nombre_clave=key).first()
        if existing is not None:
            if not existing.activo:
                existing.activo = True
                db.session.commit()
            return jsonify({
                'success': True,
                'created': False,
                'person': existing.to_dict(),
            })

        person = PersonalProduccion(nombre=name, nombre_clave=key)
        db.session.add(person)
        db.session.commit()
        return jsonify({
            'success': True,
            'created': True,
            'person': person.to_dict(),
        }), 201
    except ValidationError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': 'Esa persona ya está registrada.',
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'production_personnel_create_failed',
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'No fue posible registrar a la persona.',
        }), 500


@produccion_bp.get('/api/produccion/packing_lists/<int:ot_id>')
@login_required
@permission_required('production.view')
def obtener_pls(ot_id):
    work_order = db.session.get(CatalogoOT, ot_id)
    if work_order is None or work_order.archivado:
        return jsonify({
            'success': False,
            'error': 'La OT no existe.',
        }), 404

    packing_lists = (
        PackingList.query.filter_by(ot_id=ot_id, archivado=False)
        .order_by(PackingList.orden.asc(), PackingList.id.asc())
        .all()
    )
    return jsonify([packing_list.to_dict() for packing_list in packing_lists])


def _append_packing_list(ot_id, name, real_start=None, real_end=None):
    """Append while the caller holds the work-order lock."""
    _locked_packing_lists_for_ot(ot_id)
    if _packing_list_name_exists(ot_id, name):
        return None
    last_order = db.session.scalar(select(func.max(PackingList.orden)).where(PackingList.ot_id == ot_id))
    packing = PackingList(
        ot_id=ot_id, nombre=name, orden=0 if last_order is None else last_order + 1,
        fecha_inicio_real=real_start, fecha_termino_real=real_end,
    )
    db.session.add(packing)
    db.session.flush()
    return packing


@produccion_bp.post('/api/produccion/packing_lists')
@login_required
@scope_edit_required
@production_write_guard('order', 'ot_id')
def crear_pl():
    try:
        data = _get_json_object()
        ot_id = _coerce_int(data.get('ot_id'), 'ot_id', minimum=1)
        name = _packing_list_name(data.get('nombre'))
        site = _coerce_text(data.get('site'), 'site', 150) or None
        real_start, real_end = _validate_real_period(
            data.get('fecha_inicio_real'),
            data.get('fecha_termino_real'),
        )

        work_order = db.session.get(
            CatalogoOT,
            ot_id,
            with_for_update=True,
        )
        if work_order is None or work_order.archivado:
            return jsonify({
                'success': False,
                'error': 'La OT no existe.',
            }), 404

        new_packing_list = _append_packing_list(ot_id, name, real_start, real_end)
        if new_packing_list is None:
            return jsonify({
                'success': False,
                'error': 'Ya existe una packing list con ese nombre en la OT.',
            }), 409

        new_packing_list.site = site
        if 'estructura_ids' in data:
            link_lot(new_packing_list, data['estructura_ids'], actor=current_user)

        db.session.add(BitacoraOT(
            ot_id=ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(
                current_user,
                'nombre',
                f'Usuario {current_user.id}',
            ),
            mensaje=f'Creó la packing list {name}.',
            tipo='audit',
        ))
        db.session.commit()
        _invalidate_operational_dashboard_cache()
        return jsonify({
            'success': True,
            'pl': new_packing_list.to_dict(),
        }), 201
    except ScopeError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error), 'code': error.code}), error.status
    except ValidationError as error:
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': (
                'No fue posible crear la packing list porque el orden o el '
                'nombre ya está siendo utilizado.'
            ),
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'packing_list_create_failed',
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al crear la packing list.',
        }), 500


@produccion_bp.put('/api/produccion/packing_lists/<int:pl_id>')
@login_required
@scope_edit_required
@production_write_guard('packing', 'pl_id')
def renombrar_pl(pl_id):
    try:
        data = _get_json_object()
        new_name = _packing_list_name(data.get('nombre'))
        # El site es contexto operativo del Packing List, no parte de su
        # identidad. Se actualiza junto con el nombre para que una estructura
        # pueda conservar un nombre limpio aunque cambie de frente o ubicación.
        new_site = _coerce_text(data.get('site'), 'site', 150) or None
        packing_list = db.session.get(
            PackingList,
            pl_id,
            with_for_update=True,
        )
        if packing_list is None or packing_list.archivado:
            return jsonify({
                'success': False,
                'error': 'La packing list no existe.',
            }), 404

        if _packing_list_name_exists(
                packing_list.ot_id,
                new_name,
                excluded_id=packing_list.id,
        ):
            return jsonify({
                'success': False,
                'error': 'Ya existe una packing list con ese nombre en la OT.',
            }), 409

        previous_name = packing_list.nombre
        previous_site = packing_list.site
        coverage_changed = False
        if 'estructura_ids' in data:
            expected = _coerce_int(data.get('expected_version'), 'expected_version', minimum=1)
            if expected != int(packing_list.version or 1):
                return jsonify({'success': False, 'error': 'Otra persona cambió el PL. Recarga antes de vincular el alcance.'}), 409
            coverage_changed = link_lot(packing_list, data['estructura_ids'], actor=current_user)
            if data['estructura_ids']:
                new_site = packing_list.site
        elif get_schema_capabilities().supports_structure_batches:
            from models.alcance_ot import PLCoberturaEstructura
            if PLCoberturaEstructura.query.filter_by(pl_id=packing_list.id).first():
                sync_lot_site(packing_list)
                new_site = packing_list.site
        if previous_name == new_name and previous_site == new_site and not coverage_changed:
            return jsonify({
                'success': True,
                'pl': packing_list.to_dict(),
            })

        packing_list.nombre = new_name
        packing_list.site = new_site
        packing_list.incrementar_version()
        changes = []
        if previous_name != new_name:
            changes.append(f'nombre de {previous_name} a {new_name}')
        if previous_site != new_site:
            changes.append(
                f"site de {previous_site or 'sin informar'} a {new_site or 'sin informar'}"
            )
        db.session.add(BitacoraOT(
            ot_id=packing_list.ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(
                current_user,
                'nombre',
                f'Usuario {current_user.id}',
            ),
            mensaje=f"Actualizó la packing list {new_name}: {'; '.join(changes)}.",
            tipo='audit',
        ))
        db.session.commit()
        return jsonify({
            'success': True,
            'pl': packing_list.to_dict(),
        })
    except ScopeError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error), 'code': error.code}), error.status
    except ValidationError as error:
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': 'Ya existe una packing list con ese nombre.',
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'packing_list_rename_failed',
            extra={'packing_list_id': pl_id},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al renombrar la packing list.',
        }), 500


@produccion_bp.put('/api/produccion/packing_lists/<int:pl_id>/periodo')
@login_required
@permission_required('production.edit')
@production_write_guard('packing', 'pl_id')
def actualizar_periodo_pl(pl_id):
    try:
        data = _get_json_object()
        expected_version = _coerce_optional_int(
            data.get('expected_version'),
            'expected_version',
            minimum=1,
        )
        if expected_version is None:
            raise ValidationError(
                'Actualiza la pantalla antes de modificar las fechas.'
            )
        real_start, real_end = _validate_real_period(
            data.get('fecha_inicio_real'),
            data.get('fecha_termino_real'),
        )
        packing_list = db.session.get(
            PackingList,
            pl_id,
            with_for_update=True,
        )
        if packing_list is None or packing_list.archivado:
            return jsonify({
                'success': False,
                'error': 'La packing list no existe.',
            }), 404
        if int(packing_list.version or 1) != expected_version:
            db.session.rollback()
            return jsonify({
                'success': False,
                'error': 'Otra persona modificó este lote. Actualiza la pantalla.',
                'current_version': packing_list.version,
            }), 409

        packing_list.fecha_inicio_real = real_start
        packing_list.fecha_termino_real = real_end
        packing_list.incrementar_version()
        db.session.add(BitacoraOT(
            ot_id=packing_list.ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(
                current_user,
                'nombre',
                f'Usuario {current_user.id}',
            ),
            mensaje=(
                f'Actualizó las fechas históricas de {packing_list.nombre}: '
                f'{real_start.strftime("%d/%m/%Y") if real_start else "sin inicio"} '
                f'a {real_end.strftime("%d/%m/%Y") if real_end else "sin término"}.'
            ),
            tipo='audit',
        ))
        db.session.commit()
        response = jsonify({
            'success': True,
            'pl': packing_list.to_dict(),
            'version': packing_list.version,
        })
        return _version_headers(response, packing_list)
    except ValidationError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'packing_list_period_update_failed',
            extra={'packing_list_id': pl_id},
        )
        return jsonify({
            'success': False,
            'error': 'No fue posible actualizar las fechas históricas del lote.',
        }), 500


@produccion_bp.post('/api/produccion/packing_lists/reordenar')
@login_required
@scope_edit_required
@production_write_guard('packing_order', 'orden')
def reordenar_pls():
    try:
        data = _get_json_object()
        raw_order = data.get('orden', [])
        if not isinstance(raw_order, list) or not raw_order:
            raise ValidationError(
                'El orden debe contener al menos una packing list.'
            )

        ordered_ids = [
            _coerce_int(
                packing_list_id,
                'packing_list_id',
                minimum=1,
            )
            for packing_list_id in raw_order
        ]
        if len(ordered_ids) != len(set(ordered_ids)):
            raise ValidationError(
                'El orden contiene identificadores repetidos.'
            )

        first_packing_list = db.session.get(PackingList, ordered_ids[0])
        if first_packing_list is None or first_packing_list.archivado:
            raise ValidationError('Una o más packing lists no existen.')

        packing_lists = _locked_packing_lists_for_ot(
            first_packing_list.ot_id
        )
        existing_ids = {item.id for item in packing_lists}
        if set(ordered_ids) != existing_ids:
            raise ValidationError(
                'Debes enviar todas las packing lists de la misma OT.'
            )

        _apply_packing_list_order(packing_lists, ordered_ids)
        db.session.commit()
        return jsonify({'success': True})
    except ValidationError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': 'No fue posible guardar el nuevo orden.',
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'packing_list_reorder_failed',
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al reordenar las packing lists.',
        }), 500


@produccion_bp.delete('/api/produccion/packing_lists/<int:pl_id>')
@login_required
@permission_required('production.edit')
# Archivar o borrar un lote es del administrador.
@permission_required('production.lot.correct')
@production_write_guard('packing', 'pl_id')
def eliminar_pl(pl_id):
    try:
        packing_list = db.session.get(
            PackingList,
            pl_id,
            with_for_update=True,
        )
        if packing_list is None or packing_list.archivado:
            return jsonify({
                'success': False,
                'error': 'La packing list no existe.',
            }), 404

        ot_id = packing_list.ot_id
        from services.production_day import has_open_lot_draft
        if has_open_lot_draft(ot_id, pl_id):
            return jsonify(success=False, error='Cierra o retira el borrador del lote antes de archivarlo o borrarlo.'), 409
        packing_list_name = packing_list.nombre
        if request.args.get('permanent') == '1':
            from services.packing_list_delete_service import delete_unused_packing_list
            expected = _coerce_int(request.args.get('expected_version'), 'expected_version', minimum=1)
            delete_unused_packing_list(packing_list, expected_version=expected, actor=current_user)
            _apply_packing_list_order(_locked_packing_lists_for_ot(ot_id))
            db.session.add(BitacoraOT(ot_id=ot_id, usuario_id=current_user.id,
                usuario_nombre=getattr(current_user, 'nombre', f'Usuario {current_user.id}'),
                mensaje=f'Borró el Packing List vacío {packing_list_name}.', tipo='audit'))
            db.session.commit()
            _invalidate_operational_dashboard_cache()
            return jsonify({'success': True, 'deleted': True})
        max_order = db.session.execute(
            select(func.max(PackingList.orden)).where(PackingList.ot_id == ot_id)
        ).scalar_one_or_none()
        packing_list.orden = int(max_order if max_order is not None else -1) + 1
        archived_at = utc_now()
        if get_schema_capabilities().supports_v5_packing_list_revisions:
            # PackingListV5 es la misma fila y es el único que ve «estado».
            # Todo el archivo (marca, fecha, autor, estado y versión) va por él en
            # una sola actualización: ck_packing_lists_archivo_estado_v5 exige que
            # «ARCHIVADO» y su fecha lleguen juntos. Antes salían en dos UPDATE y
            # la base rechazaba el primero (código de referencia d915a36e).
            db.session.flush()
            packing_list_v5 = db.session.get(PackingListV5, packing_list.id)
            packing_list_v5.archivado = True
            packing_list_v5.fecha_archivado = archived_at
            packing_list_v5.archivado_por_id = current_user.id
            packing_list_v5.estado = 'ARCHIVADO'
            packing_list_v5.version = max(int(packing_list_v5.version or 0), 0) + 1
            packing_list_v5.fecha_actualizacion = archived_at
            db.session.flush()
            db.session.expire(packing_list)
        else:
            packing_list.archivado = True
            packing_list.fecha_archivado = archived_at
            packing_list.archivado_por_id = current_user.id
            packing_list.incrementar_version()
        db.session.flush()

        remaining = _locked_packing_lists_for_ot(ot_id)
        _apply_packing_list_order(remaining)
        db.session.add(BitacoraOT(
            ot_id=ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(
                current_user,
                'nombre',
                f'Usuario {current_user.id}',
            ),
            mensaje=(
                f'Archivó la packing list {packing_list_name} y conservó sus elementos.'
            ),
            tipo='audit',
        ))
        db.session.commit()
        _invalidate_operational_dashboard_cache()
        return jsonify({'success': True})
    except ScopeError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error), 'code': error.code}), error.status
    except ValidationError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'packing_list_delete_failed',
            extra={'packing_list_id': pl_id},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al eliminar la packing list.',
        }), 500


@produccion_bp.get('/api/produccion/rutas')
@login_required
@permission_required('production.view')
def listar_rutas_produccion():
    routes = (
        RutaProduccion.query.filter_by(activo=True)
        .order_by(RutaProduccion.nombre.asc())
        .all()
    )
    return jsonify({
        'success': True,
        'rutas': [route.to_dict(include_processes=True) for route in routes],
    })


def _route_steps(route):
    if route is None:
        return []
    current_version = (
        RutaVersion.query.filter_by(
            ruta_id=route.id,
            estado='PUBLICADA',
            es_actual=True,
        ).one_or_none()
        if get_schema_capabilities().supports_v5_production_route_versions
        else None
    )
    if current_version is not None:
        return (
            RutaVersionProceso.query
            .filter_by(ruta_version_id=current_version.id)
            .order_by(RutaVersionProceso.orden.asc())
            .all()
        )
    return (
        RutaProceso.query.filter_by(ruta_id=route.id)
        .order_by(RutaProceso.orden.asc())
        .all()
    )


def _initialize_legacy_route_progress(component_data, route_steps):
    """Mantiene la matriz V1 alineada durante la transición a procesos V2."""
    applicable = {step.proceso.codigo for step in route_steps}
    for process_code, field_name in LEGACY_PROCESS_FIELDS.items():
        if process_code == 'des':
            component_data[field_name] = max(
                int(component_data.get(field_name) or 0),
                0,
            )
        elif process_code in applicable:
            raw_value = component_data.get(field_name)
            component_data[field_name] = (
                max(int(raw_value), 0)
                if raw_value not in (None, '', -1)
                else None
            )
        else:
            component_data[field_name] = None

    # Si varios procesos fueron informados en el Excel/borrador, el avance de
    # un paso posterior nunca puede superar a un paso anterior ya informado.
    required = 0
    for step in reversed(route_steps):
        if step.proceso.codigo == 'des':
            continue
        field_name = LEGACY_PROCESS_FIELDS.get(step.proceso.codigo)
        value = component_data.get(field_name) if field_name else None
        if value is None or int(value) <= 0:
            continue
        if int(value) < required:
            component_data[field_name] = required
        else:
            required = int(value)


def _normalized_process_rows(component, route_steps, process_catalog, user_id):
    route_order = {
        step.proceso.codigo: step.orden
        for step in route_steps
    }
    route_version_steps = {
        step.proceso.codigo: step.id
        for step in route_steps
        if getattr(step, 'ruta_version_id', None) is not None
    }
    applicable = set(route_order)
    rows = []
    for process in process_catalog:
        is_applicable = process.codigo in applicable
        legacy_field = LEGACY_PROCESS_FIELDS.get(process.codigo)
        legacy_value = getattr(component, legacy_field, None) if legacy_field else None
        completed = (
            max(int(legacy_value), 0)
            if is_applicable and legacy_value is not None
            else None
        )
        values = dict(
            componente_id=component.id,
            proceso_id=process.id,
            orden=route_order.get(process.codigo, process.orden),
            aplica=is_applicable,
            cantidad_completada=completed,
            actualizado_por_id=user_id,
        )
        if get_schema_capabilities().supports_v5_production_execution:
            values.update(
                ruta_version_proceso_id=route_version_steps.get(process.codigo),
                estado='PENDIENTE' if is_applicable else 'OMITIDO',
            )
            rows.append(AvanceElementoProcesoV5(**values))
        else:
            rows.append(AvanceElementoProceso(**values))
    return rows


def _declared_work_date(raw):
    """Día en que se hizo el trabajo, tal como lo declara quien registra.

    Devuelve ``None`` cuando no se declara ninguna, y entonces el llamador
    conserva el comportamiento anterior. Una fecha futura se rechaza: el
    trabajo no se hizo mañana, así que es una errata, y dejarla pasar
    contaminaría la duración real y cualquier indicador que dependa de ella.
    """
    text = str(raw or '').strip()
    if not text:
        return None
    try:
        declared = date.fromisoformat(text)
    except ValueError:
        raise ValidationError(
            'La fecha de trabajo debe tener formato AAAA-MM-DD.'
        ) from None
    if declared > plant_day():
        raise ValidationError(
            'La fecha de trabajo no puede ser futura.'
        )
    return declared


def _sync_normalized_process_progress(
    component, field_name, value, user_id, work_date=None,
):
    """Replica una edición V1 en el avance normalizado durante la transición.

    ``work_date`` es el día en que se hizo el trabajo, declarado por quien
    registra. Sin él, estas dos columnas guardaban ``date.today()``: la fecha
    en que alguien tecleó la información, no la fecha en que ocurrió. Como el
    registro de planta es retrospectivo, quedaban desplazadas de forma
    sistemática, y además ``date.today()`` devuelve el día del servidor, que en
    el contenedor es UTC: un avance registrado después de las 19:00 de Lima se
    estampaba con la fecha del día siguiente.
    """
    if field_name not in PROCESS_FIELDS:
        return
    process_code = next(
        (
            code
            for code, legacy_field in LEGACY_PROCESS_FIELDS.items()
            if legacy_field == field_name
        ),
        None,
    )
    if process_code is None:
        return
    process = ProcesoProduccion.query.filter_by(codigo=process_code).first()
    if process is None:
        return
    # Las dos clases comparten tabla; sólo la V5 expone las columnas que se
    # añadieron después de declarar la base, y `origen_fecha` es una de ellas.
    tracks_origin = get_schema_capabilities().supports_work_date_origin
    model = AvanceElementoProcesoV5 if tracks_origin else AvanceElementoProceso
    progress = model.query.filter_by(
        componente_id=component.id,
        proceso_id=process.id,
    ).one_or_none()
    if progress is None:
        return

    completed = None if value is None else max(int(value), 0)
    stamp = work_date or plant_day()
    # Una fecha declarada y una asumida no valen lo mismo, y hasta ahora la
    # fila no decía cuál era: el camino retrospectivo guardaba el día del
    # operador y la matriz el del servidor, en las mismas dos columnas.
    origin = 'DECLARADA' if work_date else 'ASUMIDA'
    progress.cantidad_completada = completed
    if completed is not None and completed > 0 and progress.fecha_inicio is None:
        progress.fecha_inicio = stamp
        if tracks_origin:
            progress.origen_fecha = origin
    if completed is not None and completed >= max(component.cantidad or 0, 0):
        progress.fecha_fin = stamp
        if tracks_origin:
            progress.origen_fecha = origin
    elif completed is None or completed < max(component.cantidad or 0, 0):
        progress.fecha_fin = None
    progress.actualizado_por_id = user_id
    progress.fecha_actualizacion = utc_now()


def _component_process_sequence(component):
    """Devuelve la secuencia aplicable sin confundir NULL con N/A."""
    if component.ruta_id:
        steps = (
            RutaProceso.query.filter_by(ruta_id=component.ruta_id)
            .order_by(RutaProceso.orden.asc())
            .all()
        )
        sequence = [step.proceso.codigo for step in steps]
        if sequence:
            return sequence
    return ['hab', 'arm', 'sol', 'lim', 'lib', 'gal', 'are', 'pin', 'des']


def _apply_process_sequence_rules(component, field_name, value, user_id, work_date=None):
    """Keep quantities monotone without silently rewriting earlier steps."""
    if field_name in {'lib_real', 'des_real'}:
        return {}
    process_code = next(
        (code for code, field in LEGACY_PROCESS_FIELDS.items() if field == field_name),
        None,
    )
    sequence = [code for code in _component_process_sequence(component) if code not in {'lib', 'des'}]
    if process_code not in sequence:
        return {}

    position = sequence.index(process_code)
    target = max(int(value or 0), 0)
    for later_code in sequence[position + 1:]:
        later_field = LEGACY_PROCESS_FIELDS[later_code]
        later_value = getattr(component, later_field)
        if later_value is not None and int(later_value) > target:
            raise ValidationError(
                f'{PROCESS_NAMES[process_code]} no puede quedar en {target}: '
                f'{PROCESS_NAMES[later_code]} ya registra {later_value}.'
            )

    for previous_code in sequence[:position]:
        previous_field = LEGACY_PROCESS_FIELDS[previous_code]
        previous_value = getattr(component, previous_field)
        completed = max(int(previous_value or 0), 0)
        if completed < target:
            raise ValidationError(
                f'{PROCESS_NAMES[previous_code]} registra {completed}: '
                f'no se puede avanzar {PROCESS_NAMES[process_code]} a {target}.'
            )
    return {}


@produccion_bp.post('/api/produccion/importar')
@login_required
@scope_edit_required
@production_write_guard('packing', 'pl_id')
def importar_excel():
    return _importar_excel()


@produccion_bp.post('/api/produccion/packing_lists/importar')
@login_required
@scope_edit_required
@production_write_guard('order', 'ot_id')
def importar_nueva_packing_list():
    return _importar_excel(create=True)


def _resolve_import_route_code(import_metadata, validated_components, *, progress_only):
    """Fija ``import_metadata['ruta_codigo']`` según los elementos importados.

    Sin ruta elegida y con una sola ruta entre los elementos de fabricación,
    la adopta; con varias, devuelve el mensaje de error. Un avance sin ruta la
    vacía. Devuelve ``None`` cuando no hay error.
    """
    component_route_codes = {
        component['ruta_codigo']
        for component in validated_components
        if component['categoria'] == 'FABRICACION'
        and component['ruta_codigo']
    }
    if progress_only:
        import_metadata['ruta_codigo'] = ''
    elif not import_metadata['ruta_codigo'] and len(component_route_codes) == 1:
        import_metadata['ruta_codigo'] = next(iter(component_route_codes))
    elif not import_metadata['ruta_codigo'] and len(component_route_codes) > 1:
        return (
            'La lista contiene más de una ruta. Selecciona una ruta '
            'única antes de reemplazar los elementos.'
        )
    return None


def _load_import_route(work_order, import_metadata, *, progress_only, production_day_import):
    """Devuelve ``(ruta, pasos, error)`` para la importación.

    Sin ruta elegida, adopta la ruta manual publicada de la propia OT. Una
    ruta inexistente, de otra OT o sin procesos devuelve el mensaje de error.
    """
    manual_routes_supported = bool(getattr(
        get_schema_capabilities(), 'supports_manual_ot_routes', False
    ))
    if (production_day_import or not progress_only) and not import_metadata['ruta_codigo'] and manual_routes_supported:
        owned_route = RutaProduccionOT.query.filter_by(
            ot_id=work_order.item,
            activo=True,
        ).one_or_none()
        if owned_route is not None and RutaVersion.query.filter_by(
            ruta_id=owned_route.id,
            estado='PUBLICADA',
            es_actual=True,
        ).first() is not None:
            import_metadata['ruta_codigo'] = owned_route.codigo
    if not import_metadata['ruta_codigo']:
        return None, [], None
    route = RutaProduccion.query.filter_by(
        codigo=import_metadata['ruta_codigo'],
        activo=True,
    ).one_or_none()
    if route is None:
        return None, [], 'La ruta de fabricación seleccionada no existe.'
    route_owner = (
        db.session.get(RutaProduccionOT, route.id)
        if manual_routes_supported else None
    )
    if (
        route_owner is not None
        and route_owner.ot_id is not None
        and route_owner.ot_id != work_order.item
    ):
        return None, [], 'La ruta manual pertenece a otra OT.'
    route_steps = _route_steps(route)
    if not route_steps:
        return None, [], 'La ruta seleccionada no contiene procesos.'
    return route, route_steps, None


def _importar_excel(*, create=False):
    try:
        data = _get_json_object()
        production_day_import = data.get('production_day_import', False)
        if type(production_day_import) is not bool:
            raise ValidationError('La opción de importación para jornada debe ser booleana.')
        if production_day_import and not get_schema_capabilities().supports_production_days:
            return jsonify(success=False, error='Actualiza la base de datos para habilitar las jornadas.'), 503
        import_metadata = _validated_import_metadata(data)
        if create:
            import_metadata['avance_sin_ruta'] = True
        progress_only = import_metadata['avance_sin_ruta']
        packing_list_id = expected_version = None
        if create:
            ot_id = _coerce_int(data.get('ot_id'), 'ot_id', minimum=1)
            name = _packing_list_name(data.get('nombre'))
        else:
            packing_list_id = _coerce_int(data.get('pl_id'), 'pl_id', minimum=1)
            expected_version = _coerce_optional_int(data.get('expected_version'), 'expected_version', minimum=1)
        components = data.get('componentes', [])
        has_real_period = (
            'fecha_inicio_real' in data
            or 'fecha_termino_real' in data
        )
        if has_real_period:
            real_start, real_end = _validate_real_period(
                data.get('fecha_inicio_real'),
                data.get('fecha_termino_real'),
            )
        else:
            real_start = real_end = None

        if not isinstance(components, list) or not components:
            return jsonify({
                'success': False,
                'error': 'La importación no contiene elementos.',
            }), 400
        if len(components) > MAX_IMPORT_COMPONENTS:
            return jsonify({
                'success': False,
                'error': (
                    'La importación supera el máximo de '
                    f'{MAX_IMPORT_COMPONENTS} elementos.'
                ),
            }), 413
        if not create and REQUIRE_IMPORT_VERSION and expected_version is None:
            return jsonify({
                'success': False,
                'error': (
                    'Debes actualizar la pantalla antes de reemplazar los '
                    'elementos de esta packing list.'
                ),
            }), 428

        validated_components = [
            _validate_import_component(component, progress_only=progress_only)
            for component in components
        ]

        if create:
            work_order = db.session.get(CatalogoOT, ot_id, with_for_update=True)
        else:
            packing_list = db.session.get(PackingList, packing_list_id, with_for_update=True)
            if packing_list is None or packing_list.archivado:
                return jsonify({'success': False, 'error': 'La packing list no existe.'}), 404
            work_order = db.session.get(CatalogoOT, packing_list.ot_id)
        if work_order is None or work_order.archivado:
            return jsonify({
                'success': False,
                'error': 'La OT de la packing list no existe.',
            }), 404

        detected_codes, stale_ot_header_confirmed = _validate_import_ot(
            work_order,
            import_metadata['ot_detectadas'],
            source_file=import_metadata['archivo'],
            mismatch_confirmed=(
                import_metadata['ot_diferencia_confirmada']
            ),
        )
        if stale_ot_header_confirmed:
            expected_ot = _canonical_ot_code(work_order.ot)
            detected_ot = ', '.join(detected_codes)
            import_metadata['advertencias'].append(
                'Se confirmó manualmente la importación para '
                f'{expected_ot}; el encabezado del Excel indica '
                f'{detected_ot}.'
            )

        route_error = _resolve_import_route_code(
            import_metadata, validated_components, progress_only=progress_only,
        )
        if route_error:
            return jsonify({'success': False, 'error': route_error}), 400
        route, route_steps, route_error = _load_import_route(
            work_order,
            import_metadata,
            progress_only=progress_only,
            production_day_import=production_day_import,
        )
        if route_error:
            return jsonify({'success': False, 'error': route_error}), 400

        fabrication_count = sum(
            component['categoria'] == 'FABRICACION'
            for component in validated_components
        )
        if (
                import_metadata['schema_version'] >= 2
                and fabrication_count
                and route is None
                and not progress_only
        ):
            return jsonify({
                'success': False,
                'error': (
                    'Selecciona una ruta para los elementos de fabricación.'
                ),
            }), 400

        if create:
            packing_list = _append_packing_list(work_order.item, name, real_start, real_end)
            if packing_list is None:
                return jsonify({'success': False, 'error': 'Ya existe una packing list con ese nombre en la OT.'}), 409
            packing_list_id = packing_list.id

        current_version = int(packing_list.version or 1)
        if (
                expected_version is not None
                and expected_version != current_version
        ):
            db.session.rollback()
            return jsonify({
                'success': False,
                'error': (
                    'Otra persona modificó esta packing list. Actualiza la '
                    'pantalla y revisa los cambios antes de importar.'
                ),
                'current_version': current_version,
            }), 409

        from services.packing_source_service import revise_with_progress, archive_source
        if not create and revise_with_progress(packing_list, validated_components, data, import_metadata, current_user, route, route_steps):
            db.session.commit()
            _invalidate_operational_dashboard_cache()
            return jsonify(success=True, message='Revisión reconciliada. Se conservaron los avances y las identidades.', version=packing_list.version)

        previous_count = 0
        if not create:
            previous_component_ids = db.session.scalars(
                select(ComponenteOT.id).where(ComponenteOT.pl_id == packing_list_id)
            ).all()
            previous_count = len(previous_component_ids)
            if has_operational_history(previous_component_ids):
                db.session.rollback()
                return jsonify({'success': False, 'error': (
                    'El packing list tiene historial operativo. Revisa la importación '
                    'sin reemplazar la identidad de los componentes.'
                )}), 409
            if previous_component_ids:
                AvanceElementoProceso.query.filter(
                    AvanceElementoProceso.componente_id.in_(previous_component_ids)
                ).delete(synchronize_session=False)
                ComponenteOT.query.filter_by(pl_id=packing_list_id).delete(synchronize_session=False)

        import_record = ImportacionPackingList(
            pl_id=packing_list_id,
            archivo=import_metadata['archivo'] or None,
            hoja=import_metadata['hoja'] or None,
            ot_detectada=detected_codes[0] if detected_codes else None,
            cantidad_items=len(validated_components),
            advertencias=import_metadata['advertencias'],
            creado_por_id=current_user.id,
        )
        db.session.add(import_record)
        db.session.flush()
        if get_schema_capabilities().supports_v5_packing_list_revisions:
            import_record_v5 = db.session.get(
                ImportacionPackingListV5, import_record.id
            )
            import_record_v5.estado = 'CONFIRMADA'
            import_record_v5.fecha_resolucion = utc_now()
            import_record_v5.payload_normalizado = {
                'componentes': [{key: value.isoformat() if isinstance(value, date) else float(value) if isinstance(value, Decimal) else value for key, value in component.items()} for component in validated_components],
                'ajustes_declarados': import_metadata['ajustes'],
            }

        new_components = []
        route_version = (
            RutaVersion.query.filter_by(
                ruta_id=route.id,
                estado='PUBLICADA',
                es_actual=True,
            ).one_or_none()
            if route is not None
            and get_schema_capabilities().supports_v5_production_route_versions
            else None
        )
        for component_data in validated_components:
            component_route = (
                route
                if component_data['categoria'] == 'FABRICACION'
                else None
            )
            if component_route is not None:
                _initialize_legacy_route_progress(
                    component_data,
                    route_steps,
                )
            component_values = dict(component_data)
            component_values.pop('ruta_codigo', None)
            component = ComponenteOT(
                pl_id=packing_list_id,
                ruta_id=component_route.id if component_route else None,
                importacion_id=import_record.id,
                **component_values,
            )
            db.session.add(component)
            new_components.append(component)
        db.session.flush()
        if route_version is not None:
            component_ids = [
                component.id for component in new_components
                if component.categoria == 'FABRICACION'
            ]
            for component_v5 in ComponenteOTV5.query.filter(
                ComponenteOTV5.id.in_(component_ids)
            ).all():
                component_v5.ruta_version_id = route_version.id

        if route is not None:
            process_catalog = ProcesoProduccion.query.filter_by(activo=True).order_by(ProcesoProduccion.orden.asc()).all()
            for component in new_components:
                if component.ruta_id is not None:
                    db.session.add_all(_normalized_process_rows(component, route_steps, process_catalog, current_user.id))
            db.session.flush()
        for component in new_components:
            if component.operario:
                _sync_personnel_assignments(
                    component,
                    component.operario,
                    current_user.id,
                )

        if has_real_period:
            packing_list.fecha_inicio_real = real_start
            packing_list.fecha_termino_real = real_end
        if create or import_metadata['schema_version'] >= 2:
            packing_list.site = import_metadata['site'] or None
        packing_list.incrementar_version()
        archive_source(packing_list, data, import_metadata, current_user)
        if create and not production_day_import:
            from services.packing_progress_service import execute
            execute(work_order.item, packing_list_id, {
                'action': 'initialize', 'confirmed': True, 'expected_version': 0,
                'packing_version': packing_list.version, 'date': plant_day().isoformat(),
                'retry_key': uuid4().hex, 'observation': 'Packing list importado desde Excel.',
            }, current_user)
        verb = 'Importó' if create else f'Reemplazó {previous_count} elementos por'
        db.session.add(BitacoraOT(
            ot_id=packing_list.ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(
                current_user,
                'nombre',
                f'Usuario {current_user.id}',
            ),
            mensaje=(
                f'{verb} {len(validated_components)} elementos en la packing list '
                f'{packing_list.nombre}'
                + (f' con la ruta {route.nombre}.' if route else '.')
            ),
            tipo='audit',
        ))
        db.session.commit()
        _invalidate_operational_dashboard_cache()

        if not create and expected_version is None:
            current_app.logger.warning(
                'packing_list_import_without_version',
                extra={
                    'packing_list_id': packing_list_id,
                    'user_id': current_user.get_id(),
                },
            )

        fabrication_weight = sum(
            (
                component['peso_total_kg'] or Decimal('0')
                for component in validated_components
                if component['categoria'] == 'FABRICACION'
            ),
            Decimal('0'),
        )
        response = jsonify({
            'success': True,
            'message': 'Importación guardada correctamente.',
            'version': packing_list.version,
            'replaced_count': previous_count,
            'imported_count': len(validated_components),
            'import_id': import_record.id,
            'route': route.to_dict(include_processes=True) if route else None,
            'fabrication_weight_kg': float(fabrication_weight),
            'warnings': import_metadata['advertencias'],
            'pl': packing_list.to_dict(),
        })
        if create:
            response.status_code = 201
        return _version_headers(response, packing_list)
    except ProgressError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), error.status
    except ValidationError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError as error:
        db.session.rollback()
        constraint_name = getattr(
            getattr(error, 'orig', None),
            'diag',
            None,
        )
        current_app.logger.exception(
            'packing_list_import_integrity_failed constraint=%s',
            getattr(constraint_name, 'constraint_name', None),
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': (
                'No se pudo guardar la importación. Recarga la página e '
                'inténtalo nuevamente.'
            ),
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'packing_list_import_failed',
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al importar los elementos.',
        }), 500


def _serialize_component_execution(component_id):
    component = db.session.get(ComponenteOT, component_id)
    if component is None:
        return None

    progress_rows = list(db.session.execute(
        select(AvanceElementoProcesoV5, ProcesoProduccion)
        .join(
            ProcesoProduccion,
            ProcesoProduccion.id == AvanceElementoProcesoV5.proceso_id,
        )
        .where(AvanceElementoProcesoV5.componente_id == component.id)
        .order_by(AvanceElementoProcesoV5.orden.asc())
    ).all())
    progress_ids = [progress.id for progress, _process in progress_rows]
    assignment_rows = []
    if progress_ids:
        assignment_rows = list(db.session.execute(
            select(AsignacionPersonalProcesoV5, PersonalProduccion)
            .join(
                PersonalProduccion,
                PersonalProduccion.id == AsignacionPersonalProcesoV5.personal_id,
            )
            .where(AsignacionPersonalProcesoV5.avance_id.in_(progress_ids))
            .order_by(AsignacionPersonalProcesoV5.id.asc())
        ).all())

    assignments_by_progress = {}
    assigned_personnel_ids = set()
    for assignment, person in assignment_rows:
        assigned_personnel_ids.add(person.id)
        assignments_by_progress.setdefault(assignment.avance_id, []).append({
            'id': assignment.id,
            'personnel_id': person.id,
            'name': person.nombre,
            'person_active': person.activo,
            'role': assignment.rol_trabajo,
            'state': assignment.estado,
            'valid_from': (
                assignment.vigente_desde.isoformat()
                if assignment.vigente_desde else None
            ),
            'valid_until': (
                assignment.vigente_hasta.isoformat()
                if assignment.vigente_hasta else None
            ),
        })

    personnel_query = PersonalProduccion.query.filter(
        or_(
            PersonalProduccion.activo.is_(True),
            PersonalProduccion.id.in_(assigned_personnel_ids),
        )
    ) if assigned_personnel_ids else PersonalProduccion.query.filter_by(activo=True)
    personnel = personnel_query.order_by(
        func.lower(PersonalProduccion.nombre).asc()
    ).all()

    processes = []
    for progress, process in progress_rows:
        assignments = assignments_by_progress.get(progress.id, [])
        current = [
            item for item in assignments
            if item['state'] in {'PENDIENTE', 'ACTIVA'}
        ]
        processes.append({
            'progress_id': progress.id,
            'process_id': progress.proceso_id,
            'code': process.codigo,
            'name': process.nombre,
            'order': progress.orden,
            'applies': progress.aplica,
            'state': progress.estado,
            'completed_quantity': progress.cantidad_completada,
            'required_quantity': component.cantidad,
            'real_start': (
                progress.fecha_inicio.isoformat() if progress.fecha_inicio else None
            ),
            'real_end': (
                progress.fecha_fin.isoformat() if progress.fecha_fin else None
            ),
            'responsible': next(
                (item for item in current if item['role'] == 'RESPONSABLE'),
                None,
            ),
            'support': [item for item in current if item['role'] == 'APOYO'],
            'assignment_history': assignments,
        })
    return {
        'component': {
            'id': component.id,
            'code': component.marca,
            'description': component.descripcion,
            'required_quantity': component.cantidad,
        },
        'processes': processes,
        'personnel': [
            {
                'id': person.id,
                'name': person.nombre,
                'active': person.activo,
            }
            for person in personnel
        ],
    }


@produccion_bp.get('/api/produccion/componentes/<int:component_id>/ejecucion')
@login_required
@permission_required('production.view')
def obtener_ejecucion_componente(component_id):
    capabilities = get_schema_capabilities()
    if not capabilities.supports_v5_production_execution:
        return jsonify({
            'success': False,
            'error': 'La captura por proceso requiere Database V5.5 o posterior.',
        }), 409
    try:
        execution = _serialize_component_execution(component_id)
        if execution is None:
            return jsonify({
                'success': False,
                'error': 'El componente no existe.',
            }), 404
        return jsonify({'success': True, 'execution': execution})
    except Exception:
        current_app.logger.exception(
            'component_execution_load_failed',
            extra={'component_id': component_id},
        )
        return jsonify({
            'success': False,
            'error': 'No se pudo consultar la ejecución del componente.',
        }), 500


@produccion_bp.put('/api/produccion/avances/<int:progress_id>/ejecucion-retrospectiva')
@login_required
@permission_required('production.edit')
@production_write_guard('progress', 'progress_id')
def guardar_ejecucion_retrospectiva(progress_id):
    capabilities = get_schema_capabilities()
    if not capabilities.supports_v5_production_execution:
        return jsonify({
            'success': False,
            'error': 'La captura retrospectiva requiere Database V5.5 o posterior.',
        }), 409
    try:
        data = _get_json_object()
        expected_version = _coerce_int(
            data.get('expected_version'),
            'expected_version',
            minimum=1,
        )
        progress = db.session.get(AvanceElementoProcesoV5, progress_id)
        component = (
            db.session.get(ComponenteOT, progress.componente_id)
            if progress is not None else None
        )
        if progress is None or component is None:
            return jsonify({'success': False, 'error': 'El avance no existe.'}), 404
        packing_list = db.session.get(
            PackingList,
            component.pl_id,
            with_for_update=True,
        )
        if packing_list is None or packing_list.archivado:
            return jsonify({
                'success': False,
                'error': 'La Packing List no está disponible.',
            }), 409
        real_start = _coerce_optional_date(
            data.get('real_start'), 'real_start'
        )
        real_end = _coerce_optional_date(data.get('real_end'), 'real_end')
        if real_start and real_end and real_end < real_start:
            raise ValidationError(
                'La fecha real de término no puede ser anterior al inicio.'
            )
        responsible_id = data.get('responsible_personnel_id')
        if responsible_id in ('', None):
            responsible_id = None
        else:
            responsible_id = _coerce_int(
                responsible_id,
                'responsible_personnel_id',
                minimum=1,
            )
        support_ids = _coerce_personnel_ids(
            data.get('support_personnel_ids'),
            'support_personnel_ids',
        )
        observation = _coerce_text(
            data.get('observation'), 'observation', 2000
        )
        idempotency_key = _coerce_text(
            data.get('idempotency_key'),
            'idempotency_key',
            160,
            required=True,
        )
        completed_quantity = _coerce_int(
            data.get('completed_quantity'),
            'completed_quantity',
            minimum=0,
        )
        # A response can be lost after commit. Resolve that exact retry before
        # rejecting its now-stale Packing List version; the service decorator
        # still verifies actor, target and payload fingerprint.
        retry_event = ProductionExecutionService._existing_event(
            idempotency_key
        )
        if (
            int(packing_list.version or 1) != expected_version
            and retry_event is None
        ):
            db.session.rollback()
            return jsonify({
                'success': False,
                'error': 'Otra persona modificó esta Packing List. Recarga la ejecución.',
                'current_version': packing_list.version,
            }), 409
        event = ProductionExecutionService.capture_retrospective_execution(
            progress_id,
            completed_quantity,
            real_start,
            real_end,
            responsible_id,
            support_ids,
            idempotency_key,
            getattr(current_user, 'nombre', None) or f'Usuario {current_user.id}',
            user_id=current_user.id,
            observation=observation,
        )
        if retry_event is None:
            packing_list.incrementar_version()
        db.session.commit()
        _invalidate_operational_dashboard_cache()
        execution = _serialize_component_execution(component.id)
        response = jsonify({
            'success': True,
            'event_id': event.id,
            'entry_mode': 'RETROSPECTIVE_MANUAL',
            'retrospective_sessions_created': 0,
            'version': packing_list.version,
            'execution': execution,
        })
        return _version_headers(response, packing_list)
    except (ValidationError, ProductionExecutionError) as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': 'La ejecución entra en conflicto con otra actualización.',
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'retrospective_execution_save_failed',
            extra={'progress_id': progress_id, 'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'No se pudo guardar la ejecución retrospectiva.',
        }), 500


@produccion_bp.get('/api/produccion/componentes/<int:pl_id>')
@login_required
@permission_required('production.view')
def obtener_componentes(pl_id):
    try:
        packing_list = db.session.get(PackingList, pl_id)
        if packing_list is None or packing_list.archivado:
            return jsonify({
                'success': False,
                'error': 'La packing list no existe.',
            }), 404

        etag = _packing_list_etag(packing_list)
        if request.if_none_match and request.if_none_match.contains(etag):
            response = current_app.response_class(status=304)
            return _version_headers(response, packing_list)

        components = (
            ComponenteOT.query.filter(
                ComponenteOT.pl_id == pl_id,
                func.upper(
                    func.coalesce(ComponenteOT.categoria, 'FABRICACION')
                ) == 'FABRICACION',
            )
            .order_by(ComponenteOT.id.asc())
            .all()
        )
        response = jsonify([
            component.to_dict()
            for component in components
        ])
        return _version_headers(response, packing_list)
    except Exception:
        current_app.logger.exception(
            'packing_list_components_load_failed',
            extra={'packing_list_id': pl_id},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error al consultar los elementos.',
        }), 500


@produccion_bp.get('/api/produccion/ot/<int:ot_id>/avance')
@login_required
@permission_required('production.summary.view')
def obtener_avance_ot(ot_id):
    """Expone el mismo avance físico persistido para todos los módulos."""

    work_order = db.session.execute(
        select(CatalogoOT)
        .where(
            CatalogoOT.item == ot_id,
            CatalogoOT.archivado.is_(False),
        )
        .options(
            selectinload(CatalogoOT.packing_lists)
            .selectinload(PackingList.componentes)
            .selectinload(ComponenteOT.avances_proceso)
            .joinedload(AvanceElementoProceso.proceso),
            selectinload(CatalogoOT.packing_lists)
            .selectinload(PackingList.componentes)
            .joinedload(ComponenteOT.ruta)
            .selectinload(RutaProduccion.procesos)
            .joinedload(RutaProceso.proceso),
        )
    ).scalars().unique().one_or_none()
    if work_order is None:
        return jsonify({
            'success': False,
            'error': 'La OT no existe.',
        }), 404

    return jsonify({
        'success': True,
        'summary': production_progress_summary(work_order),
    })


@produccion_bp.post('/api/produccion/actualizar_celda')
@login_required
@permission_required('production.edit')
@production_write_guard('component', 'id')
def actualizar_celda():
    try:
        data = _get_json_object()
        component_id = _coerce_int(data.get('id'), 'id', minimum=1)
        field_name = data.get('campo')

        if field_name not in EDITABLE_COMPONENT_FIELDS:
            return jsonify({
                'success': False,
                'error': 'El campo solicitado no se puede editar.',
            }), 400

        expected_version = _coerce_optional_int(
            data.get('expected_version'),
            'expected_version',
            minimum=1,
        )
        if REQUIRE_COMPONENT_VERSION and expected_version is None:
            return jsonify({
                'success': False,
                'error': 'Actualiza la pantalla antes de guardar este cambio.',
            }), 428

        component_pl_id = db.session.execute(
            select(ComponenteOT.pl_id).where(ComponenteOT.id == component_id)
        ).scalar_one_or_none()
        if component_pl_id is None:
            return jsonify({
                'success': False,
                'error': 'Elemento no encontrado.',
            }), 404

        packing_list = db.session.get(
            PackingList,
            component_pl_id,
            with_for_update=True,
        )
        if packing_list is None or packing_list.archivado:
            return jsonify({
                'success': False,
                'error': 'La packing list del elemento no existe.',
            }), 409
        current_version = int(packing_list.version or 1)
        if expected_version is not None and expected_version != current_version:
            db.session.rollback()
            return jsonify({
                'success': False,
                'error': 'Otra persona modificó esta packing list. Se recargarán los datos actuales.',
                'current_version': current_version,
            }), 409

        component = db.session.execute(
            select(ComponenteOT)
            .where(ComponenteOT.id == component_id)
            .with_for_update(of=ComponenteOT)
        ).scalar_one_or_none()
        if component is None or component.pl_id != packing_list.id:
            db.session.rollback()
            return jsonify({
                'success': False,
                'error': 'El elemento cambió mientras se guardaba. Actualiza la pantalla.',
            }), 409

        if has_execution_history([component.id]) and field_name in {
            'cantidad', 'categoria', 'tipo', 'operario',
            'hab_real', 'arm_real', 'sol_real', 'lim_real', 'lib_real',
            'gal_real', 'are_real', 'pin_real', 'des_real',
        }:
            db.session.rollback()
            return jsonify({'success': False, 'error': (
                'El elemento tiene historial operativo. Usa los comandos de ejecución '
                'para ajustar avances; los cambios de alcance requieren revisión.'
            )}), 409
        validated_value = _validate_component_value(
            component,
            field_name,
            data.get('valor'),
        )
        work_date = _declared_work_date(data.get('fecha_trabajo'))
        previous_value = getattr(component, field_name)
        adjusted_fields = _apply_process_sequence_rules(
            component,
            field_name,
            validated_value,
            current_user.id,
            work_date,
        ) if field_name in PROCESS_FIELDS else {}
        if previous_value == validated_value and not adjusted_fields:
            if field_name == 'operario':
                _sync_personnel_assignments(
                    component,
                    validated_value,
                    current_user.id,
                )
                db.session.commit()
            response_payload = {
                'success': True,
                'version': packing_list.version,
            }
            if field_name in PROCESS_FIELDS:
                response_payload['adjusted_fields'] = {}
            response = jsonify(response_payload)
            return _version_headers(response, packing_list)

        setattr(component, field_name, validated_value)
        _sync_normalized_process_progress(
            component,
            field_name,
            validated_value,
            current_user.id,
            work_date,
        )
        if field_name == 'operario':
            _sync_personnel_assignments(
                component,
                validated_value,
                current_user.id,
            )
        packing_list.incrementar_version()
        previous_text = str(
            previous_value if previous_value is not None else 'vacío'
        )[:120]
        current_text = str(
            validated_value if validated_value is not None else 'vacío'
        )[:120]
        db.session.add(BitacoraOT(
            ot_id=packing_list.ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(
                current_user,
                'nombre',
                f'Usuario {current_user.id}',
            ),
            mensaje=(
                f'Actualizó {AUDIT_FIELD_LABELS[field_name]} de '
                f'{previous_text} a {current_text} en el elemento '
                f'{component.marca}.'
            ),
            tipo='audit',
        ))
        db.session.commit()
        _invalidate_operational_dashboard_cache()
        response_payload = {
            'success': True,
            'version': packing_list.version,
        }
        if field_name in PROCESS_FIELDS:
            response_payload['adjusted_fields'] = adjusted_fields
        response = jsonify(response_payload)
        return _version_headers(response, packing_list)
    except ValidationError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': 'El valor no cumple las restricciones de producción.',
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'component_update_failed',
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al actualizar el elemento.',
        }), 500


@produccion_bp.put('/api/produccion/ot/<int:ot_id>/configuracion-procesos')
@login_required
@permission_required('production.process.edit')
@production_write_guard('order', 'ot_id')
def actualizar_configuracion_procesos(ot_id):
    try:
        data = _get_json_object()
        expected_version = _coerce_int(
            data.get('expected_version'),
            'expected_version',
            minimum=1,
        )
        work_order = db.session.get(CatalogoOT, ot_id, with_for_update=True)
        if work_order is None or work_order.archivado:
            return jsonify({'success': False, 'error': 'La OT no existe.'}), 404
        if int(work_order.version or 1) != expected_version:
            db.session.rollback()
            return jsonify({
                'success': False,
                'error': 'Otra persona modificó la configuración de esta OT. Actualiza la pantalla.',
                'current_version': work_order.version,
            }), 409

        current_weights, current_active = process_settings(work_order)
        requested_weights = data.get('weights', current_weights)
        requested_active = data.get('active_processes', current_active)
        if not isinstance(requested_weights, dict) or not isinstance(requested_active, dict):
            raise ValidationError('La configuración de procesos no es válida.')
        weights = normalize_process_weights(requested_weights)
        active_processes = normalize_active_processes(requested_active)
        active_weight = sum(
            weights[key]
            for key, enabled in active_processes.items()
            if enabled and key != 'des'
        )
        if active_weight <= 0:
            raise ValidationError('Debe existir al menos un proceso productivo con peso mayor a cero.')

        work_order.process_weights = weights
        work_order.active_processes = active_processes
        work_order.incrementar_version()
        db.session.add(BitacoraOT(
            ot_id=work_order.item,
            usuario_id=current_user.id,
            usuario_nombre=getattr(current_user, 'nombre', f'Usuario {current_user.id}'),
            mensaje='Actualizó la configuración de pesos y procesos de la OT.',
            tipo='audit',
        ))
        db.session.commit()
        _invalidate_operational_dashboard_cache()
        return jsonify({
            'success': True,
            'version': work_order.version,
            'weights': weights,
            'active_processes': active_processes,
        })
    except ValidationError as error:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(error)}), 400
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'process_configuration_update_failed',
            extra={'ot_id': ot_id, 'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'No se pudo guardar la configuración de procesos.',
        }), 500


@produccion_bp.get('/api/mensajes/<int:ot_id>')
@login_required
@permission_required('messages.view')
def obtener_mensajes(ot_id):
    if db.session.get(CatalogoOT, ot_id) is None:
        return jsonify({
            'success': False,
            'error': 'La OT no existe.',
        }), 404

    messages = (
        BitacoraOT.query.filter(
            BitacoraOT.ot_id == ot_id,
            or_(
                BitacoraOT.tipo == 'manual',
                BitacoraOT.tipo.is_(None),
                ),
            )
        .order_by(BitacoraOT.fecha_creacion.asc())
        .all()
    )
    # Marca de aviso importante y confirmación de lectura: listar no registra
    # ninguna lectura (ver docs/NOTIFICATIONS_CONTRACT.md §5).
    return jsonify(notification_service.decorate_messages(
        [message.to_dict() for message in messages], current_user,
    ))


def _sent_message_response(message, *, replayed=False):
    payload = notification_service.decorate_messages([message.to_dict()], current_user)[0]
    return jsonify({'success': True, 'mensaje': payload, 'replayed': replayed})


@produccion_bp.post('/api/mensajes/enviar')
@login_required
@permission_required('messages.write')
def enviar_mensaje():
    idempotency_key = None
    try:
        data = _get_json_object()
        ot_id = _coerce_int(data.get('ot_id'), 'ot_id', minimum=1)
        message = _coerce_text(
            data.get('mensaje'),
            'mensaje',
            MAX_MESSAGE_LENGTH,
            required=True,
        )
        try:
            important, label, idempotency_key = (
                notification_service.validate_important_message(data)
            )
        except notification_service.NotificationError as error:
            return jsonify({'success': False, 'error': error.message}), error.status
        if important and not notification_service.available():
            return jsonify({
                'success': False,
                'error': 'Los avisos importantes requieren la revisión de base '
                         'de datos 20260925_0070.',
            }), 409
        if db.session.get(CatalogoOT, ot_id) is None:
            return jsonify({
                'success': False,
                'error': 'La OT no existe.',
            }), 404
        # El mismo envío reintentado (doble clic, red caída) no crea otro
        # mensaje ni otro aviso.
        replay = notification_service.find_message_replay(current_user.id, idempotency_key)
        if replay is not None:
            return _sent_message_response(replay, replayed=True)

        new_message = BitacoraOT(
            ot_id=ot_id,
            usuario_id=current_user.id,
            usuario_nombre=getattr(
                current_user,
                'nombre',
                f'Usuario {current_user.id}',
            ),
            mensaje=message,
            tipo='manual',
        )
        db.session.add(new_message)
        if important:
            db.session.flush()
            notification_service.publish_important_message(
                new_message, label, current_user, idempotency_key,
            )
        db.session.commit()
        return _sent_message_response(new_message)
    except ValidationError as error:
        return jsonify({'success': False, 'error': str(error)}), 400
    except IntegrityError:
        db.session.rollback()
        replay = notification_service.find_message_replay(
            current_user.id, idempotency_key,
        )
        if replay is not None:
            return _sent_message_response(replay, replayed=True)
        current_app.logger.exception(
            'message_create_conflict',
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un conflicto al enviar el mensaje. Vuelve a intentarlo.',
        }), 409
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'message_create_failed',
            extra={'user_id': current_user.get_id()},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al enviar el mensaje.',
        }), 500


@produccion_bp.delete('/api/mensajes/eliminar/<int:msg_id>')
@login_required
@permission_required('messages.write')
def eliminar_mensaje(msg_id):
    try:
        message = db.session.get(BitacoraOT, msg_id)
        if message is None:
            return jsonify({
                'success': False,
                'error': 'El mensaje no existe.',
            }), 404
        if message.tipo not in (None, 'manual'):
            return jsonify({
                'success': False,
                'error': (
                    'Los eventos del historial no se eliminan desde Mensajes.'
                ),
            }), 403
        # Cada quien retira lo que escribió. `messages.write` autoriza a
        # participar en la conversación, no a borrar la de otra persona.
        if message.usuario_id != current_user.id:
            return jsonify({
                'success': False,
                'error': 'Solo puedes eliminar los mensajes que escribiste.',
            }), 403

        # Retirarlo también retira su aviso y su confirmación de lectura.
        notification_service.forget_message(message)
        db.session.delete(message)
        db.session.commit()
        return jsonify({'success': True})
    except Exception:
        db.session.rollback()
        current_app.logger.exception(
            'message_delete_failed',
            extra={'message_id': msg_id},
        )
        return jsonify({
            'success': False,
            'error': 'Ocurrió un error interno al eliminar el mensaje.',
        }), 500


@produccion_bp.get('/api/produccion/buscar_codigo/<string:codigo>')
@login_required
@permission_required('production.view')
def buscar_por_codigo(codigo):
    try:
        normalized_code = codigo.strip().lower()
        if not MIN_TRACKING_CODE_LENGTH <= len(normalized_code) <= 100:
            return jsonify({
                'error': (
                    f'Ingresa al menos {MIN_TRACKING_CODE_LENGTH} caracteres.'
                ),
            }), 400

        escaped_code = (
            normalized_code
            .replace('\\', '\\\\')
            .replace('%', '\\%')
            .replace('_', '\\_')
        )
        is_prefix_search = (
                normalized_code.endswith('-')
                or normalized_code.isalpha()
        )
        search_pattern = (
            f'{escaped_code}%'
            if is_prefix_search
            else escaped_code
        )
        brand_expression = func.lower(ComponenteOT.marca)

        results = (
            db.session.query(
                CatalogoOT.ot,
                CatalogoOT.estado,
                PackingList.nombre.label('pl_nombre'),
                ComponenteOT.marca,
                ComponenteOT.descripcion,
                ComponenteOT.cantidad,
            )
            .select_from(ComponenteOT)
            .join(PackingList, ComponenteOT.pl_id == PackingList.id)
            .join(CatalogoOT, PackingList.ot_id == CatalogoOT.item)
            .filter(
                brand_expression.like(
                    search_pattern,
                    escape='\\',
                )
            )
            .order_by(
                CatalogoOT.ot.desc(),
                PackingList.orden.asc(),
                PackingList.id.asc(),
                ComponenteOT.marca.asc(),
                ComponenteOT.id.asc(),
            )
            .limit(MAX_TRACKING_RESULTS + 1)
            .all()
        )

        truncated = len(results) > MAX_TRACKING_RESULTS
        response = jsonify([
            {
                'ot': row.ot,
                'estado': row.estado,
                'pl_nombre': row.pl_nombre,
                'marca': row.marca,
                'descripcion': row.descripcion,
                'cantidad': row.cantidad,
            }
            for row in results[:MAX_TRACKING_RESULTS]
        ])
        response.headers['X-Result-Limit'] = str(MAX_TRACKING_RESULTS)
        response.headers['X-Results-Truncated'] = (
            'true' if truncated else 'false'
        )
        return response
    except Exception:
        current_app.logger.exception(
            'component_code_search_failed',
            extra={'query_length': len(codigo)},
        )
        return jsonify({
            'error': 'Ocurrió un error al realizar la búsqueda.',
        }), 500
