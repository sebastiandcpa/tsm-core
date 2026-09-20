"""Trazado y Reforzamiento en el catálogo de procesos.

Revision ID: 20260920_0051
Revises: 20260920_0050

La planta ya distingue ambos trabajos en el tareo de papel y el catálogo no
tenía dónde ponerlos, así que esas horas no tenían destino posible: el
coordinador habría tenido que imputarlas a un proceso que no es el suyo.

Entran con peso cero y fuera de toda ruta. Reciben horas, no avance ponderado,
de modo que los pesos de las rutas existentes siguen sumando cien y ningún
avance ya registrado cambia de significado.

El catálogo es dato de producción, no esquema, pero vive aquí porque Alembic es
la única autoridad sobre lo que hay en la base: la siembra de arranque está
apagada en producción, y un catálogo sembrado a mano no deja rastro de cuándo
ni por qué apareció.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260920_0051'
down_revision = '20260920_0050'
branch_labels = None
depends_on = None

PROCESSES = (
    ('tra', 'Trazado', 0),
    ('ref', 'Reforzamiento', 2),
)


def upgrade():
    connection = op.get_bind()
    for code, name, order in PROCESSES:
        connection.execute(
            sa.text(
                'INSERT INTO procesos_produccion '
                '(codigo, nombre, orden, peso_default, controla_cantidad, '
                ' activo, fecha_creacion, fecha_actualizacion) '
                'SELECT :codigo, :nombre, :orden, 0, true, true, '
                '       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP '
                'WHERE NOT EXISTS ('
                '  SELECT 1 FROM procesos_produccion WHERE codigo = :codigo)'
            ),
            {'codigo': code, 'nombre': name, 'orden': order},
        )


def downgrade():
    """Sólo se retira el proceso que nadie llegó a usar.

    Si ya hay avance o tareo apoyado en él, borrarlo destruiría trabajo real;
    en ese caso el proceso queda, que es la lectura honesta de la historia.
    """
    connection = op.get_bind()
    for code, _name, _order in PROCESSES:
        connection.execute(
            sa.text(
                'DELETE FROM procesos_produccion p WHERE p.codigo = :codigo '
                ' AND NOT EXISTS (SELECT 1 FROM avance_elemento_proceso a '
                '                  WHERE a.proceso_id = p.id) '
                ' AND NOT EXISTS (SELECT 1 FROM registros_tareo_produccion t '
                '                  WHERE t.proceso_id = p.id) '
                ' AND NOT EXISTS (SELECT 1 FROM ruta_procesos r '
                '                  WHERE r.proceso_id = p.id) '
                ' AND NOT EXISTS (SELECT 1 FROM ruta_version_procesos v '
                '                  WHERE v.proceso_id = p.id)'
            ),
            {'codigo': code},
        )
