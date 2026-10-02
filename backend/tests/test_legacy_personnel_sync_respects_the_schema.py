"""La sincronización heredada de personal, contra el esquema real.

``_sync_personnel_assignments`` traduce el texto V1 de operarios —«sol: Juan,
Pedro | arm: Luis»— a la relación normalizada pieza/proceso/persona. Cuando el
proceso nombrado no tenía todavía su fila de avance, la creaba.

La creaba por la clase base, donde ``estado`` **ni siquiera está mapeada**: el
INSERT omitía la columna y la base aplicaba su ``server_default`` 'PENDIENTE'.
Si el proceso no formaba parte de la ruta de la pieza, ``aplica`` quedaba en
falso junto a 'PENDIENTE', y eso viola ``ck_avance_omitido_v5`` —«aplica OR
estado = 'OMITIDO'»—, que la base real impone desde la revisión 0024.

Es decir: asignar una persona a un proceso que la pieza no atraviesa fallaba
con IntegrityError contra PostgreSQL, y pasaba en las pruebas sólo porque
``create_all()`` no construía esa restricción. Los datos reales lo confirman
por el otro lado: las 849 filas no aplicables están todas en OMITIDO, así que
ninguna llegó nunca por este camino.

Estas pruebas declaran el CHECK sobre el esquema de pruebas, que es la única
forma de reproducirlo sin PostgreSQL.
"""

import pytest
from sqlalchemy import text

from db_config import db
from models.produccion import (
    AsignacionPersonalProcesoV5, AvanceElementoProcesoV5, ComponenteOT,
    ProcesoProduccion, RutaProceso, RutaProduccion,
)
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def con_la_restriccion_real(app, migrated_schema):
    """Añade a SQLite el CHECK que la base real tiene desde la 0024.

    ``create_all()`` no lo construye porque el modelo no lo declara —no puede,
    o se lo impondría también al camino V4 degradado, que deja ``estado`` en su
    valor por defecto a propósito—. Sin esto la prueba no ejerce nada.
    """
    with app.app_context():
        ensure_production_storage_schema()
        postgres = db.engine.dialect.name == 'postgresql'
        if postgres:
            # En PostgreSQL, la restricción tal cual la crea la 0024.
            db.session.execute(text(
                'ALTER TABLE avance_elemento_proceso ADD CONSTRAINT ck_avance_omitido_v5 '
                "CHECK (aplica OR estado = 'OMITIDO')"
            ))
        else:
            db.session.execute(text('DROP TABLE IF EXISTS _avance_guard'))
            # SQLite no admite añadir un CHECK a una tabla existente, así que se
            # usa un disparador con la misma regla.
            db.session.execute(text("""
                CREATE TRIGGER _avance_guard
                BEFORE INSERT ON avance_elemento_proceso
                FOR EACH ROW WHEN NOT NEW.aplica AND NEW.estado <> 'OMITIDO'
                BEGIN SELECT RAISE(ABORT, 'ck_avance_omitido_v5'); END
            """))
        db.session.commit()
    yield
    with app.app_context():
        db.session.rollback()
        if postgres:
            db.session.execute(text(
                'ALTER TABLE avance_elemento_proceso DROP CONSTRAINT IF EXISTS ck_avance_omitido_v5'
            ))
        else:
            db.session.execute(text('DROP TRIGGER IF EXISTS _avance_guard'))
        db.session.commit()


@pytest.fixture()
def pieza_con_ruta_corta(app, ids):
    """Una pieza cuya ruta es sólo habilitado: soldadura no le aplica."""
    with app.app_context():
        ruta = RutaProduccion(codigo='RT-CORTA', nombre='Sólo habilitado')
        db.session.add(ruta)
        db.session.flush()
        for code, name, orden in (('hab', 'Habilitado', 10), ('sol', 'Soldadura', 30)):
            proceso = ProcesoProduccion.query.filter_by(codigo=code).first()
            if proceso is None:
                proceso = ProcesoProduccion(codigo=code, nombre=name, orden=orden)
                db.session.add(proceso)
                db.session.flush()
            if code == 'hab':
                db.session.add(RutaProceso(
                    ruta_id=ruta.id, proceso_id=proceso.id, orden=orden,
                ))
        componente = db.session.get(ComponenteOT, ids['component'])
        componente.ruta_id = ruta.id
        db.session.commit()
        return componente.id


def _sync(app, component_id, texto, user_id):
    from controllers.produccion_controller import _sync_personnel_assignments

    with app.app_context():
        _sync_personnel_assignments(
            db.session.get(ComponenteOT, component_id), texto, user_id,
        )
        db.session.commit()


def test_assigning_someone_to_a_process_the_part_does_not_go_through(
    app, ids, pieza_con_ruta_corta, con_la_restriccion_real,
):
    """El caso que fallaba: soldadura no está en la ruta de la pieza."""
    _sync(app, pieza_con_ruta_corta, 'sol: Juan Pérez', ids['users']['admin'])

    with app.app_context():
        soldadura = ProcesoProduccion.query.filter_by(codigo='sol').one()
        avance = AvanceElementoProcesoV5.query.filter_by(
            componente_id=pieza_con_ruta_corta, proceso_id=soldadura.id,
        ).one()

    assert avance.aplica is False
    # Lo que la base real exige, y que antes no se escribía.
    assert avance.estado == 'OMITIDO'


def test_a_process_the_part_does_go_through_stays_pending(
    app, ids, pieza_con_ruta_corta, con_la_restriccion_real,
):
    """El arreglo no puede omitir lo que sí se va a fabricar."""
    _sync(app, pieza_con_ruta_corta, 'hab: Juan Pérez', ids['users']['admin'])

    with app.app_context():
        habilitado = ProcesoProduccion.query.filter_by(codigo='hab').one()
        avance = AvanceElementoProcesoV5.query.filter_by(
            componente_id=pieza_con_ruta_corta, proceso_id=habilitado.id,
        ).one()

    assert avance.aplica is True
    assert avance.estado == 'PENDIENTE'


def test_the_assignment_records_since_when_the_person_works_on_it(
    app, ids, pieza_con_ruta_corta, con_la_restriccion_real,
):
    """``vigente_desde`` quedaba en NULL: no constaba desde cuándo.

    No tiene ``server_default``, al contrario que ``rol_trabajo`` y ``estado``,
    así que era el único de los tres que se perdía de verdad.
    """
    _sync(app, pieza_con_ruta_corta, 'hab: Juan Pérez', ids['users']['admin'])

    with app.app_context():
        asignacion = AsignacionPersonalProcesoV5.query.one()

    assert asignacion.vigente_desde is not None
    assert asignacion.estado == 'ACTIVA'
    assert asignacion.rol_trabajo == 'RESPONSABLE'
