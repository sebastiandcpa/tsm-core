"""Transactional rules for immutable production-route versions."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

from sqlalchemy import func

from db_config import db
from models.produccion import (
    ProcesoProduccionV5,
    RutaProduccion,
    RutaVersion,
    RutaVersionProceso,
)


class RouteVersionError(ValueError):
    """A route version violates the frozen V5 publication contract."""


def _utc_now():
    return datetime.now(timezone.utc)


def _decimal(value):
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise RouteVersionError('El peso debe ser numérico.') from exc


class ProductionRouteService:
    """Single application boundary for route drafting and publication."""

    @staticmethod
    def create_draft(route_id, notes=None):
        if db.session.get(RutaProduccion, route_id) is None:
            raise RouteVersionError('La ruta no existe.')
        last_number = (
            db.session.query(func.max(RutaVersion.numero_version))
            .filter(RutaVersion.ruta_id == route_id)
            .scalar()
            or 0
        )
        version = RutaVersion(
            ruta_id=route_id,
            numero_version=int(last_number) + 1,
            estado='BORRADOR',
            es_actual=False,
            notas=notes,
        )
        db.session.add(version)
        db.session.flush()
        return version

    @staticmethod
    def create_next_version(source_version_id, notes=None):
        source = db.session.get(RutaVersion, source_version_id)
        if source is None:
            raise RouteVersionError('La versión de origen no existe.')
        draft = ProductionRouteService.create_draft(source.ruta_id, notes)
        for step in sorted(source.pasos, key=lambda item: item.orden):
            db.session.add(RutaVersionProceso(
                ruta_version_id=draft.id,
                proceso_id=step.proceso_id,
                orden=step.orden,
                obligatorio=step.obligatorio,
                peso=step.peso,
            ))
        db.session.flush()
        return draft

    @staticmethod
    def _require_draft(version):
        if version is None:
            raise RouteVersionError('La versión no existe.')
        if version.estado != 'BORRADOR':
            raise RouteVersionError('Una versión publicada es inmutable.')

    @staticmethod
    def add_step(version_id, process_id, order, weight, required=True):
        version = db.session.get(RutaVersion, version_id)
        ProductionRouteService._require_draft(version)
        process = db.session.get(ProcesoProduccionV5, process_id)
        if process is None or not process.activo:
            raise RouteVersionError('El proceso no existe o está inactivo.')
        numeric_weight = None if weight is None else _decimal(weight)
        if numeric_weight is not None and not Decimal('0') <= numeric_weight <= Decimal('100'):
            raise RouteVersionError('El peso debe estar entre 0 y 100.')
        if int(order) < 0:
            raise RouteVersionError('El orden no puede ser negativo.')
        step = RutaVersionProceso(
            ruta_version_id=version.id,
            proceso_id=process.id,
            orden=int(order),
            obligatorio=bool(required),
            peso=numeric_weight,
        )
        db.session.add(step)
        db.session.flush()
        return step

    @staticmethod
    def update_step(step_id, **changes):
        step = db.session.get(RutaVersionProceso, step_id)
        if step is None:
            raise RouteVersionError('El paso no existe.')
        ProductionRouteService._require_draft(step.version)
        allowed = {'orden', 'obligatorio', 'peso'}
        unknown = set(changes) - allowed
        if unknown:
            raise RouteVersionError('Cambio de paso no permitido.')
        for field, value in changes.items():
            if field == 'orden' and int(value) < 0:
                raise RouteVersionError('El orden no puede ser negativo.')
            if field == 'peso' and value is not None:
                value = _decimal(value)
                if not Decimal('0') <= value <= Decimal('100'):
                    raise RouteVersionError('El peso debe estar entre 0 y 100.')
            setattr(step, field, value)
        db.session.flush()
        return step

    @staticmethod
    def publish(version_id, user_id=None):
        version = db.session.get(RutaVersion, version_id)
        ProductionRouteService._require_draft(version)
        steps = sorted(version.pasos, key=lambda item: item.orden)
        if not steps:
            raise RouteVersionError('La versión debe contener al menos un proceso.')

        process_ids = [step.proceso_id for step in steps]
        orders = [step.orden for step in steps]
        if len(set(process_ids)) != len(process_ids):
            raise RouteVersionError('La versión contiene procesos duplicados.')
        if len(set(orders)) != len(orders):
            raise RouteVersionError('La versión contiene órdenes duplicados.')
        if orders != list(range(len(orders))):
            raise RouteVersionError('El orden de procesos debe ser continuo desde cero.')

        physical_weight = Decimal('0')
        physical_steps = 0
        for step in steps:
            process = db.session.get(ProcesoProduccionV5, step.proceso_id)
            if process is None or not process.activo:
                raise RouteVersionError('La versión contiene un proceso inválido.')
            if step.peso is not None and not Decimal('0') <= step.peso <= Decimal('100'):
                raise RouteVersionError('La versión contiene un peso inválido.')
            if process.cuenta_avance_fisico:
                physical_steps += 1
                if step.peso is None:
                    raise RouteVersionError('Cada proceso físico debe tener peso.')
                physical_weight += step.peso
        if physical_steps == 0:
            raise RouteVersionError('La versión no contiene procesos físicos.')
        if physical_weight != Decimal('100'):
            raise RouteVersionError(
                'Los pesos de avance físico deben sumar exactamente 100%.'
            )

        (db.session.query(RutaVersion)
         .filter(
             RutaVersion.ruta_id == version.ruta_id,
             RutaVersion.es_actual.is_(True),
             RutaVersion.id != version.id,
         )
         .update({'es_actual': False}, synchronize_session='fetch'))
        version.estado = 'PUBLICADA'
        version.es_actual = True
        version.publicada_por_id = user_id
        version.fecha_publicacion = _utc_now()
        db.session.flush()
        return version
