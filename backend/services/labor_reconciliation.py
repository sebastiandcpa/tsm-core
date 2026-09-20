"""Diferencias entre lo que producción registró y lo que el tareo declara.

Producción y tareo responden preguntas distintas —qué se fabricó y cuántas
horas se pagan— y por eso pueden no coincidir sin que ninguno esté mal. Este
módulo no las concilia: las enumera. Completar horas que nadie declaró sería
inventar el dato que justamente se quiere controlar.

Cada diferencia es una alerta: señala algo que mirar, nunca impide registrar
ni cerrar el día.
"""

from datetime import datetime, time, timedelta, timezone

from sqlalchemy import func, select

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AsignacionPersonalProceso, AvanceElementoProceso, ComponenteOT, PackingList,
    PersonalProduccion, RegistroTareoProduccion, SesionPersonalProceso,
)
from services.production_lifecycle import is_closed_state, lifecycle_state
from utils.plant_time import PLANT_UTC_OFFSET

#: Una sesión que lleva más de esto abierta ya no mide trabajo: mide que
#: alguien no la cerró. En la OT 2026-0126 había sesiones de 59 horas.
STALE_SESSION_HOURS = 12


def _aware_utc(value):
    """SQLite devuelve la marca sin zona; PostgreSQL la conserva."""
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=timezone.utc)


def _day_bounds(work_date):
    """La sesión cae dentro del día **de planta**, no del día UTC.

    El turno se queda hasta las 21:00 de Lima, que en UTC ya es el día
    siguiente: comparar la fecha UTC mandaba el trabajo de la tarde al día
    equivocado y lo hacía aparecer como jornada sin tareo.
    """
    start = datetime.combine(work_date, time.min, tzinfo=timezone.utc) - PLANT_UTC_OFFSET
    return (
        (SesionPersonalProceso.inicio >= start)
        & (SesionPersonalProceso.inicio < start + timedelta(days=1))
    )


def _tareo_people(work_date):
    return {
        row[0] for row in db.session.execute(
            select(RegistroTareoProduccion.personal_id).where(
                RegistroTareoProduccion.activo.is_(True),
                RegistroTareoProduccion.fecha_trabajo == work_date,
            ).distinct()
        )
    }


def _worked_without_tareo(work_date):
    """Gente con trabajo registrado en producción y sin horas en el tareo.

    Es el caso que más se repite: al coordinador se le pasó preguntarle. No se
    le atribuyen horas, porque cuántas fueron sólo lo sabe quien trabajó.
    """
    registered = _tareo_people(work_date)
    statement = (
        select(
            PersonalProduccion.id,
            PersonalProduccion.nombre,
            func.count(SesionPersonalProceso.id).label('sesiones'),
        )
        .select_from(SesionPersonalProceso)
        .join(
            AsignacionPersonalProceso,
            AsignacionPersonalProceso.id == SesionPersonalProceso.asignacion_id,
        )
        .join(
            PersonalProduccion,
            PersonalProduccion.id == AsignacionPersonalProceso.personal_id,
        )
        .where(_day_bounds(work_date))
        .group_by(PersonalProduccion.id, PersonalProduccion.nombre)
        .order_by(PersonalProduccion.nombre)
    )
    return [
        {
            'personal_id': row.id,
            'nombre': row.nombre,
            'sesiones': int(row.sesiones or 0),
            'motivo': 'Trabajó según producción y no tiene horas registradas.',
        }
        for row in db.session.execute(statement)
        if row.id not in registered
    ]


def _hours_without_assignment(work_date):
    """Horas imputadas a una OT donde la persona no está asignada.

    Casi siempre significa que falta la asignación, no que las horas estén
    mal: en planta se apoya en OT donde nadie registró a esa persona.
    """
    assigned = {
        (row.personal_id, row.ot_id)
        for row in db.session.execute(
            select(
                AsignacionPersonalProceso.personal_id.label('personal_id'),
                PackingList.ot_id.label('ot_id'),
            )
            .select_from(AsignacionPersonalProceso)
            .join(
                AvanceElementoProceso,
                AvanceElementoProceso.id == AsignacionPersonalProceso.avance_id,
            )
            .join(ComponenteOT, ComponenteOT.id == AvanceElementoProceso.componente_id)
            .join(PackingList, PackingList.id == ComponenteOT.pl_id)
            .distinct()
        )
    }
    statement = (
        select(
            RegistroTareoProduccion.personal_id,
            PersonalProduccion.nombre,
            RegistroTareoProduccion.ot_id,
            CatalogoOT.ot,
            func.sum(RegistroTareoProduccion.horas_trabajadas).label('horas'),
        )
        .select_from(RegistroTareoProduccion)
        .join(
            PersonalProduccion,
            PersonalProduccion.id == RegistroTareoProduccion.personal_id,
        )
        .join(CatalogoOT, CatalogoOT.item == RegistroTareoProduccion.ot_id)
        .where(
            RegistroTareoProduccion.activo.is_(True),
            RegistroTareoProduccion.fecha_trabajo == work_date,
            RegistroTareoProduccion.ot_id.isnot(None),
        )
        .group_by(
            RegistroTareoProduccion.personal_id, PersonalProduccion.nombre,
            RegistroTareoProduccion.ot_id, CatalogoOT.ot,
        )
        .order_by(PersonalProduccion.nombre)
    )
    return [
        {
            'personal_id': row.personal_id,
            'nombre': row.nombre,
            'ot_id': row.ot_id,
            'ot': row.ot,
            'horas': f'{row.horas:.3f}',
            'motivo': 'Tiene horas en esta OT sin estar asignado a ella.',
        }
        for row in db.session.execute(statement)
        if (row.personal_id, row.ot_id) not in assigned
    ]


def _stale_sessions(now):
    """Sesiones abiertas demasiado tiempo: nadie las cerró."""
    threshold = now - timedelta(hours=STALE_SESSION_HOURS)
    statement = (
        select(
            SesionPersonalProceso.id,
            SesionPersonalProceso.inicio,
            PersonalProduccion.nombre,
            CatalogoOT.ot,
        )
        .select_from(SesionPersonalProceso)
        .join(
            AsignacionPersonalProceso,
            AsignacionPersonalProceso.id == SesionPersonalProceso.asignacion_id,
        )
        .join(
            PersonalProduccion,
            PersonalProduccion.id == AsignacionPersonalProceso.personal_id,
        )
        .join(
            AvanceElementoProceso,
            AvanceElementoProceso.id == AsignacionPersonalProceso.avance_id,
        )
        .join(ComponenteOT, ComponenteOT.id == AvanceElementoProceso.componente_id)
        .join(PackingList, PackingList.id == ComponenteOT.pl_id)
        .join(CatalogoOT, CatalogoOT.item == PackingList.ot_id)
        .where(
            SesionPersonalProceso.estado == 'ABIERTA',
            SesionPersonalProceso.inicio < threshold,
        )
        .order_by(SesionPersonalProceso.inicio)
    )
    rows = []
    for row in db.session.execute(statement):
        started = _aware_utc(row.inicio)
        hours = (now - started).total_seconds() / 3600 if started else None
        rows.append({
            'sesion_id': row.id,
            'nombre': row.nombre,
            'ot': row.ot,
            'horas_abierta': round(hours, 1) if hours is not None else None,
            'motivo': 'Sesión abierta sin cerrar; no mide trabajo real.',
        })
    return rows


def _hours_on_closed_orders(work_date):
    """Horas del día sobre OT ya cerradas o archivadas."""
    statement = (
        select(
            RegistroTareoProduccion.ot_id,
            CatalogoOT.ot,
            CatalogoOT.archivado,
            func.sum(RegistroTareoProduccion.horas_trabajadas).label('horas'),
        )
        .select_from(RegistroTareoProduccion)
        .join(CatalogoOT, CatalogoOT.item == RegistroTareoProduccion.ot_id)
        .where(
            RegistroTareoProduccion.activo.is_(True),
            RegistroTareoProduccion.fecha_trabajo == work_date,
        )
        .group_by(RegistroTareoProduccion.ot_id, CatalogoOT.ot, CatalogoOT.archivado)
    )
    rows = []
    for row in db.session.execute(statement):
        closed = bool(row.archivado) or is_closed_state(lifecycle_state(row.ot_id))
        if not closed:
            continue
        rows.append({
            'ot_id': row.ot_id,
            'ot': row.ot,
            'horas': f'{row.horas:.3f}',
            'motivo': 'La OT está cerrada o archivada y recibió horas ese día.',
        })
    return rows


def daily_differences(work_date, *, now):
    """Las cuatro diferencias del día, cada una con su motivo en palabras."""
    sin_tareo = _worked_without_tareo(work_date)
    sin_asignacion = _hours_without_assignment(work_date)
    sesiones = _stale_sessions(now)
    ot_cerrada = _hours_on_closed_orders(work_date)
    return {
        'fecha': work_date.isoformat(),
        'trabajo_sin_tareo': sin_tareo,
        'horas_sin_asignacion': sin_asignacion,
        'sesiones_abiertas': sesiones,
        'horas_en_ot_cerrada': ot_cerrada,
        'total': len(sin_tareo) + len(sin_asignacion) + len(sesiones) + len(ot_cerrada),
    }
