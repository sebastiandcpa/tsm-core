"""Referential safety for the production personnel and position catalogs.

Deactivating and deleting are different operations with different guarantees,
and the difference is not cosmetic.  Production history - tareo, process
assignments and work sessions - is audit-relevant operational truth: once a
person or a position appears in it, the row that names them must keep
resolving.  So this module answers one question for the API: *is anything
still pointing at this record?*

When something is, a hard delete is refused and deactivation is offered
instead.  Deactivation keeps every historical reference intact and only stops
the record from receiving new work.  When nothing points at it - the case that
matters for a record created by mistake - the row may be removed permanently.

This is deliberately not HR or payroll deletion.  It removes a catalog entry
that was never used, and nothing else.
"""

from __future__ import annotations

from sqlalchemy import func, select

from db_config import db
from models.produccion import (
    AsignacionPersonalProceso,
    PersonalProduccion,
    PuestoProduccion,
    RegistroTareoProduccion,
    SesionPersonalProceso,
    personal_puestos_produccion,
)


class DirectoryError(ValueError):
    """A personnel/position catalog rule rejected the operation."""


class RecordNotFound(DirectoryError):
    pass


class RecordReferenced(DirectoryError):
    """Hard delete refused: operational history still points at the record.

    ``references`` carries the per-source counts so the API can explain
    exactly what is blocking the deletion instead of failing opaquely.
    """

    def __init__(self, message, references):
        super().__init__(message)
        self.references = references


def _count(statement) -> int:
    return int(db.session.scalar(statement) or 0)


def personnel_references(personnel_id: int) -> dict[str, int]:
    """Count the operational history that names one person.

    ``sesiones_personal_proceso`` is reached through the assignment because a
    work session belongs to an assignment, not directly to a person; a session
    without its assignment would be unreadable, so it counts as a reference.
    """
    assignments = select(func.count(AsignacionPersonalProceso.id)).where(
        AsignacionPersonalProceso.personal_id == personnel_id
    )
    sessions = (
        select(func.count(SesionPersonalProceso.id))
        .select_from(SesionPersonalProceso)
        .join(
            AsignacionPersonalProceso,
            SesionPersonalProceso.asignacion_id == AsignacionPersonalProceso.id,
        )
        .where(AsignacionPersonalProceso.personal_id == personnel_id)
    )
    tareo = select(func.count(RegistroTareoProduccion.id)).where(
        RegistroTareoProduccion.personal_id == personnel_id
    )
    from services.simple_production import available
    from models.simple_production import SimpleProduction
    simple = _count(select(func.count()).select_from(SimpleProduction).where(SimpleProduction.responsible_id == personnel_id)) if available() else 0
    return {
        **({'simple_orders': simple} if simple else {}),
        'assignments': _count(assignments),
        'work_sessions': _count(sessions),
        'tareo': _count(tareo),
    }


def position_references(position_id: int) -> dict[str, int]:
    """Count everything that still points at one position.

    A position held as principal or secondary by any person - active or
    inactive - is in use: clearing it silently would rewrite that person's
    configuration without anyone asking for it.
    """
    principal = select(func.count(PersonalProduccion.id)).where(
        PersonalProduccion.puesto_principal_id == position_id
    )
    secondary = select(func.count()).select_from(
        personal_puestos_produccion
    ).where(personal_puestos_produccion.c.puesto_id == position_id)
    tareo = select(func.count(RegistroTareoProduccion.id)).where(
        RegistroTareoProduccion.puesto_ejecutado_id == position_id
    )
    return {
        'principal_of': _count(principal),
        'secondary_of': _count(secondary),
        'tareo': _count(tareo),
    }


def _grouped(statement) -> dict[int, int]:
    return {key: int(count) for key, count in db.session.execute(statement).all()}


def personnel_reference_map() -> dict[int, dict[str, int]]:
    """Reference counts for every person, in three grouped queries.

    The personnel list needs to know which rows may be deleted.  Asking per
    person would reintroduce an N+1 on a screen that is meant to be cheap, so
    the counts are aggregated once and indexed by id.
    """
    assignments = _grouped(
        select(
            AsignacionPersonalProceso.personal_id,
            func.count(AsignacionPersonalProceso.id),
        ).group_by(AsignacionPersonalProceso.personal_id)
    )
    sessions = _grouped(
        select(
            AsignacionPersonalProceso.personal_id,
            func.count(SesionPersonalProceso.id),
        )
        .select_from(SesionPersonalProceso)
        .join(
            AsignacionPersonalProceso,
            SesionPersonalProceso.asignacion_id == AsignacionPersonalProceso.id,
        )
        .group_by(AsignacionPersonalProceso.personal_id)
    )
    tareo = _grouped(
        select(
            RegistroTareoProduccion.personal_id,
            func.count(RegistroTareoProduccion.id),
        ).group_by(RegistroTareoProduccion.personal_id)
    )
    from services.simple_production import available
    from models.simple_production import SimpleProduction
    simple = _grouped(select(SimpleProduction.responsible_id, func.count()).where(SimpleProduction.responsible_id.is_not(None)).group_by(SimpleProduction.responsible_id)) if available() else {}
    keys = set(assignments) | set(sessions) | set(tareo) | set(simple)
    return {
        key: {
            **({'simple_orders': simple[key]} if key in simple else {}),
            'assignments': assignments.get(key, 0),
            'work_sessions': sessions.get(key, 0),
            'tareo': tareo.get(key, 0),
        }
        for key in keys
    }


def position_reference_map() -> dict[int, dict[str, int]]:
    """Reference counts for every position, in three grouped queries."""
    principal = _grouped(
        select(
            PersonalProduccion.puesto_principal_id,
            func.count(PersonalProduccion.id),
        )
        .where(PersonalProduccion.puesto_principal_id.is_not(None))
        .group_by(PersonalProduccion.puesto_principal_id)
    )
    secondary = _grouped(
        select(
            personal_puestos_produccion.c.puesto_id,
            func.count(personal_puestos_produccion.c.personal_id),
        ).group_by(personal_puestos_produccion.c.puesto_id)
    )
    tareo = _grouped(
        select(
            RegistroTareoProduccion.puesto_ejecutado_id,
            func.count(RegistroTareoProduccion.id),
        )
        .where(RegistroTareoProduccion.puesto_ejecutado_id.is_not(None))
        .group_by(RegistroTareoProduccion.puesto_ejecutado_id)
    )
    keys = set(principal) | set(secondary) | set(tareo)
    return {
        key: {
            'principal_of': principal.get(key, 0),
            'secondary_of': secondary.get(key, 0),
            'tareo': tareo.get(key, 0),
        }
        for key in keys
    }


def has_references(references: dict[str, int]) -> bool:
    return any(count > 0 for count in references.values())


_PERSONNEL_LABELS = (
    ('simple_orders', 'OT con seguimiento simple'),
    ('tareo', 'registros de tareo'),
    ('assignments', 'asignaciones de proceso'),
    ('work_sessions', 'sesiones de trabajo'),
)

_POSITION_LABELS = (
    ('principal_of', 'personas con este puesto principal'),
    ('secondary_of', 'personas con este puesto secundario'),
    ('tareo', 'registros de tareo'),
)


def describe_references(references: dict[str, int], labels) -> str:
    return ', '.join(
        f'{references[key]} {label}'
        for key, label in labels
        if references.get(key)
    )


def delete_person(personnel_id: int) -> str:
    """Delete a person who was never used, or refuse and explain why.

    Returns the deleted person's name so the caller can write an accurate
    audit line.  The secondary-position rows are pure configuration
    (``ON DELETE CASCADE``) and are not history, so they never block.
    """
    person = db.session.get(PersonalProduccion, personnel_id)
    if person is None:
        raise RecordNotFound('El personal no existe.')

    references = personnel_references(personnel_id)
    if has_references(references):
        raise RecordReferenced(
            'Este personal tiene historial de producción registrado ('
            + describe_references(references, _PERSONNEL_LABELS)
            + '). No puede eliminarse; desactívalo para retirarlo de nuevas '
            'asignaciones conservando su historial.',
            references,
        )

    name = person.nombre
    db.session.execute(
        personal_puestos_produccion.delete().where(
            personal_puestos_produccion.c.personal_id == personnel_id
        )
    )
    db.session.delete(person)
    return name


def delete_position(position_id: int) -> str:
    """Delete a position nothing points at, or refuse and explain why."""
    position = db.session.get(PuestoProduccion, position_id)
    if position is None:
        raise RecordNotFound('El puesto no existe.')

    references = position_references(position_id)
    if has_references(references):
        raise RecordReferenced(
            'Este puesto está en uso ('
            + describe_references(references, _POSITION_LABELS)
            + '). No puede eliminarse; desactívalo para retirarlo del catálogo '
            'sin alterar las asignaciones existentes.',
            references,
        )

    name = position.nombre
    db.session.delete(position)
    return name
