"""Notificaciones globales: eventos, destinatarios, suscripciones y lecturas.

Revision ID: 20260925_0070
Revises: 20260925_0069

Contrato: ``docs/NOTIFICATIONS_CONTRACT.md``.

Qué crea
--------

* ``notificaciones``: un hecho notificable (Fin doc. fijado o discrepante,
  mensaje importante, fotografías o documentos publicados, incidencia de
  producción), con su clave de deduplicación.
* ``notificacion_destinatarios``: quién lo recibió al emitirse y cuándo lo
  marcó como leído.
* ``notificacion_suscripciones``: overrides por usuario, categoría y OT.
* ``notificacion_alertas_vistas``: alertas vigentes que el usuario ya vio.
* ``mensajes_ot_importantes`` y ``mensajes_ot_lecturas``: satélites de
  ``bitacora_ot`` para destacar un mensaje y confirmar su lectura.
* ``ot_aviso_vencimiento``: anticipación del recordatorio de Fin doc. por OT.

Qué no hace
-----------

* No modifica ``bitacora_ot``, ``catalogo_ot`` ni la matriz de permisos.
* No hace relleno: ninguna notificación, destinatario ni lectura se inventa
  para hechos anteriores a esta revisión.

El ``downgrade`` elimina únicamente estas siete tablas.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260925_0070'
down_revision = '20260925_0069'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'notificaciones',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('tipo', sa.String(length=40), nullable=False),
        sa.Column('categoria', sa.String(length=40), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=True),
        sa.Column('entidad_tipo', sa.String(length=40), nullable=False),
        sa.Column('entidad_id', sa.String(length=80), nullable=True),
        sa.Column('clave_dedupe', sa.String(length=200), nullable=False),
        sa.Column('actor_id', sa.Integer(), nullable=True),
        sa.Column('actor_nombre', sa.String(length=160), nullable=True),
        sa.Column('datos', sa.JSON(), nullable=False),
        # Sin server_default: la aplicación escribe el instante UTC.
        sa.Column('creado_en', sa.DateTime(), nullable=False),
        sa.Column('retirado_en', sa.DateTime(), nullable=True),
        sa.Column('motivo_retiro', sa.String(length=200), nullable=True),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['actor_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.UniqueConstraint('clave_dedupe', name='uq_notificaciones_clave_dedupe'),
    )
    op.create_index('ix_notificaciones_ot', 'notificaciones', ['ot_id'])
    op.create_index(
        'ix_notificaciones_entidad', 'notificaciones', ['entidad_tipo', 'entidad_id'],
    )

    op.create_table(
        'notificacion_destinatarios',
        sa.Column('notificacion_id', sa.Integer(), nullable=False),
        sa.Column('usuario_id', sa.Integer(), nullable=False),
        sa.Column('leida_en', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(
            ['notificacion_id'], ['notificaciones.id'], ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('notificacion_id', 'usuario_id'),
    )
    op.create_index(
        'ix_notificacion_destinatarios_usuario',
        'notificacion_destinatarios', ['usuario_id', 'leida_en'],
    )

    op.create_table(
        'notificacion_suscripciones',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('usuario_id', sa.Integer(), nullable=False),
        sa.Column('categoria', sa.String(length=40), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=True),
        sa.Column('activa', sa.Boolean(), nullable=False),
        sa.Column('actualizado_en', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
    )
    # Un NULL no choca con otro NULL en un índice único: el override global y
    # los por OT necesitan cada uno su índice parcial.
    op.create_index(
        'uq_notificacion_suscripciones_ot', 'notificacion_suscripciones',
        ['usuario_id', 'categoria', 'ot_id'], unique=True,
        postgresql_where=sa.text('ot_id IS NOT NULL'),
        sqlite_where=sa.text('ot_id IS NOT NULL'),
    )
    op.create_index(
        'uq_notificacion_suscripciones_global', 'notificacion_suscripciones',
        ['usuario_id', 'categoria'], unique=True,
        postgresql_where=sa.text('ot_id IS NULL'),
        sqlite_where=sa.text('ot_id IS NULL'),
    )

    op.create_table(
        'notificacion_alertas_vistas',
        sa.Column('usuario_id', sa.Integer(), nullable=False),
        sa.Column('alerta_clave', sa.String(length=120), nullable=False),
        sa.Column('huella', sa.String(length=64), nullable=False),
        sa.Column('visto_en', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('usuario_id', 'alerta_clave'),
    )

    op.create_table(
        'mensajes_ot_importantes',
        sa.Column('bitacora_id', sa.Integer(), nullable=False),
        sa.Column('etiqueta', sa.String(length=20), nullable=False),
        sa.Column('autor_id', sa.Integer(), nullable=True),
        sa.Column('clave_idempotencia', sa.String(length=80), nullable=True),
        sa.Column('marcado_en', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['bitacora_id'], ['bitacora_ot.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['autor_id'], ['usuarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('bitacora_id'),
        sa.CheckConstraint(
            "etiqueta IN ('FALTA_MATERIAL','CALIDAD','SEGURIDAD','GENERAL')",
            name='ck_mensajes_ot_importantes_etiqueta',
        ),
        sa.UniqueConstraint(
            'autor_id', 'clave_idempotencia',
            name='uq_mensajes_ot_importantes_idempotencia',
        ),
    )

    op.create_table(
        'mensajes_ot_lecturas',
        sa.Column('bitacora_id', sa.Integer(), nullable=False),
        sa.Column('usuario_id', sa.Integer(), nullable=False),
        sa.Column('leido_en', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['bitacora_id'], ['bitacora_ot.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('bitacora_id', 'usuario_id'),
    )

    op.create_table(
        'ot_aviso_vencimiento',
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('activo', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('dias', sa.Integer(), nullable=True),
        sa.Column('actualizado_por_id', sa.Integer(), nullable=True),
        sa.Column('actualizado_por_nombre', sa.String(length=160), nullable=True),
        sa.Column('actualizado_en', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['actualizado_por_id'], ['usuarios.id'], ondelete='SET NULL',
        ),
        sa.PrimaryKeyConstraint('ot_id'),
        sa.CheckConstraint(
            'dias IS NULL OR (dias >= 0 AND dias <= 60)',
            name='ck_ot_aviso_vencimiento_dias',
        ),
    )


def downgrade():
    op.drop_table('ot_aviso_vencimiento')
    op.drop_table('mensajes_ot_lecturas')
    op.drop_table('mensajes_ot_importantes')
    op.drop_table('notificacion_alertas_vistas')
    op.drop_index(
        'uq_notificacion_suscripciones_global', table_name='notificacion_suscripciones',
    )
    op.drop_index(
        'uq_notificacion_suscripciones_ot', table_name='notificacion_suscripciones',
    )
    op.drop_table('notificacion_suscripciones')
    op.drop_index(
        'ix_notificacion_destinatarios_usuario', table_name='notificacion_destinatarios',
    )
    op.drop_table('notificacion_destinatarios')
    op.drop_index('ix_notificaciones_entidad', table_name='notificaciones')
    op.drop_index('ix_notificaciones_ot', table_name='notificaciones')
    op.drop_table('notificaciones')
