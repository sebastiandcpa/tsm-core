"""Application boundary for the one manual manufacturing route owned by an OT.

Draft steps may be incomplete, but they are never normalized to 100. Published
versions stay immutable through the existing V5 route service and PostgreSQL
triggers. Once an OT has operational evidence, this V1 workflow locks the
route instead of attempting a destructive rewrite of execution history.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from sqlalchemy import func, select

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AvanceElementoProcesoV5,
    BitacoraOT,
    ComponenteOT,
    ComponenteOTV5,
    PackingList,
    ProcesoProduccionV5,
    RutaProduccion,
    RutaProduccionOT,
    RutaVersion,
    RutaVersionProceso,
)
from services.production_lifecycle import is_closed_state, lifecycle_state
from services.production_progress import reset_v5_route_cache
from services.production_route_service import ProductionRouteService
from services.scope_integrity import (
    has_operational_history,
    has_order_operational_history,
)


HUNDRED = Decimal('100.00')
CENT = Decimal('0.01')


class ManualOTRouteError(ValueError):
    """A stable API error raised by the manual OT route workflow."""

    def __init__(self, code: str, message: str, status: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def _weight(value) -> Decimal:
    if isinstance(value, bool):
        raise ManualOTRouteError('INVALID_WEIGHT', 'Cada peso debe ser numérico.')
    try:
        parsed = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ManualOTRouteError(
            'INVALID_WEIGHT', 'Cada peso debe ser numérico.'
        ) from exc
    if not parsed.is_finite():
        raise ManualOTRouteError('INVALID_WEIGHT', 'Cada peso debe ser finito.')
    if parsed < 0 or parsed > HUNDRED:
        raise ManualOTRouteError('INVALID_WEIGHT', 'Cada peso debe estar entre 0 y 100.')
    rounded = parsed.quantize(CENT)
    if parsed != rounded:
        raise ManualOTRouteError(
            'INVALID_WEIGHT', 'Cada peso admite como máximo dos decimales.'
        )
    if rounded < 0 or rounded > HUNDRED:
        raise ManualOTRouteError(
            'INVALID_WEIGHT', 'Cada peso debe estar entre 0 y 100.'
        )
    return rounded


def _fabrication_components(order_id: int):
    return db.session.execute(
        select(ComponenteOT)
        .join(PackingList, ComponenteOT.pl_id == PackingList.id)
        .where(
            PackingList.ot_id == order_id,
            PackingList.archivado.is_(False),
            func.upper(func.coalesce(ComponenteOT.categoria, 'FABRICACION'))
            == 'FABRICACION',
        )
        .order_by(ComponenteOT.id)
    ).scalars().all()


def _route_lock(order_id: int, component_ids: list[int] | None = None):
    if is_closed_state(lifecycle_state(order_id)):
        return True, 'La producción está terminada o la OT está cerrada.'
    has_history = (
        has_order_operational_history(order_id)
        if component_ids is None
        else has_operational_history(component_ids)
    )
    if has_history:
        return True, (
            'La OT ya tiene historial operativo. La ruta queda congelada para '
            'preservar sus ejecuciones.'
        )
    return False, None


class ManualOTRouteService:
    """Create, edit and activate the route owned by one work order."""

    @staticmethod
    def owned_route(order_id: int):
        return RutaProduccionOT.query.filter_by(ot_id=order_id).one_or_none()

    @staticmethod
    def lock_state(order_id: int, component_ids: list[int] | None = None):
        return _route_lock(order_id, component_ids)

    @staticmethod
    def _lock_order(order_id: int):
        order = db.session.get(
            CatalogoOT,
            order_id,
            with_for_update=True,
            populate_existing=True,
        )
        if order is None or order.archivado:
            raise ManualOTRouteError(
                'PRODUCTION_ORDER_NOT_FOUND',
                'La orden de producción solicitada no existe.',
                404,
            )
        from services.simple_production import is_simple
        if is_simple(order_id):
            raise ManualOTRouteError('SIMPLE_PRODUCTION', 'Esta OT registra entregables con seguimiento simple.', 409)
        locked, reason = _route_lock(order_id)
        if locked:
            raise ManualOTRouteError('ROUTE_LOCKED', reason or 'La ruta está bloqueada.', 409)
        return order

    @staticmethod
    def _validate_steps(raw_steps):
        if not isinstance(raw_steps, list):
            raise ManualOTRouteError(
                'INVALID_ROUTE_STEPS', 'steps debe ser una lista ordenada.'
            )
        if len(raw_steps) > 50:
            raise ManualOTRouteError(
                'INVALID_ROUTE_STEPS', 'La ruta admite hasta 50 procesos.'
            )

        parsed = []
        process_ids = []
        total = Decimal('0.00')
        for raw in raw_steps:
            if not isinstance(raw, dict) or type(raw.get('process_id')) is not int:
                raise ManualOTRouteError(
                    'INVALID_ROUTE_STEPS', 'Cada paso requiere process_id entero.'
                )
            process_id = raw['process_id']
            if process_id < 1 or process_id in process_ids:
                raise ManualOTRouteError(
                    'INVALID_ROUTE_STEPS', 'La ruta contiene procesos duplicados o inválidos.'
                )
            numeric_weight = _weight(raw.get('weight'))
            process_ids.append(process_id)
            parsed.append((process_id, numeric_weight))
            total += numeric_weight

        if total > HUNDRED:
            raise ManualOTRouteError(
                'ROUTE_WEIGHT_EXCEEDED',
                'El peso total no puede superar 100%. No se normalizaron los valores.',
            )

        processes = (
            ProcesoProduccionV5.query
            .filter(
                ProcesoProduccionV5.id.in_(process_ids),
                ProcesoProduccionV5.activo.is_(True),
                ProcesoProduccionV5.cuenta_avance_fisico.is_(True),
            )
            .all()
            if process_ids else []
        )
        if {process.id for process in processes} != set(process_ids):
            raise ManualOTRouteError(
                'INVALID_ROUTE_PROCESS',
                'La ruta contiene un proceso inactivo o que no aporta avance físico.',
            )
        return parsed, total

    @staticmethod
    def save_draft(order_id: int, payload, actor):
        ManualOTRouteService._lock_order(order_id)
        if not isinstance(payload, dict):
            raise ManualOTRouteError('INVALID_ROUTE', 'Se requiere un objeto JSON.')
        name = str(payload.get('name') or '').strip()
        if not name or len(name) > 100:
            raise ManualOTRouteError(
                'INVALID_ROUTE_NAME',
                'El nombre de la ruta es obligatorio y admite hasta 100 caracteres.',
            )
        parsed_steps, total = ManualOTRouteService._validate_steps(
            payload.get('steps')
        )

        route = ManualOTRouteService.owned_route(order_id)
        if route is None:
            code = f'OTM-{order_id}'
            if RutaProduccion.query.filter_by(codigo=code).first() is not None:
                raise ManualOTRouteError(
                    'ROUTE_CODE_CONFLICT',
                    'No se pudo reservar el identificador interno de la ruta.',
                    409,
                )
            route = RutaProduccionOT(
                ot_id=order_id,
                codigo=code,
                nombre=name,
                descripcion='Ruta manual propiedad de la OT.',
                activo=True,
            )
            db.session.add(route)
            db.session.flush()
        else:
            route.nombre = name
            route.activo = True

        draft = (
            RutaVersion.query
            .filter_by(ruta_id=route.id, estado='BORRADOR')
            .order_by(RutaVersion.numero_version.desc())
            .first()
        )
        if draft is None:
            current = RutaVersion.query.filter_by(
                ruta_id=route.id, estado='PUBLICADA', es_actual=True
            ).one_or_none()
            draft = (
                ProductionRouteService.create_next_version(current.id, 'Edición manual OT')
                if current is not None
                else ProductionRouteService.create_draft(route.id, 'Edición manual OT')
            )

        # Replacing an unpublished draft is safe: no execution row may point to
        # it. Published steps are never updated or deleted.
        RutaVersionProceso.query.filter_by(ruta_version_id=draft.id).delete(
            synchronize_session=False
        )
        db.session.flush()
        for order, (process_id, numeric_weight) in enumerate(parsed_steps):
            db.session.add(RutaVersionProceso(
                ruta_version_id=draft.id,
                proceso_id=process_id,
                orden=order,
                obligatorio=True,
                peso=numeric_weight,
            ))
        draft.notas = f'Borrador manual OT; total configurado {total:.2f}%'
        db.session.add(BitacoraOT(
            ot_id=order_id,
            usuario_id=actor.id,
            usuario_nombre=actor.nombre,
            tipo='route',
            mensaje=(
                f'Guardó el borrador v{draft.numero_version} de la ruta '
                f'{name} con {len(parsed_steps)} procesos y {total:.2f}%.'
            ),
        ))
        db.session.flush()
        return route, draft, total

    @staticmethod
    def activate(order_id: int, actor):
        ManualOTRouteService._lock_order(order_id)
        route = ManualOTRouteService.owned_route(order_id)
        if route is None:
            raise ManualOTRouteError(
                'ROUTE_NOT_FOUND', 'Primero guarda una ruta en borrador.', 404
            )
        draft = (
            RutaVersion.query
            .filter_by(ruta_id=route.id, estado='BORRADOR')
            .order_by(RutaVersion.numero_version.desc())
            .first()
        )
        if draft is None:
            raise ManualOTRouteError(
                'ROUTE_DRAFT_NOT_FOUND', 'No hay un borrador pendiente de activar.', 409
            )

        try:
            version = ProductionRouteService.publish(draft.id, actor.id)
        except ValueError as exc:
            raise ManualOTRouteError(
                'ROUTE_NOT_ACTIVATABLE', str(exc), 409
            ) from exc

        steps = list(sorted(version.pasos, key=lambda step: step.orden))
        step_by_process = {step.proceso_id: step for step in steps}
        components = _fabrication_components(order_id)
        component_ids = [component.id for component in components]
        component_versions = {
            component.id: component
            for component in (
                ComponenteOTV5.query
                .filter(ComponenteOTV5.id.in_(component_ids))
                .all()
                if component_ids else []
            )
        }
        progress_rows = (
            AvanceElementoProcesoV5.query
            .filter(AvanceElementoProcesoV5.componente_id.in_(component_ids))
            .all()
            if component_ids else []
        )
        progress_by_key = {
            (row.componente_id, row.proceso_id): row for row in progress_rows
        }

        for component in components:
            component.ruta_id = route.id
            component_versions[component.id].ruta_version_id = version.id
            for process_id, step in step_by_process.items():
                progress = progress_by_key.get((component.id, process_id))
                if progress is None:
                    progress = AvanceElementoProcesoV5(
                        componente_id=component.id,
                        proceso_id=process_id,
                        cantidad_completada=None,
                    )
                    db.session.add(progress)
                progress.orden = step.orden
                progress.aplica = True
                progress.ruta_version_proceso_id = step.id
                progress.estado = 'PENDIENTE'
                progress.actualizado_por_id = actor.id

        configured_process_ids = set(step_by_process)
        for progress in progress_rows:
            if progress.proceso_id in configured_process_ids:
                continue
            progress.aplica = False
            progress.ruta_version_proceso_id = None
            progress.estado = 'OMITIDO'
            progress.actualizado_por_id = actor.id

        db.session.add(BitacoraOT(
            ot_id=order_id,
            usuario_id=actor.id,
            usuario_nombre=actor.nombre,
            tipo='route',
            mensaje=(
                f'Activó la ruta {route.nombre} v{version.numero_version} con '
                f'{len(steps)} procesos y peso físico exacto de 100.00%.'
            ),
        ))
        reset_v5_route_cache()
        db.session.flush()
        return route, version
