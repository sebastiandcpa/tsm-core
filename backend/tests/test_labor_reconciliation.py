"""Las diferencias del día son alertas, no correcciones automáticas."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AsignacionPersonalProceso, AvanceElementoProceso, PersonalProduccion,
    ProcesoProduccion, PuestoProduccion, SesionPersonalProceso,
)
from services.labor_reconciliation import daily_differences
from services.production_labor_service import ProductionLaborService

WORK_DATE = date(2026, 9, 21)
NOW = datetime(2026, 9, 21, 22, 0, tzinfo=timezone.utc)


def _setup(app, ids):
    with app.app_context():
        process = ProcesoProduccion(
            codigo='arm-rec', nombre='Armado', orden=10,
            peso_default=Decimal('0'), controla_cantidad=True,
        )
        position = PuestoProduccion(codigo='ARM-REC', nombre='Armador')
        db.session.add_all([process, position])
        db.session.flush()
        worker = PersonalProduccion(
            nombre='Jose Lamper', nombre_clave='jose lamper',
            codigo_trabajador='078', puesto_principal_id=position.id,
            jornal_actual=Decimal('80'), horas_base_jornal=Decimal('8'),
        )
        db.session.add(worker)
        progress = AvanceElementoProceso(
            componente_id=ids['component'], proceso_id=process.id, orden=0, aplica=True,
        )
        db.session.add(progress)
        db.session.flush()
        assignment = AsignacionPersonalProceso(
            avance_id=progress.id, personal_id=worker.id,
        )
        db.session.add(assignment)
        db.session.commit()
        return {
            'worker': worker.id, 'process': process.id,
            'progress': progress.id, 'assignment': assignment.id,
        }


def _session(context, *, started):
    return SesionPersonalProceso(
        asignacion_id=context['assignment'], estado='ABIERTA', inicio=started,
    )


def test_trabajo_registrado_sin_horas_aparece_como_alerta(app, ids):
    context = _setup(app, ids)
    with app.app_context():
        # Producción dice que trabajó ese día; el tareo no tiene sus horas.
        db.session.add(_session(context, started=datetime(2026, 9, 21, 12, 0, tzinfo=timezone.utc)))
        db.session.commit()

        differences = daily_differences(WORK_DATE, now=NOW)
        assert [row['nombre'] for row in differences['trabajo_sin_tareo']] == ['Jose Lamper']
        assert differences['total'] >= 1

        # Al registrar sus horas, la alerta desaparece sola.
        ProductionLaborService.register_day_hours({
            'personal_id': context['worker'], 'ot_id': ids['ot'],
            'proceso_id': context['process'], 'fecha_trabajo': WORK_DATE.isoformat(),
            'horas_trabajadas': '8',
        }, actor_id=ids['users']['editor'])
        db.session.commit()
        assert daily_differences(WORK_DATE, now=NOW)['trabajo_sin_tareo'] == []


def test_el_turno_de_la_tarde_cuenta_en_su_dia_de_planta(app, ids):
    context = _setup(app, ids)
    with app.app_context():
        # 21:00 de Lima del 21 son las 02:00 UTC del 22: sigue siendo el día 21
        # en la planta, y ahí es donde debe mirarse su tareo.
        db.session.add(_session(
            context, started=datetime(2026, 9, 22, 2, 0, tzinfo=timezone.utc),
        ))
        db.session.commit()

        del_21 = daily_differences(date(2026, 9, 21), now=datetime(2026, 9, 22, 3, 0, tzinfo=timezone.utc))
        del_22 = daily_differences(date(2026, 9, 22), now=datetime(2026, 9, 22, 3, 0, tzinfo=timezone.utc))
        assert [row['nombre'] for row in del_21['trabajo_sin_tareo']] == ['Jose Lamper']
        assert del_22['trabajo_sin_tareo'] == []


def test_horas_en_una_ot_sin_asignacion_se_señalan(app, ids):
    context = _setup(app, ids)
    with app.app_context():
        other = CatalogoOT(
            ot='2026-OTRA', cliente='CLIENTE', fecha_iniciado=date(2026, 9, 1),
            descripcion='OT sin asignación',
        )
        db.session.add(other)
        db.session.commit()
        ProductionLaborService.register_day_hours({
            'personal_id': context['worker'], 'ot_id': other.item,
            'proceso_id': context['process'], 'fecha_trabajo': WORK_DATE.isoformat(),
            'horas_trabajadas': '5',
        }, actor_id=ids['users']['editor'])
        db.session.commit()

        rows = daily_differences(WORK_DATE, now=NOW)['horas_sin_asignacion']
        assert [(row['ot'], row['horas']) for row in rows] == [('2026-OTRA', '5.000')]
        # La OT donde sí está asignado no genera alerta.
        assert all(row['ot'] != '2026-TEST' for row in rows)


def test_una_sesion_abierta_demasiado_tiempo_es_una_alerta(app, ids):
    context = _setup(app, ids)
    with app.app_context():
        db.session.add(_session(context, started=NOW - timedelta(hours=59)))
        db.session.commit()

        rows = daily_differences(WORK_DATE, now=NOW)['sesiones_abiertas']
        assert len(rows) == 1
        assert rows[0]['horas_abierta'] == 59.0
        assert 'no mide trabajo real' in rows[0]['motivo']


def test_el_coordinador_de_planta_no_ve_las_diferencias(app, client, ids, login):
    _setup(app, ids)
    with app.app_context():
        from models.usuario import RolSistema, Usuario
        from utils.production_schema import ensure_production_storage_schema
        ensure_production_storage_schema()
        role = RolSistema.query.filter_by(clave='produccion_planta').one()
        user = db.session.get(Usuario, ids['users']['editor'])
        user.roles = [role]
        db.session.commit()

    login('editor')
    # La planta sólo trabaja en Producción: ni el tareo ni sus diferencias.
    assert client.get('/api/v1/production/labor/roster').status_code == 403
    assert client.get(
        '/api/v1/production/labor/differences?fecha=2026-09-21'
    ).status_code == 403
