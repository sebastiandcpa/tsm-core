"""Siembra datos representativos en una base desechable antes de migrarla.

La prueba de actualización reproduce el camino de una base real: se lleva una
base vacía a la revisión que tiene producción (``FROM_REVISION``), este comando
inserta una OT con su packing list, avance, tareo, auditoría, requerimiento y
usuario, se aplican las migraciones pendientes y
``verify_migrated_schema.py`` comprueba que todo sigue igual.

Son datos sintéticos marcados con ``UPGFIX``; no se parecen a una OT real ni
la sustituyen. Se insertan con SQL de la revisión de origen —no con los
modelos, que describen la cabeza— y sólo en PostgreSQL local con «test» en el
nombre de la base (``utils/disposable_database.py``).

Uso (desde backend/):

    UPGRADE_FIXTURE_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/tsm_upgrade_test \\
        python scripts/seed_upgrade_fixture.py

Exit codes: 0 sembrado, 1 revisión inesperada, 2 destino inseguro o ausente.
"""

from __future__ import annotations

import datetime
import os
import sys
from decimal import Decimal
from pathlib import Path

from sqlalchemy import create_engine, text

BACKEND = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND.parent
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from utils.disposable_database import (  # noqa: E402
    UnsafeTestDatabase, protected_urls, validate_test_database_url,
)

#: Revisión de la base de Azure según docs/DESPLIEGUE_MES_20260930.md. Cuando
#: producción avance, actualizar aquí y en el workflow de CI.
FROM_REVISION = '20260930_0078'
MARK = 'UPGFIX'

#: Lo que debe seguir leyéndose igual después de migrar: (tabla, columna clave,
#: valor clave, columnas esperadas). Las relaciones se comprueban aparte.
EXPECTED_ROWS = (
    ('usuarios', 'username', 'upgfix.planta', {
        'nombre': 'Persona de verificación UPGFIX', 'rol': 'viewer', 'activo': False,
    }),
    ('catalogo_ot', 'ot', 'UPGFIX-0001', {
        'cliente': 'Cliente sintético UPGFIX',
        'descripcion': 'OT sintética para probar la actualización del esquema',
        'estado': 'En Proceso',
        'fecha_iniciado': datetime.date(2026, 9, 1),
        'fecha_termino': datetime.date(2026, 10, 15),
        'archivado': False,
    }),
    ('packing_lists', 'nombre', 'UPGFIX PL', {'orden': 0, 'archivado': False}),
    ('componentes_ot', 'marca', 'UPGFIX-C1', {
        'cantidad': 4, 'tipo': 'fabricacion', 'estado_suministro': 'No requerido',
        'descripcion': 'Viga sintética UPGFIX', 'des_real': 0, 'alerta': False,
    }),
    ('personal_produccion', 'nombre_clave', 'upgfix persona', {
        'nombre': 'Persona sintética UPGFIX', 'activo': True,
    }),
    ('registros_tareo_produccion', 'nota', 'UPGFIX tareo', {
        'fecha_trabajo': datetime.date(2026, 9, 3),
        'horas_trabajadas': Decimal('8.00'),
        'activo': True,
    }),
    ('eventos_auditoria', 'accion', 'UPGFIX_SEED', {
        'entidad_tipo': 'catalogo_ot', 'motivo': 'Siembra para la prueba de actualización',
    }),
    ('requerimientos', 'numero', 'UPGFIX-REQ-1', {
        'tipo': 'COMPRA', 'fecha': datetime.date(2026, 9, 4),
    }),
    ('requerimiento_detalle', 'nombre', 'UPGFIX plancha', {'estatus': 'PENDIENTE'}),
)

#: Cada relación debe devolver exactamente una fila tras la migración.
RELATIONSHIP_CHECKS = (
    ('packing list → OT', """
        SELECT 1 FROM packing_lists pl JOIN catalogo_ot ot ON ot.item = pl.ot_id
        WHERE pl.nombre = 'UPGFIX PL' AND ot.ot = 'UPGFIX-0001'"""),
    ('componente → packing list', """
        SELECT 1 FROM componentes_ot c JOIN packing_lists pl ON pl.id = c.pl_id
        WHERE c.marca = 'UPGFIX-C1' AND pl.nombre = 'UPGFIX PL'"""),
    ('avance → componente y proceso', """
        SELECT 1 FROM avance_elemento_proceso a
        JOIN componentes_ot c ON c.id = a.componente_id
        JOIN procesos_produccion p ON p.id = a.proceso_id
        WHERE c.marca = 'UPGFIX-C1' AND p.codigo = 'sol' AND a.cantidad_completada = 2
          AND a.aplica AND a.estado = 'EN_EJECUCION'"""),
    ('tareo → persona, OT y proceso', """
        SELECT 1 FROM registros_tareo_produccion t
        JOIN personal_produccion pe ON pe.id = t.personal_id
        JOIN catalogo_ot ot ON ot.item = t.ot_id
        JOIN procesos_produccion p ON p.id = t.proceso_id
        WHERE t.nota = 'UPGFIX tareo' AND pe.nombre_clave = 'upgfix persona'
          AND ot.ot = 'UPGFIX-0001' AND p.codigo = 'sol'"""),
    ('auditoría → OT', """
        SELECT 1 FROM eventos_auditoria e JOIN catalogo_ot ot ON ot.item = e.ot_id
        WHERE e.accion = 'UPGFIX_SEED' AND ot.ot = 'UPGFIX-0001'
          AND e.despues_json ->> 'estado' = 'En Proceso'"""),
    ('detalle → requerimiento', """
        SELECT 1 FROM requerimiento_detalle d JOIN requerimientos r ON r.id = d.requerimiento_id
        WHERE d.nombre = 'UPGFIX plancha' AND r.numero = 'UPGFIX-REQ-1'"""),
)


def target_url(variable='UPGRADE_FIXTURE_DATABASE_URL'):
    raw = os.environ.get(variable, '').strip()
    if not raw:
        raise UnsafeTestDatabase(f'Falta {variable}.')
    url = validate_test_database_url(
        raw, protected=protected_urls({}, (REPO_ROOT / '.env', REPO_ROOT / '.env.local')),
    )
    if not url.startswith('postgresql'):
        raise UnsafeTestDatabase('La prueba de actualización necesita PostgreSQL.')
    return url


def _seed(connection):
    now = datetime.datetime(2026, 9, 2, 10, 0)
    user_id = connection.execute(text("""
        INSERT INTO usuarios (username, nombre, rol, activo, password_hash)
        VALUES ('upgfix.planta', 'Persona de verificación UPGFIX', 'viewer', false, '!sin-acceso')
        RETURNING id"""
    )).scalar_one()
    ot_id = connection.execute(text("""
        INSERT INTO catalogo_ot (ot, cliente, descripcion, estado, fecha_iniciado, fecha_termino)
        VALUES ('UPGFIX-0001', 'Cliente sintético UPGFIX',
                'OT sintética para probar la actualización del esquema', 'En Proceso',
                DATE '2026-09-01', DATE '2026-10-15')
        RETURNING item"""
    )).scalar_one()
    pl_id = connection.execute(text("""
        INSERT INTO packing_lists (ot_id, nombre, orden, fecha_creacion)
        VALUES (:ot, 'UPGFIX PL', 0, :now) RETURNING id"""
    ), {'ot': ot_id, 'now': now}).scalar_one()
    component_id = connection.execute(text("""
        INSERT INTO componentes_ot (pl_id, marca, cantidad, descripcion, tipo,
                                    estado_suministro, operario, des_real, alerta)
        VALUES (:pl, 'UPGFIX-C1', 4, 'Viga sintética UPGFIX', 'fabricacion',
                'No requerido', '', 0, false)
        RETURNING id"""
    ), {'pl': pl_id}).scalar_one()
    process_id = connection.execute(text(
        "SELECT id FROM procesos_produccion WHERE codigo = 'sol'"
    )).scalar_one()
    connection.execute(text("""
        INSERT INTO avance_elemento_proceso (componente_id, proceso_id, orden, aplica,
                                             estado, cantidad_completada)
        VALUES (:component, :process, 1, true, 'EN_EJECUCION', 2)"""
    ), {'component': component_id, 'process': process_id})
    person_id = connection.execute(text("""
        INSERT INTO personal_produccion (nombre, nombre_clave)
        VALUES ('Persona sintética UPGFIX', 'upgfix persona') RETURNING id"""
    )).scalar_one()
    position_id = connection.execute(text(
        'SELECT id FROM puestos_produccion ORDER BY id LIMIT 1'
    )).scalar()
    if position_id is None:
        position_id = connection.execute(text("""
            INSERT INTO puestos_produccion (codigo, nombre)
            VALUES ('UPGFIX', 'Puesto sintético UPGFIX') RETURNING id"""
        )).scalar_one()
    connection.execute(text("""
        INSERT INTO registros_tareo_produccion (personal_id, puesto_ejecutado_id, fecha_trabajo,
                                                horas_trabajadas, nota, ot_id, proceso_id, creado_por_id)
        VALUES (:person, :position, DATE '2026-09-03', 8.00, 'UPGFIX tareo', :ot, :process, :user)"""
    ), {'person': person_id, 'position': position_id, 'ot': ot_id,
        'process': process_id, 'user': user_id})
    connection.execute(text("""
        INSERT INTO eventos_auditoria (ot_id, usuario_id, accion, entidad_tipo, entidad_id,
                                       motivo, antes_json, despues_json)
        VALUES (:ot, :user, 'UPGFIX_SEED', 'catalogo_ot', CAST(:ot AS VARCHAR),
                'Siembra para la prueba de actualización',
                CAST('{"estado": "No Empezado"}' AS JSONB), CAST('{"estado": "En Proceso"}' AS JSONB))"""
    ), {'ot': ot_id, 'user': user_id})
    requirement_id = connection.execute(text("""
        INSERT INTO requerimientos (numero, fecha, tipo, ot_id, fecha_creacion, fecha_actualizacion)
        VALUES ('UPGFIX-REQ-1', DATE '2026-09-04', 'COMPRA', :ot, :now, :now) RETURNING id"""
    ), {'ot': ot_id, 'now': now}).scalar_one()
    connection.execute(text("""
        INSERT INTO requerimiento_detalle (requerimiento_id, nombre, estatus,
                                           fecha_creacion, fecha_actualizacion)
        VALUES (:requirement, 'UPGFIX plancha', 'PENDIENTE', :now, :now)"""
    ), {'requirement': requirement_id, 'now': now})


def check_fixture(connection):
    """Diferencias entre lo sembrado y lo que se lee ahora; vacío si coincide."""
    problems = []
    for table, key, value, expected in EXPECTED_ROWS:
        columns = ', '.join(expected)
        rows = connection.execute(
            text(f'SELECT {columns} FROM {table} WHERE {key} = :value'), {'value': value},
        ).mappings().all()
        if len(rows) != 1:
            problems.append(f'{table}: {len(rows)} filas con {key}={value!r}')
            continue
        for column, wanted in expected.items():
            if rows[0][column] != wanted:
                problems.append(f'{table}.{column}: {rows[0][column]!r} != {wanted!r}')
    for label, query in RELATIONSHIP_CHECKS:
        if len(connection.execute(text(query)).all()) != 1:
            problems.append(f'relación rota: {label}')
    return problems


def main():
    try:
        url = target_url()
    except UnsafeTestDatabase as exc:
        print(f'DESTINO_RECHAZADO: {exc}')
        return 2
    engine = create_engine(url)
    with engine.begin() as connection:
        revision = connection.execute(text('SELECT version_num FROM alembic_version')).scalar()
        if revision != FROM_REVISION:
            print(f'REVISION_INESPERADA: se esperaba {FROM_REVISION}, hay {revision}')
            return 1
        already = connection.execute(text(
            "SELECT count(*) FROM catalogo_ot WHERE ot LIKE 'UPGFIX-%'"
        )).scalar_one()
        if not already:
            _seed(connection)
        problems = check_fixture(connection)
    engine.dispose()
    if problems:
        print('SIEMBRA_INCONSISTENTE')
        for problem in problems:
            print(f'  - {problem}')
        return 1
    print(f'SIEMBRA_OK revision={FROM_REVISION} filas={len(EXPECTED_ROWS)} relaciones={len(RELATIONSHIP_CHECKS)}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
