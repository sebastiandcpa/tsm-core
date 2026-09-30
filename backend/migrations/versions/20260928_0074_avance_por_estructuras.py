"""Avance por estructuras: tipos, plantilla, cobertura y libro de lotes.

Revision ID: 20260928_0074
Revises: 20260928_0073

Permite registrar «Habilitado ×4» o «Armado ×2 (T01–T02)» en un solo paso sin
romper la regla de una fila de avance por componente y proceso.

Qué había y se reutiliza
------------------------

* ``avance_elemento_proceso`` sigue siendo el total único de cada componente y
  proceso; ``eventos_produccion`` sigue guardando un evento por fila tocada.
* ``ot_estructuras`` (0073) recibe el tipo; su texto ``tipo_diseno`` se
  conserva como descripción libre.

Qué agrega
----------

* ``ot_estructura_tipos``: estructuras iguales de una OT y su plantilla (un
  Packing List de la misma OT cuyas cantidades son el total de las
  estructuras que cubre).
* ``ot_estructuras.tipo_id``.
* ``pl_estructura_cobertura``: qué estructuras cubre un PL; su tamaño es el
  divisor de la cantidad por estructura.
* ``avance_lotes`` y ``avance_lote_lineas``: libro append-only del avance por
  estructura. Una línea dice qué parte de una fila de avance corresponde a
  una estructura; nunca crea una segunda fila.

Sin relleno: ningún avance existente se atribuye a estructuras ni se
reinterpreta. Las OT sin tipos siguen funcionando igual.

El ``downgrade`` se detiene si ya hay tipos, cobertura o lotes registrados.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260928_0074'
down_revision = '20260928_0073'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'ot_estructura_tipos',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('codigo', sa.String(length=20), nullable=False),
        sa.Column('nombre', sa.String(length=120), nullable=True),
        sa.Column('pl_id', sa.Integer(), nullable=True),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('creado_por_id', sa.Integer(), nullable=True),
        sa.Column('creado_por_nombre', sa.String(length=160), nullable=True),
        sa.Column('fecha_creacion', sa.DateTime(), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['pl_id'], ['packing_lists.id'], name='fk_ot_estructura_tipos_pl', ondelete='SET NULL',
        ),
        sa.ForeignKeyConstraint(['creado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.UniqueConstraint('ot_id', 'codigo', name='uq_ot_estructura_tipos_codigo'),
        sa.UniqueConstraint('id', 'ot_id', name='uq_ot_estructura_tipos_id_ot'),
        sa.CheckConstraint('length(trim(codigo)) > 0', name='ck_ot_estructura_tipos_codigo'),
        sa.CheckConstraint('version >= 1', name='ck_ot_estructura_tipos_version'),
    )
    op.create_index('ix_ot_estructura_tipos_pl', 'ot_estructura_tipos', ['pl_id'])

    with op.batch_alter_table('ot_estructuras') as batch:
        batch.add_column(sa.Column('tipo_id', sa.Integer(), nullable=True))
        batch.create_foreign_key(
            'fk_ot_estructuras_tipo', 'ot_estructura_tipos',
            ['tipo_id', 'ot_id'], ['id', 'ot_id'],
        )
    op.create_index('ix_ot_estructuras_tipo', 'ot_estructuras', ['tipo_id'])

    op.create_table(
        'pl_estructura_cobertura',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('pl_id', sa.Integer(), nullable=False),
        sa.Column('estructura_id', sa.Integer(), nullable=False),
        sa.Column('registrado_por_id', sa.Integer(), nullable=True),
        sa.Column('fecha', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['pl_id'], ['packing_lists.id'], name='fk_pl_estructura_cobertura_pl', ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['estructura_id', 'ot_id'], ['ot_estructuras.id', 'ot_estructuras.ot_id'],
            name='fk_pl_estructura_cobertura_estructura',
        ),
        sa.ForeignKeyConstraint(['registrado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.UniqueConstraint('pl_id', 'estructura_id', name='uq_pl_estructura_cobertura'),
    )
    op.create_index(
        'ix_pl_estructura_cobertura_estructura', 'pl_estructura_cobertura', ['estructura_id'],
    )

    op.create_table(
        'avance_lotes',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('proceso_id', sa.Integer(), nullable=False),
        sa.Column('alcance', sa.String(length=12), nullable=False),
        sa.Column('estructuras_json', sa.JSON(), nullable=False),
        sa.Column('componentes_json', sa.JSON(), nullable=True),
        sa.Column('resumen_json', sa.JSON(), nullable=False),
        sa.Column('anula_lote_id', sa.Integer(), nullable=True),
        sa.Column('motivo', sa.Text(), nullable=True),
        sa.Column('observacion', sa.Text(), nullable=True),
        sa.Column('idempotency_key', sa.String(length=160), nullable=False),
        sa.Column('registrado_por_id', sa.Integer(), nullable=True),
        sa.Column('registrado_por_nombre', sa.String(length=160), nullable=True),
        sa.Column('fecha', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['proceso_id'], ['procesos_produccion.id'], name='fk_avance_lotes_proceso',
        ),
        sa.ForeignKeyConstraint(
            ['anula_lote_id'], ['avance_lotes.id'], name='fk_avance_lotes_anula',
        ),
        sa.ForeignKeyConstraint(['registrado_por_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.UniqueConstraint('idempotency_key', name='uq_avance_lotes_idempotency'),
        sa.UniqueConstraint('anula_lote_id', name='uq_avance_lotes_anula'),
        sa.CheckConstraint(
            "alcance IN ('ESTRUCTURA','MARCAS','ANULACION')", name='ck_avance_lotes_alcance',
        ),
        sa.CheckConstraint(
            "(alcance = 'ANULACION') = (anula_lote_id IS NOT NULL)",
            name='ck_avance_lotes_anulacion',
        ),
        sa.CheckConstraint(
            "alcance <> 'ANULACION' OR length(trim(motivo)) > 0",
            name='ck_avance_lotes_motivo',
        ),
    )
    op.create_index('ix_avance_lotes_ot_fecha', 'avance_lotes', ['ot_id', 'fecha'])

    op.create_table(
        'avance_lote_lineas',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('lote_id', sa.Integer(), nullable=False),
        sa.Column('avance_id', sa.Integer(), nullable=False),
        sa.Column('estructura_id', sa.Integer(), nullable=False),
        sa.Column('tipo', sa.String(length=12), nullable=False),
        sa.Column('cantidad', sa.Numeric(14, 3), nullable=False),
        sa.Column('evento_id', sa.Integer(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['lote_id'], ['avance_lotes.id'], name='fk_avance_lote_lineas_lote'),
        sa.ForeignKeyConstraint(
            ['avance_id'], ['avance_elemento_proceso.id'], name='fk_avance_lote_lineas_avance',
        ),
        sa.ForeignKeyConstraint(
            ['estructura_id', 'ot_id'], ['ot_estructuras.id', 'ot_estructuras.ot_id'],
            name='fk_avance_lote_lineas_estructura',
        ),
        sa.ForeignKeyConstraint(
            ['evento_id'], ['eventos_produccion.id'], name='fk_avance_lote_lineas_evento',
        ),
        sa.CheckConstraint("tipo IN ('AVANCE','ATRIBUCION')", name='ck_avance_lote_lineas_tipo'),
        sa.CheckConstraint('cantidad <> 0', name='ck_avance_lote_lineas_cantidad'),
    )
    op.create_index(
        'ix_avance_lote_lineas_avance', 'avance_lote_lineas', ['avance_id', 'estructura_id'],
    )
    op.create_index('ix_avance_lote_lineas_lote', 'avance_lote_lineas', ['lote_id'])


def downgrade():
    registrado = op.get_bind().execute(sa.text(
        'SELECT (SELECT count(*) FROM avance_lotes) '
        '+ (SELECT count(*) FROM pl_estructura_cobertura) '
        '+ (SELECT count(*) FROM ot_estructura_tipos)'
    )).scalar()
    if registrado:
        raise RuntimeError(
            'Hay tipos, cobertura o avance por estructuras registrados; no se '
            'baja la revisión automáticamente para no perder esa historia.'
        )
    op.drop_index('ix_avance_lote_lineas_lote', table_name='avance_lote_lineas')
    op.drop_index('ix_avance_lote_lineas_avance', table_name='avance_lote_lineas')
    op.drop_table('avance_lote_lineas')
    op.drop_index('ix_avance_lotes_ot_fecha', table_name='avance_lotes')
    op.drop_table('avance_lotes')
    op.drop_index('ix_pl_estructura_cobertura_estructura', table_name='pl_estructura_cobertura')
    op.drop_table('pl_estructura_cobertura')
    op.drop_index('ix_ot_estructuras_tipo', table_name='ot_estructuras')
    with op.batch_alter_table('ot_estructuras') as batch:
        batch.drop_constraint('fk_ot_estructuras_tipo', type_='foreignkey')
        batch.drop_column('tipo_id')
    op.drop_index('ix_ot_estructura_tipos_pl', table_name='ot_estructura_tipos')
    op.drop_table('ot_estructura_tipos')
