"""Archive exact Excel bytes and revise existing identities without erasing progress."""
import base64
import hashlib
import io
import json
from zipfile import ZipFile, BadZipFile
from datetime import date
from decimal import Decimal
from db_config import db
from models.packing_progress import PackingSourceFile, PackingProgress
from models.produccion import ComponenteOT, ImportacionPackingList, ProcesoProduccion
from services.packing_progress_service import ProgressError, execute
from services.scope_integrity import has_operational_history


def archive_source(packing, payload, metadata, actor):
    raw = payload.get('source_file')
    if raw is None:  # Historical clients remain compatible; new UI always sends the original.
        return
    if not isinstance(raw, dict) or not isinstance(raw.get('base64'), str) or len(raw['base64']) > 14_000_000:
        raise ProgressError('El archivo original supera el máximo de 10 MB.')
    try:
        content = base64.b64decode(raw['base64'], validate=True)
        with ZipFile(io.BytesIO(content)) as zipped:
            if sum(f.file_size for f in zipped.infolist()) > 60_000_000:
                raise ProgressError('El Excel descomprimido supera el límite permitido.')
        from openpyxl import load_workbook
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        try:
            sheet = workbook.worksheets[0]
            header = list(sheet.iter_rows(min_row=1, max_row=40, values_only=True))
            from controllers.produccion_controller import _canonical_ot_code, _validate_import_ot
            from models.catalogo_ot import CatalogoOT
            import re
            detected = []
            for row in header:
                text = ' '.join(str(v or '') for v in row)
                for match in re.finditer(r'\bOT\s*[:#-]?\s*(?:20\d{2}|\d{2})\s*[-_/]\s*\d{1,4}\b', text, re.I):
                    detected.append(_canonical_ot_code(match.group()))
            if not detected and not _canonical_ot_code(metadata['archivo']).startswith('20'):
                raise ProgressError('No se pudo verificar la OT del archivo original.')
            _validate_import_ot(db.session.get(CatalogoOT, packing.ot_id), list(dict.fromkeys(detected)),
                metadata['archivo'], metadata['ot_diferencia_confirmada'])
        finally:
            workbook.close()
    except (ValueError, BadZipFile, IndexError, KeyError) as error:
        raise ProgressError(f'No se pudo conservar el Excel original: {error}') from None
    rows = raw.get('rows', [])
    if not isinstance(rows, list) or len(rows) > 5000:
        raise ProgressError('Las filas originales no son válidas.')
    db.session.add(PackingSourceFile(pl_id=packing.id, packing_version=packing.version,
        filename=metadata['archivo'], sha256=hashlib.sha256(content).hexdigest(), content=content,
        imported_rows=rows, corrections=metadata['ajustes'], scope=metadata['alcance_fabricacion'], actor_id=actor.id))


def revise_with_progress(packing, components, payload, metadata, actor, route, route_steps):
    from controllers.produccion_controller import _normalized_process_rows, _initialize_legacy_route_progress
    control = db.session.get(PackingProgress, packing.id)
    if not control:
        return False
    if not actor.has_permission('production.lot.correct'):
        raise ProgressError('Este lote ya tiene avance: sólo el administrador puede revisarlo o cambiar su multiplicador.', 403)
    if payload.get('reconcile_avance') is not True:
        raise ProgressError('Este packing list tiene Avance. Confirma una revisión conservando la distribución existente.', 409)
    if payload.get('expected_progress_version') != control.version:
        raise ProgressError('Avance cambió mientras revisabas el Excel. Recarga antes de confirmar.', 409)
    if not str(payload.get('revision_observation', '')).strip():
        raise ProgressError('Explica la revisión del packing list.')
    current = ComponenteOT.query.filter_by(pl_id=packing.id).all()
    def identity(row):
        if isinstance(row, dict):
            return (row['marca'].strip().upper(), (row.get('ubicacion') or '').strip().upper())
        return (row.marca.strip().upper(), (row.ubicacion or '').strip().upper())
    old = {identity(c): c for c in current}
    incoming = {identity(c): c for c in components}
    if len(old) != len(current) or len(incoming) != len(components):
        raise ProgressError('La revisión contiene marcas y ubicaciones duplicadas. Corrige las identidades antes de confirmar.')
    imported = ImportacionPackingList(pl_id=packing.id, archivo=metadata['archivo'], hoja=metadata['hoja'],
        cantidad_items=len(components), advertencias=metadata['advertencias'], creado_por_id=actor.id)
    db.session.add(imported)
    db.session.flush()
    progress_fields = ('hab_real', 'arm_real', 'sol_real', 'lim_real', 'lib_real', 'gal_real', 'are_real', 'pin_real', 'des_real')
    protected_fields = {*progress_fields, 'ruta_codigo', 'operario', 'estado_suministro', 'fecha_realizacion', 'fecha_inicio_real', 'fecha_termino_real'}
    for key, c in old.items():
        if key not in incoming:
            if has_operational_history([c.id]):
                raise ProgressError(f'{c.marca}: tiene historial de Procesos y no puede retirarse.', 409)
            db.session.delete(c)
    for key, values in incoming.items():
        c = old.get(key)
        if c:
            if any((getattr(c, f) or 0) > values['cantidad'] for f in progress_fields) or any(
                    (p.cantidad_completada or 0) > values['cantidad'] for p in c.avances_proceso):
                raise ProgressError(f'{c.marca}: la nueva cantidad es menor que sus operaciones registradas.', 409)
            for field, value in values.items():
                if field not in protected_fields:
                    setattr(c, field, value)
            c.importacion_id = imported.id
        else:
            fields = dict(values)
            fields.pop('ruta_codigo', None)
            if route and fields['categoria'] == 'FABRICACION':
                _initialize_legacy_route_progress(fields, route_steps)
            c = ComponenteOT(pl_id=packing.id, ruta_id=route.id if route and fields['categoria'] == 'FABRICACION' else None,
                importacion_id=imported.id, **fields)
            db.session.add(c)
            db.session.flush()
            if c.ruta_id:
                catalog = ProcesoProduccion.query.filter_by(activo=True).all()
                db.session.add_all(_normalized_process_rows(c, route_steps, catalog, actor.id))
    db.session.flush()
    packing.incrementar_version()
    db.session.flush()
    execute(packing.ot_id, packing.id, dict(action='reconcile', confirmed=True,
        expected_version=control.version, packing_version=packing.version,
        retry_key=payload.get('revision_retry_key'), date=payload.get('revision_date'),
        observation=payload['revision_observation']), actor)
    archive_source(packing, payload, metadata, actor)
    return True
