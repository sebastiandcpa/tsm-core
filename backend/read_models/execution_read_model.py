"""Bounded execution history for one component/process (no aggregate writes)."""
from datetime import timezone
from db_config import db
from models.produccion import (
    AsignacionPersonalProcesoV5 as Assignment, AvanceElementoProcesoV5 as Progress,
    ComponenteOT, EventoProduccion, IncidenciaProduccion, PackingList,
    PersonalProduccion, ProcesoProduccionV5, SesionPersonalProceso,
)


def _timestamp(value):
    # SQLite drops timezone metadata; these execution timestamps are stored UTC.
    if value is None:
        return None
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


def execution_detail(progress_id, before_event_id=None):
    progress = db.session.get(Progress, progress_id)
    component = db.session.get(ComponenteOT, progress.componente_id)
    packing = db.session.get(PackingList, component.pl_id)
    process = db.session.get(ProcesoProduccionV5, progress.proceso_id)
    assignments = Assignment.query.filter_by(avance_id=progress_id).order_by(
        Assignment.estado.in_({'ACTIVA', 'PENDIENTE'}).desc(), Assignment.id.desc()
    ).limit(200).all()
    assignment_ids = [item.id for item in assignments]
    sessions = SesionPersonalProceso.query.filter(
        SesionPersonalProceso.asignacion_id.in_(assignment_ids)
    ).order_by(SesionPersonalProceso.estado.in_({'ABIERTA', 'PAUSADA'}).desc(),
               SesionPersonalProceso.id.desc()).limit(200).all()
    events_query = EventoProduccion.query.filter_by(avance_id=progress_id)
    if before_event_id:
        events_query = events_query.filter(EventoProduccion.id < before_event_id)
    events = events_query.order_by(EventoProduccion.id.desc()).limit(51).all()
    incidents = IncidenciaProduccion.query.filter_by(avance_id=progress_id).order_by(
        IncidenciaProduccion.estado.in_({'ABIERTA', 'EN_REVISION'}).desc(), IncidenciaProduccion.id.desc()
    ).limit(50).all()
    people = {item.id: item for item in PersonalProduccion.query.filter(
        PersonalProduccion.id.in_([a.personal_id for a in assignments])
    ).all()}
    return {
        'progress_id': progress.id, 'order_id': packing.ot_id,
        'component_id': component.id, 'component_code': component.marca,
        'process_name': process.nombre, 'state': progress.estado,
        'required_quantity': component.cantidad,
        'completed_quantity': progress.cantidad_completada,
        'packing_list_version': int(packing.version or 1),
        'real_start': progress.fecha_inicio.isoformat() if progress.fecha_inicio else None,
        'real_end': progress.fecha_fin.isoformat() if progress.fecha_fin else None,
        'assignments': [{
            'id': a.id, 'personnel_id': a.personal_id,
            'personnel_name': people[a.personal_id].nombre,
            'role': a.rol_trabajo, 'state': a.estado,
        } for a in assignments],
        'sessions': [{
            'id': s.id, 'assignment_id': s.asignacion_id, 'state': s.estado,
            'started_at': _timestamp(s.inicio), 'ended_at': _timestamp(s.fin),
            'observation': s.observacion,
        } for s in sessions],
        'events': [{
            'id': e.id, 'type': e.tipo_evento, 'actor': e.actor_nombre,
            'occurred_at': _timestamp(e.fecha_hora), 'reason': e.motivo,
            'quantity_delta': float(e.cantidad_delta) if e.cantidad_delta is not None else None,
            'session_id': e.sesion_id,
            'entry_mode': (e.payload_json or {}).get('entry_mode'),
            'dates': (e.payload_json or {}).get('after') if (e.payload_json or {}).get('entry_mode') == 'MANUFACTURING_DATES' else None,
        } for e in events[:50]],
        'next_event_cursor': events[49].id if len(events) > 50 else None,
        'incidents': [{
            'id': i.id, 'type': i.tipo, 'severity': i.severidad, 'state': i.estado,
            'description': i.descripcion, 'resolution': i.resolucion,
            'reporter': i.reportada_por_nombre,
        } for i in incidents],
        'limits': {'assignments': 200, 'sessions': 200, 'incidents': 50, 'events': 50},
    }


def order_incidents(order_id, limit=100):
    """Return one OT's incidents with their existing production context.

    The joins keep this read bounded to a single statement; nullable context is
    preserved because production also permits OT-level incidents.
    """
    rows = db.session.query(
        IncidenciaProduccion,
        PackingList.id.label('lot_id'),
        PackingList.nombre.label('lot_name'),
        ComponenteOT.marca.label('component_code'),
        ProcesoProduccionV5.nombre.label('process_name'),
    ).outerjoin(
        Progress, IncidenciaProduccion.avance_id == Progress.id,
    ).outerjoin(
        ComponenteOT,
        IncidenciaProduccion.componente_id == ComponenteOT.id,
    ).outerjoin(
        PackingList, ComponenteOT.pl_id == PackingList.id,
    ).outerjoin(
        ProcesoProduccionV5, Progress.proceso_id == ProcesoProduccionV5.id,
    ).filter(
        IncidenciaProduccion.ot_id == order_id,
    ).order_by(
        IncidenciaProduccion.fecha_reporte.desc(),
        IncidenciaProduccion.id.desc(),
    ).limit(limit).all()

    return [{
        'id': incident.id,
        'order_id': incident.ot_id,
        'lot_id': lot_id,
        'lot_name': lot_name,
        'component_id': incident.componente_id,
        'component_code': component_code,
        'process_name': process_name,
        'type': incident.tipo,
        'severity': incident.severidad,
        'state': incident.estado,
        'description': incident.descripcion,
        'reporter': incident.reportada_por_nombre,
        'reported_at': _timestamp(incident.fecha_reporte),
        'resolution': incident.resolucion,
    } for incident, lot_id, lot_name, component_code, process_name in rows]
