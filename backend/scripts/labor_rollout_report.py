# -*- coding: utf-8 -*-
"""Informe de sólo lectura de lo que falta para poner el tareo diario en marcha.

Responde, contra la base que realmente sirve la aplicación, las preguntas que
hay que contestar antes de cargar personal o asignar permisos: en qué revisión
está el esquema, quién puede entrar al sistema, qué personal y qué puestos ya
existen, y si el tareo tiene filas.

No escribe nada. No migra, no siembra y nunca imprime una contraseña.

Uso (desde ``backend/``)::

    ../.venv/Scripts/python.exe scripts/labor_rollout_report.py
"""

from __future__ import annotations

import os
import pathlib
import sys

from sqlalchemy import create_engine, inspect, text

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from utils.database_settings import apply_ssl_defaults, sanitized_target  # noqa: E402

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]


def _load_env():
    env_file = REPO_ROOT / '.env'
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, _, value = line.partition('=')
        os.environ.setdefault(key.strip(), value.strip())


def _rows(connection, statement):
    return list(connection.execute(text(statement)))


def _section(title):
    print(f'\n--- {title} ---')


def main():
    _load_env()
    url = os.environ.get('DATABASE_URL')
    if not url:
        print('Falta DATABASE_URL.')
        return 1

    print('TSM Core — informe de puesta en marcha del tareo (sólo lectura)')
    print(f'  destino : {sanitized_target(url)}')

    engine = create_engine(apply_ssl_defaults(url))
    with engine.connect() as connection:
        tables = set(inspect(connection).get_table_names())

        revision = connection.execute(
            text('SELECT version_num FROM alembic_version')
        ).scalar()
        print(f'  revisión: {revision}')

        _section('Usuarios que pueden entrar')
        for row in _rows(
            connection,
            """SELECT u.id, u.username, u.nombre, u.activo, u.rol,
                      COALESCE(string_agg(r.clave, ', ' ORDER BY r.clave), '—')
               FROM usuarios u
               LEFT JOIN usuario_roles ur ON ur.usuario_id = u.id
               LEFT JOIN roles_sistema r ON r.id = ur.rol_id
               GROUP BY u.id ORDER BY u.id""",
        ):
            estado = 'activo' if row[3] else 'inactivo'
            print(f'  {row[0]:>3}  {row[1]:<22} {row[2] or "":<30} '
                  f'{estado:<9} rol={row[4]:<8} roles: {row[5]}')

        _section('Roles del sistema')
        for row in _rows(connection, 'SELECT clave, nombre FROM roles_sistema ORDER BY clave'):
            print(f'  {row[0]:<24} {row[1]}')

        # Quién ve las horas y quién ve lo que cuestan. Se lee de la base y no
        # del catálogo: el catálogo gobierna una base nueva, y en la que ya
        # existe un permiso concedido antes sigue ahí hasta que se retire.
        _section('Quién alcanza el tareo')
        granted = _rows(
            connection,
            """SELECT r.clave, string_agg(p.clave, ', ' ORDER BY p.clave)
               FROM roles_sistema r
               JOIN rol_permisos rp ON rp.rol_id = r.id
               JOIN permisos_sistema p ON p.id = rp.permiso_id
               WHERE p.clave LIKE 'production.labor%'
               GROUP BY r.clave ORDER BY r.clave""",
        )
        for row in granted:
            print(f'  {row[0]:<24} {row[1]}')
        if not granted:
            print('  nadie')

        _section('Personal de producción')
        total, activos = connection.execute(text(
            'SELECT count(*), count(*) FILTER (WHERE activo) FROM personal_produccion'
        )).one()
        print(f'  {total} fichas, {activos} activas')
        columns = {c['name'] for c in inspect(connection).get_columns('personal_produccion')}
        if 'codigo_trabajador' in columns:
            con_codigo = connection.execute(text(
                'SELECT count(*) FROM personal_produccion '
                'WHERE codigo_trabajador IS NOT NULL'
            )).scalar()
            print(f'  {con_codigo} ya tienen código de trabajador')
        else:
            print('  (la columna codigo_trabajador todavía no existe: falta migrar)')
        # Las referencias importan más que la ficha: una persona con
        # asignaciones no se puede reemplazar por otra fila, hay que adoptarla.
        for row in _rows(
            connection,
            """SELECT p.id, p.nombre, p.nombre_clave, p.activo,
                      (SELECT count(*) FROM asignaciones_personal_proceso a
                        WHERE a.personal_id = p.id)
               FROM personal_produccion p ORDER BY p.id""",
        ):
            print(f'  {row[0]:>4}  {row[1]:<40} clave="{row[2]}" '
                  f'{"activo" if row[3] else "inactivo":<9} '
                  f'asignaciones: {row[4]}')

        _section('Puestos')
        for row in _rows(
            connection, 'SELECT id, codigo, nombre FROM puestos_produccion ORDER BY id'
        ):
            print(f'  {row[0]:>3}  {row[1]:<18} {row[2]}')

        _section('Procesos')
        for row in _rows(
            connection,
            'SELECT codigo, nombre, orden, activo FROM procesos_produccion '
            'ORDER BY orden, nombre',
        ):
            print(f'  {row[0]:<6} {row[1]:<22} orden {row[2]} '
                  f'{"" if row[3] else "(inactivo)"}')

        _section('Tareo')
        if 'registros_tareo_produccion' in tables:
            print('  filas:', connection.execute(text(
                'SELECT count(*) FROM registros_tareo_produccion'
            )).scalar())
            # El dashboard lee la OT y el proceso de la propia fila y sólo cae
            # al camino por elemento cuando faltan. Si esas columnas no
            # existieran, el tablero respondería error a todo el mundo, así que
            # la consulta se ejerce aquí antes de que la abra alguien.
            try:
                connection.execute(text(
                    """SELECT coalesce(t.ot_id, pl.ot_id) AS ot_id,
                              t.centro_costo, t.tipo_hora, t.factor_recargo,
                              coalesce(t.proceso_id, a.proceso_id) AS proceso_id,
                              sum(t.horas_trabajadas) AS horas
                         FROM registros_tareo_produccion t
                         LEFT JOIN avance_elemento_proceso a ON a.id = t.avance_id
                         LEFT JOIN componentes_ot c ON c.id = a.componente_id
                         LEFT JOIN packing_lists pl ON pl.id = c.pl_id
                        GROUP BY 1, 2, 3, 4, 5"""
                )).all()
                print('  consulta del dashboard: correcta')
            except Exception as exc:  # pragma: no cover - diagnóstico
                print(f'  consulta del dashboard: FALLA -> {exc}')
        else:
            print('  la tabla todavía no existe')

    print('\nEste informe no cambió nada.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
