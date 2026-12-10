"""Cached schema capabilities for the additive V4/V5 transition.

Alembic remains the source of truth.  This module reads its current revision at
most once per process/engine and never repairs or migrates the active database.
"""

from dataclasses import dataclass, fields
from functools import lru_cache
import os
from pathlib import Path
import re
import time
from threading import Lock

from sqlalchemy import inspect, text

from db_config import db


V5_FOUNDATIONS_REVISION = '20260830_0020'
V5_PACKING_LIST_REVISIONS_REVISION = '20260830_0021'
V5_PRODUCTION_ROUTE_VERSIONS_REVISION = '20260830_0023'
V5_PRODUCTION_EXECUTION_REVISION = '20260830_0024'
V5_PRODUCTION_BACKFILL_REVISION = '20260830_0025'
V6_PRODUCTION_LABOR_REVISION = '20260905_0027'
MANUAL_OT_ROUTES_REVISION = '20260907_0028'
TRACKING_PHOTO_CAPTURE_DATE_REVISION = '20260908_0029'
TRACKING_DOCUMENTS_V2_REVISION = '20260908_0030'
WORK_DATE_ORIGIN_REVISION = '20260912_0038'
OT_ORIGEN_REVISION = '20260912_0039'
OT_PLANIFICACION_REVISION = '20260912_0040'
OT_FECHAS_DE_CIERRE_REVISION = '20260912_0041'
OT_PLAN_PROCESO_REVISION = '20260912_0042'
OT_NOTA_OPERATIVA_REVISION = '20260913_0044'
OT_DOCUMENTO_ORIGEN_REVISION = '20260913_0045'
ATTENDANCE_REVISION = '20260925_0069'
NOTIFICATIONS_REVISION = '20260925_0070'
SUPPORT_CENTER_REVISION = '20260926_0071'
ATTENDANCE_UNASSIGNED_REVISION = '20260928_0072'
OT_SCOPE_REVISION = '20260928_0073'
STRUCTURE_BATCHES_REVISION = '20260928_0074'
LABOR_INTERVALS_REVISION = '20260930_0076'
PHOTO_INBOX_REVISION = '20260930_0077'
PHOTO_BATCH_REVISION = '20260930_0079'
OPTIONAL_FABRICATION_START_REVISION = '20261001_0080'
LABOR_LOTS_REVISION = '20261001_0081'
LABOR_SCOPE_REVISION = '20261001_0082'
PHOTO_QUEUE_REVISION = '20261002_0084'
OT_HEADER_PHOTO_REVISION = '20261003_0085'
OT_HEADER_DRIVE_REVISION = '20261004_0086'
PHOTO_DRIVE_SOURCES_REVISION = '20261005_0088'
PHOTO_MATERIAL_DESTINATIONS_REVISION = '20261005_0089'
PHOTO_MOVEMENT_REVISION = '20261006_0091'
LABOR_SHEETS_REVISION = '20261009_0092'
LABOR_HISTORY_REVISION = '20261009_0093'
AUTH_SESSIONS_REVISION = '20261014_0094'
ORDER_DISPATCH_REVISION = '20261014_0095'
SIMPLE_PRODUCTION_REVISION = '20261017_0096'
PHOTO_MANUAL_DESTINATIONS_REVISION = '20261019_0097'
PACKING_PROGRESS_REVISION = '20261125_0099'
ORDER_PROGRESS_ACCESS_REVISION = '20261127_0101'
PRODUCTION_DAYS_REVISION = '20261129_0102'
MFA_REVISION = '20261202_0107'
PARTICIPATION_REVISION = '20261203_0108'
PASSWORD_RESET_CODES_REVISION = '20261210_0109'

#: La revisión más antigua sobre la que esta versión del código puede servir.
#: Por debajo, los modelos mapean sin condición columnas que la base no tiene
#: (0040 renombra la tabla de planificación; 0041 añade columnas que
#: ``CatalogoOTV5`` lee siempre): la base responde a ``SELECT 1`` pero leer una
#: OT falla. Las revisiones posteriores son capacidades opcionales con rama
#: degradada. Subir este mínimo cuando una migración deje de ser opcional.
# Producción abre el packing list y su hoja de avance como flujo principal.
MINIMUM_SUPPORTED_REVISION = ORDER_PROGRESS_ACCESS_REVISION

_MIGRATIONS = Path(__file__).resolve().parents[1] / 'migrations' / 'versions'


@dataclass(frozen=True)
class SchemaCapabilities:
    alembic_revision: str | None
    supports_v5_foundations: bool
    supports_v5_packing_list_revisions: bool
    supports_v5_production_route_versions: bool
    supports_v5_production_execution: bool
    supports_v5_production_backfill: bool
    #: 20260905_0027: puestos_produccion, tareo and the personnel rate columns.
    supports_v6_production_labor: bool
    #: 20260907_0028: rutas_produccion.ot_id ownership.
    supports_manual_ot_routes: bool
    #: 20260908_0029: fotos_seguimiento.fecha_captura.
    supports_tracking_photo_capture_date: bool
    #: 20260908_0030: multiple Drive references per OT/document category.
    supports_tracking_documents_v2: bool
    # A partir de aquí las banderas llevan valor por defecto: un doble de
    # prueba escrito antes de que la capacidad existiera sigue construyéndose,
    # y una capacidad todavía desconocida es, correctamente, falsa.
    #: 20260912_0038: bloqueos_ot.area_solicitante y
    #: avance_elemento_proceso.origen_fecha.
    supports_work_date_origin: bool = False
    #: 20260912_0039: la tabla ot_origen.
    supports_ot_origen: bool = False
    #: 20260912_0040: ot_produccion_meta renombrada a ot_planificacion, con
    #: prioridad, compromiso vigente y plan de despacho. A diferencia de las
    #: demás, ésta no marca una capacidad opcional: es un renombre, y el código
    #: que mapea el modelo exige la revisión. Sirve para poder informarlo.
    supports_ot_planificacion: bool = False
    #: 20260912_0041: ot_ciclo_vida.fecha_produccion_terminada y fecha_cierre.
    #: Como la 0040, no es opcional: las columnas cuelgan directamente de
    #: ``CatalogoOTV5``, así que leer una fila ya las exige. Sirve para poder
    #: informar la capacidad, no para elegir una rama degradada.
    supports_ot_fechas_de_cierre: bool = False
    #: 20260912_0042: la tabla ot_plan_proceso, el plan por proceso.
    supports_ot_plan_proceso: bool = False
    #: 20260913_0044: ot_nota_operativa y el permiso ot.note.edit.
    supports_ot_nota_operativa: bool = False
    #: 20260913_0045: documento de origen por PDF: campos documentales de
    #: ot_origen, ot_sub_ot, ot_documento_analisis y la categoría «origen».
    supports_ot_documento_origen: bool = False
    #: 20260925_0069: personal, periodos, incidencias, alertas duraderas y
    #: vínculo con la ficha de producción.
    supports_attendance: bool = False
    #: 20260925_0070: notificaciones, destinatarios, suscripciones, mensajes
    #: importantes con su lectura y anticipación de vencimiento por OT.
    supports_notifications: bool = False
    #: 20260926_0071: buzón de soporte, recorridos de bienvenida y el permiso
    #: support.manage.
    supports_support_center: bool = False
    #: 20260928_0072: grupo «Sin asignar» para el personal que llega del
    #: terminal sin área.
    supports_attendance_unassigned: bool = False
    #: 20260928_0073: alcance operativo de la OT: Sub-OT con estado, sites,
    #: estructuras identificadas, aclaraciones y los permisos ot.scope.*.
    supports_ot_scope: bool = False
    #: 20260928_0074: tipos de estructura con plantilla, cobertura de Packing
    #: List y libro de avance por lotes de estructuras.
    supports_structure_batches: bool = False
    #: 20260930_0076: declared intervals, retry keys and capture provenance.
    supports_labor_intervals: bool = False
    supports_photo_inbox: bool = False
    supports_photo_batches: bool = False
    supports_labor_lots: bool = False
    supports_labor_scope: bool = False
    supports_optional_fabrication_start: bool = False
    #: 20261002_0084: reintentos con espera y estado del consumidor de fotos.
    supports_photo_queue: bool = False
    supports_ot_header_photo: bool = False
    supports_ot_header_drive: bool = False
    supports_photo_drive_sources: bool = False
    supports_photo_material_destinations: bool = False
    supports_photo_manual_destinations: bool = False
    supports_photo_movement: bool = False
    supports_labor_sheets: bool = False
    supports_labor_history: bool = False
    supports_order_dispatch: bool = False
    supports_simple_production: bool = False
    supports_packing_progress: bool = False
    supports_production_days: bool = False
    supports_mfa: bool = False
    supports_progress_participation: bool = False
    #: 20261210_0109: correo de la cuenta y códigos para recuperar la contraseña.
    supports_password_reset_codes: bool = False


_capabilities_lock = Lock()
_cached_engine_id = None
_cached_capabilities = None
_cached_at = 0.0


def _incomplete_ttl():
    """Seconds an INCOMPLETE capability snapshot may be reused.

    A migration applied while workers are running would otherwise leave every
    process reporting the old revision until it is restarted.  A snapshot that
    already has every capability is cached for the life of the engine, because
    the revision only ever moves forward; an incomplete one is re-read after a
    short interval so a fresh migration is picked up on its own.
    """
    try:
        return max(0, int(os.environ.get('SCHEMA_CAPABILITY_TTL_SECONDS', '30')))
    except (TypeError, ValueError):
        return 30


def _revision_key(revision):
    if not revision:
        return None
    date_part, separator, sequence_part = str(revision).partition('_')
    if not separator or not date_part.isdigit() or not sequence_part.isdigit():
        return None
    return int(date_part), int(sequence_part)


def _at_least(revision, minimum):
    current_key = _revision_key(revision)
    minimum_key = _revision_key(minimum)
    return bool(current_key and minimum_key and current_key >= minimum_key)


def _read_capabilities(engine):
    with engine.connect() as connection:
        if not inspect(connection).has_table('alembic_version'):
            revision = None
        else:
            revisions = connection.execute(
                text('SELECT version_num FROM alembic_version')
            ).scalars().all()
            revision = max(revisions, key=_revision_key) if revisions else None
    return SchemaCapabilities(
        alembic_revision=revision,
        supports_v5_foundations=_at_least(
            revision, V5_FOUNDATIONS_REVISION
        ),
        supports_v5_packing_list_revisions=_at_least(
            revision, V5_PACKING_LIST_REVISIONS_REVISION
        ),
        supports_v5_production_route_versions=_at_least(
            revision, V5_PRODUCTION_ROUTE_VERSIONS_REVISION
        ),
        supports_v5_production_execution=_at_least(
            revision, V5_PRODUCTION_EXECUTION_REVISION
        ),
        supports_v5_production_backfill=_at_least(
            revision, V5_PRODUCTION_BACKFILL_REVISION
        ),
        supports_v6_production_labor=_at_least(
            revision, V6_PRODUCTION_LABOR_REVISION
        ),
        supports_manual_ot_routes=_at_least(
            revision, MANUAL_OT_ROUTES_REVISION
        ),
        supports_tracking_photo_capture_date=_at_least(
            revision, TRACKING_PHOTO_CAPTURE_DATE_REVISION
        ),
        supports_tracking_documents_v2=_at_least(
            revision, TRACKING_DOCUMENTS_V2_REVISION
        ),
        supports_work_date_origin=_at_least(
            revision, WORK_DATE_ORIGIN_REVISION
        ),
        supports_ot_origen=_at_least(revision, OT_ORIGEN_REVISION),
        supports_ot_planificacion=_at_least(
            revision, OT_PLANIFICACION_REVISION
        ),
        supports_ot_fechas_de_cierre=_at_least(
            revision, OT_FECHAS_DE_CIERRE_REVISION
        ),
        supports_ot_plan_proceso=_at_least(
            revision, OT_PLAN_PROCESO_REVISION
        ),
        supports_ot_nota_operativa=_at_least(
            revision, OT_NOTA_OPERATIVA_REVISION
        ),
        supports_ot_documento_origen=_at_least(
            revision, OT_DOCUMENTO_ORIGEN_REVISION,
        ),
        supports_attendance=_at_least(revision, ATTENDANCE_REVISION),
        supports_notifications=_at_least(revision, NOTIFICATIONS_REVISION),
        supports_support_center=_at_least(revision, SUPPORT_CENTER_REVISION),
        supports_attendance_unassigned=_at_least(revision, ATTENDANCE_UNASSIGNED_REVISION),
        supports_ot_scope=_at_least(revision, OT_SCOPE_REVISION),
        supports_structure_batches=_at_least(revision, STRUCTURE_BATCHES_REVISION),
        # 0078 was released before the still-local 0076/0077 branch.
        supports_labor_intervals=revision != '20260930_0078' and _at_least(revision, LABOR_INTERVALS_REVISION),
        supports_photo_inbox=revision != '20260930_0078' and _at_least(revision, PHOTO_INBOX_REVISION),
        supports_photo_batches=_at_least(revision, PHOTO_BATCH_REVISION),
        supports_labor_lots=_at_least(revision, LABOR_LOTS_REVISION),
        supports_labor_scope=_at_least(revision, LABOR_SCOPE_REVISION),
        supports_optional_fabrication_start=_at_least(revision, OPTIONAL_FABRICATION_START_REVISION),
        supports_photo_queue=_at_least(revision, PHOTO_QUEUE_REVISION),
        supports_ot_header_photo=_at_least(revision, OT_HEADER_PHOTO_REVISION),
        supports_ot_header_drive=_at_least(revision, OT_HEADER_DRIVE_REVISION),
        supports_photo_drive_sources=_at_least(revision, PHOTO_DRIVE_SOURCES_REVISION),
        supports_photo_material_destinations=_at_least(revision, PHOTO_MATERIAL_DESTINATIONS_REVISION),
        supports_photo_manual_destinations=_at_least(revision, PHOTO_MANUAL_DESTINATIONS_REVISION),
        supports_packing_progress=_at_least(revision, PACKING_PROGRESS_REVISION),
        supports_production_days=_at_least(revision, PRODUCTION_DAYS_REVISION),
        supports_mfa=_at_least(revision, MFA_REVISION),
        supports_progress_participation=_at_least(revision, PARTICIPATION_REVISION),
        supports_password_reset_codes=_at_least(revision, PASSWORD_RESET_CODES_REVISION),
        supports_photo_movement=_at_least(revision, PHOTO_MOVEMENT_REVISION),
        supports_labor_sheets=_at_least(revision, LABOR_SHEETS_REVISION),
        supports_labor_history=_at_least(revision, LABOR_HISTORY_REVISION),
        supports_order_dispatch=_at_least(revision, ORDER_DISPATCH_REVISION),
        supports_simple_production=_at_least(revision, SIMPLE_PRODUCTION_REVISION),
    )


def _is_complete(capabilities):
    """Every capability present: nothing a later migration could still add.

    It reads every ``supports_*`` field instead of a hand-kept list. The list
    stopped at the V5/V6 flags, so a snapshot without attendance or the OT
    origin columns counted as complete, was cached for the life of the
    process, and a migration applied afterwards stayed invisible until a
    restart (it happened with 20260925_0069).
    """
    return bool(capabilities) and all(
        getattr(capabilities, item.name)
        for item in fields(capabilities)
        if item.name.startswith('supports_')
    )


def _is_fresh(capabilities):
    if _is_complete(capabilities):
        return True
    return (time.monotonic() - _cached_at) < _incomplete_ttl()


def get_schema_capabilities():
    """Return capabilities cached for the active Flask-SQLAlchemy engine."""
    global _cached_engine_id, _cached_capabilities, _cached_at
    engine = db.engine
    engine_id = id(engine)
    if (
        _cached_engine_id == engine_id
        and _cached_capabilities is not None
        and _is_fresh(_cached_capabilities)
    ):
        return _cached_capabilities
    with _capabilities_lock:
        if (
            _cached_engine_id != engine_id
            or _cached_capabilities is None
            or not _is_fresh(_cached_capabilities)
        ):
            _cached_capabilities = _read_capabilities(engine)
            _cached_engine_id = engine_id
            _cached_at = time.monotonic()
    return _cached_capabilities


@lru_cache(maxsize=1)
def migration_graph():
    """(cabezas, revisiones conocidas) leídas de ``migrations/versions``.

    Se leen los archivos en vez de cargar Alembic: importar las 80 migraciones
    para responder una sonda sería caro, y la cadena es lineal.
    """
    revisions = {}
    for path in _MIGRATIONS.glob('*.py'):
        source = path.read_text(encoding='utf-8')
        current = re.search(r"^revision\s*=\s*['\"]([^'\"]+)", source, re.M)
        previous = re.search(r"^down_revision\s*=\s*['\"]([^'\"]+)", source, re.M)
        if current:
            revisions[current.group(1)] = previous.group(1) if previous else None
    parents = {value for value in revisions.values() if value}
    heads = frozenset(key for key in revisions if key not in parents)
    return heads, frozenset(revisions)


def schema_status(capabilities=None):
    """Qué tan compatible es la base con este código, para la sonda de listo.

    - ``incompatible``: sin revisión de Alembic o anterior al mínimo. La base
      responde pero esta versión no puede servir sobre ella.
    - ``current``: en la cabeza que trae el código.
    - ``behind``: entre el mínimo y la cabeza. Sirve con capacidades
      degradadas; es el estado normal mientras una migración está pendiente.
    - ``ahead``: una revisión que este código no conoce, p. ej. tras volver a
      una imagen anterior. Las migraciones son aditivas, así que sirve.
    """
    capabilities = capabilities or get_schema_capabilities()
    revision = capabilities.alembic_revision
    if not revision or not _at_least(revision, MINIMUM_SUPPORTED_REVISION):
        return 'incompatible'
    heads, known = migration_graph()
    if revision in heads:
        return 'current'
    return 'behind' if revision in known else 'ahead'


def reset_schema_capabilities():
    """Clear the process cache when tests replace the active database."""
    global _cached_engine_id, _cached_capabilities, _cached_at
    with _capabilities_lock:
        _cached_engine_id = None
        _cached_capabilities = None
        _cached_at = 0.0
