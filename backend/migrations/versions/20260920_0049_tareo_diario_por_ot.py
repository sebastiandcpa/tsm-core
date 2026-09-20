"""Tareo diario imputado a la OT, con identidad laboral del personal.

Revision ID: 20260920_0049
Revises: 20260918_0048

El tareo existente sólo admitía horas contra un avance concreto
(elemento + proceso). El registro real de planta identifica persona, OT,
proceso, fecha y horas: el elemento no siempre se conoce. Esta revisión abre
esa ruta sin perder la anterior y sin tocar ninguna fila existente.

- ``personal_produccion`` recibe la identidad laboral que el directorio no
  tenía —código de trabajador, documento y línea—, todas nulas: ninguna
  persona ya cargada cambia, y el código se completa después.
- ``registros_tareo_produccion`` admite imputar a la OT y al proceso con
  ``avance_id`` nulo; una restricción exige siempre uno de los dos caminos.
- Las fotos de costo pasan a ser nulas: una persona sin jornal cargado debe
  poder registrar sus horas —perderlas es peor que no valorizarlas— y el
  registro queda marcado como pendiente de valorizar.
- ``tipo_hora`` separa jornal de horas suplementarias, y ``factor_recargo``
  guarda el recargo aplicado (1.00 normal, 1.50 el domingo). El recargo sólo
  multiplica el costo: las horas trabajadas se conservan tal como ocurrieron.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260920_0049'
down_revision = '20260918_0048'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('personal_produccion') as batch:
        batch.add_column(sa.Column('codigo_trabajador', sa.String(length=20), nullable=True))
        batch.add_column(sa.Column('documento_identidad', sa.String(length=20), nullable=True))
        batch.add_column(sa.Column('linea', sa.String(length=30), nullable=True))
    op.create_index(
        'uq_personal_produccion_codigo',
        'personal_produccion',
        ['codigo_trabajador'],
        unique=True,
    )

    with op.batch_alter_table('registros_tareo_produccion') as batch:
        batch.alter_column('avance_id', existing_type=sa.Integer(), nullable=True)
        batch.alter_column('jornal_snapshot', existing_type=sa.Numeric(14, 2), nullable=True)
        batch.alter_column('horas_base_snapshot', existing_type=sa.Numeric(8, 3), nullable=True)
        batch.alter_column('costo_hora_snapshot', existing_type=sa.Numeric(14, 4), nullable=True)
        batch.alter_column(
            'costo_mano_obra_snapshot', existing_type=sa.Numeric(14, 2), nullable=True
        )
        batch.add_column(sa.Column('ot_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('proceso_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column(
            'tipo_hora', sa.String(length=12), nullable=False, server_default='JORNAL',
        ))
        batch.add_column(sa.Column(
            'factor_recargo', sa.Numeric(5, 2), nullable=False, server_default='1.00',
        ))
        batch.create_foreign_key(
            'fk_tareo_ot', 'catalogo_ot', ['ot_id'], ['item'], ondelete='RESTRICT',
        )
        batch.create_foreign_key(
            'fk_tareo_proceso', 'procesos_produccion', ['proceso_id'], ['id'],
            ondelete='RESTRICT',
        )
        batch.create_check_constraint(
            'ck_tareo_destino', 'avance_id IS NOT NULL OR ot_id IS NOT NULL',
        )
        batch.create_check_constraint(
            'ck_tareo_tipo_hora', "tipo_hora IN ('JORNAL','H.S.')",
        )
        batch.create_check_constraint(
            'ck_tareo_factor_positive', 'factor_recargo > 0',
        )
    op.create_index(
        'ix_tareo_ot_fecha', 'registros_tareo_produccion', ['ot_id', 'fecha_trabajo'],
    )

    # Las filas ya imputadas a un avance conservan su OT explícita, derivada de
    # su propio contexto productivo: no se inventa nada, se hace legible lo que
    # la cadena elemento → packing list → OT ya afirmaba.
    op.execute("""
        UPDATE registros_tareo_produccion AS tareo
           SET ot_id = packing.ot_id
          FROM avance_elemento_proceso AS avance
          JOIN componentes_ot AS componente ON componente.id = avance.componente_id
          JOIN packing_lists AS packing ON packing.id = componente.pl_id
         WHERE tareo.avance_id = avance.id
           AND tareo.ot_id IS NULL
    """)
    op.execute("""
        UPDATE registros_tareo_produccion AS tareo
           SET proceso_id = avance.proceso_id
          FROM avance_elemento_proceso AS avance
         WHERE tareo.avance_id = avance.id
           AND tareo.proceso_id IS NULL
    """)


def downgrade():
    op.drop_index('ix_tareo_ot_fecha', table_name='registros_tareo_produccion')
    with op.batch_alter_table('registros_tareo_produccion') as batch:
        batch.drop_constraint('ck_tareo_factor_positive', type_='check')
        batch.drop_constraint('ck_tareo_tipo_hora', type_='check')
        batch.drop_constraint('ck_tareo_destino', type_='check')
        batch.drop_constraint('fk_tareo_proceso', type_='foreignkey')
        batch.drop_constraint('fk_tareo_ot', type_='foreignkey')
        batch.drop_column('factor_recargo')
        batch.drop_column('tipo_hora')
        batch.drop_column('proceso_id')
        batch.drop_column('ot_id')
        # Volver atrás exige que toda fila tenga avance y costo: las que nacieron
        # por OT o sin valorizar no pertenecen al esquema anterior.
        batch.alter_column(
            'costo_mano_obra_snapshot', existing_type=sa.Numeric(14, 2), nullable=False
        )
        batch.alter_column('costo_hora_snapshot', existing_type=sa.Numeric(14, 4), nullable=False)
        batch.alter_column('horas_base_snapshot', existing_type=sa.Numeric(8, 3), nullable=False)
        batch.alter_column('jornal_snapshot', existing_type=sa.Numeric(14, 2), nullable=False)
        batch.alter_column('avance_id', existing_type=sa.Integer(), nullable=False)
    op.drop_index('uq_personal_produccion_codigo', table_name='personal_produccion')
    with op.batch_alter_table('personal_produccion') as batch:
        batch.drop_column('linea')
        batch.drop_column('documento_identidad')
        batch.drop_column('codigo_trabajador')
