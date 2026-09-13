"""Alinea con los modelos los índices que sólo divergían en el nombre.

Revision ID: 20260912_0043
Revises: 20260912_0042

``flask db check`` proponía crear índices que en realidad ya existen con otro
nombre, y borrar otros que el modelo nunca declaró. Ese ruido tiene un coste
concreto: un ``autogenerate`` futuro mezcla la propuesta real con la falsa, y
alguien acaba aplicando un borrado que no quería.

Qué hace
--------

* **Renombra** los dos índices de autenticación. La revisión 0031 los creó como
  ``ix_auth_*_username`` mientras el modelo los declara con ``index=True``
  sobre ``normalized_username``, que SQLAlchemy nombra
  ``ix_auth_*_normalized_username``. Es la misma columna y el mismo índice: un
  ``ALTER INDEX ... RENAME`` no reconstruye nada.
* **Crea** ``ix_bloqueos_ot_ot_fecha``, que el modelo declara desde antes de
  este trabajo y nunca existió. El índice que sí hay, ``ix_bloqueos_ot_activos``,
  es parcial —sólo las paradas sin resolver— y sirve a «¿esta OT está
  detenida?»; no sirve a «lista todas las paradas de esta OT por fecha», que es
  la otra consulta. Se conservan los dos.

* **Retira** ``ix_requerimientos_numero``, que duplicaba sin aportar nada al
  índice único ``uq_requerimientos_numero`` sobre la misma columna. Lo creó
  ``index=True`` junto a ``unique=True`` en el modelo, que pide dos cosas
  cuando la unicidad ya trae su índice. La garantía no cambia: la sigue dando
  ``uq_requerimientos_numero``, y toda consulta que usara el redundante pasa a
  usar el único sin cambio de plan. Se ahorra una escritura de índice por cada
  alta de requerimiento.

Qué NO hace, a propósito
------------------------

* ``rutas_produccion``: la unicidad de ``ot_id`` **ya está impuesta** por el
  índice único que creó la revisión 0028. La divergencia era sólo de forma
  —índice único en la base, restricción sin nombre en el modelo— y se corrige
  declarándolo en el modelo con su nombre real, sin DDL.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260912_0043'
down_revision = '20260912_0042'
branch_labels = None
depends_on = None


#: (tabla, nombre de la 0031, nombre que espera el modelo)
RENOMBRES = (
    (
        'auth_password_reset_requests',
        'ix_auth_password_reset_requests_username',
        'ix_auth_password_reset_requests_normalized_username',
    ),
    (
        'auth_security_events',
        'ix_auth_security_events_username',
        'ix_auth_security_events_normalized_username',
    ),
)


def _indexes(table):
    bind = op.get_bind()
    return {index['name'] for index in sa.inspect(bind).get_indexes(table)}


def _rename(table, current, target):
    """Renombra sólo si hace falta, para que la revisión sea reaplicable."""
    present = _indexes(table)
    if current in present and target not in present:
        op.execute(sa.text(f'ALTER INDEX "{current}" RENAME TO "{target}"'))


def upgrade():
    for table, current, target in RENOMBRES:
        _rename(table, current, target)

    if 'ix_bloqueos_ot_ot_fecha' not in _indexes('bloqueos_ot'):
        op.create_index(
            'ix_bloqueos_ot_ot_fecha', 'bloqueos_ot', ['ot_id', 'fecha_bloqueo'],
        )

    # Duplicado exacto de uq_requerimientos_numero sobre la misma columna.
    if 'ix_requerimientos_numero' in _indexes('requerimientos'):
        op.drop_index('ix_requerimientos_numero', table_name='requerimientos')


def downgrade():
    if 'ix_requerimientos_numero' not in _indexes('requerimientos'):
        op.create_index('ix_requerimientos_numero', 'requerimientos', ['numero'])

    if 'ix_bloqueos_ot_ot_fecha' in _indexes('bloqueos_ot'):
        op.drop_index('ix_bloqueos_ot_ot_fecha', table_name='bloqueos_ot')

    for table, current, target in RENOMBRES:
        _rename(table, target, current)
