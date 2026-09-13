"""Documento de origen por PDF: lo que declara el papel, revisado antes de guardarse.

Revision ID: 20260913_0045
Revises: 20260913_0044

Qué existía hasta la 0044 y se reutiliza, sin duplicarlo:

* ``ot_origen`` (0039) ya guarda tipo, número, fecha de emisión, área
  responsable, lugar de entrega, el término original (``comp_termino_original``,
  que es el término del documento) y ``documento_id``.
* ``documentos_seguimiento`` (0007/0030) ya relaciona una OT con un archivo de
  Drive, con quién y cuándo lo actualizó.

Qué no existía y se agrega:

* **Columnas documentales en ``ot_origen``**: cliente documental, RUC,
  presupuesto, O/C, cantidad, suministro, inicio documental, los ocho
  indicadores de alcance (tres estados: NULL no es NO), los dos pesos (NULL no
  es cero) y quién cargó el documento y cuándo.
* **``ot_sub_ot``**: la tabla Sub-OT del documento, una fila por Sub-OT. No
  había ninguna tabla de Sub-OT.
* **``ot_documento_analisis``**: el PDF analizado mientras una persona revisa
  la propuesta. Caduca; al confirmar, el archivo pasa a Drive y la fila se borra.
* **Categoría ``origen``** en ``documentos_seguimiento``: el PDF de origen no es
  un plano ni un «otro documento», y las pestañas de seguimiento filtran por
  categoría, así que no aparece mezclado con ellos.

No hay relleno: ninguna OT existente tiene estos datos y no se inventan.
"""

from alembic import op
import re
import sqlalchemy as sa


revision = '20260913_0045'
down_revision = '20260913_0044'
branch_labels = None
depends_on = None


ALCANCE = (
    'tratamiento', 'accesorios', 'perneria', 'plantilla',
    'pintura', 'sistema', 'montaje', 'transporte',
)

DOCUMENTOS_SEGUIMIENTO = 'documentos_seguimiento'
CATEGORIA_CONSTRAINT = 'ck_documentos_seguimiento_categoria'
CATEGORIAS_ANTERIORES = frozenset(('planos', 'otros'))
CATEGORIAS_CON_ORIGEN = frozenset(('planos', 'otros', 'origen'))


def _categoria_check_values(constraint):
    """Return the allowed category values only for the category CHECK.

    PostgreSQL and SQLAlchemy render equivalent CHECK expressions differently
    (``IN`` versus ``ANY(ARRAY[...])``). The values and the referenced column
    are consequently a safer historical identity than the constraint name.
    A check with additional string literals is deliberately not matched: this
    migration must never remove an unrelated business rule.
    """
    expression = str(constraint.get('sqltext') or '')
    if not re.search(r'\bcategoria\b', expression, flags=re.IGNORECASE):
        return None
    if re.search(r'\b(?:and|or)\b', expression, flags=re.IGNORECASE):
        return None
    values = frozenset(
        value.replace("''", "'").lower()
        for value in re.findall(r"'((?:''|[^'])*)'", expression)
    )
    if values in (CATEGORIAS_ANTERIORES, CATEGORIAS_CON_ORIGEN):
        return values
    return None


def _replace_categoria_check(allowed_values, previous_values):
    """Converge the category constraint without relying on its old name."""
    bind = op.get_bind()
    all_checks = sa.inspect(bind).get_check_constraints(DOCUMENTOS_SEGUIMIENTO)
    category_checks = [
        constraint for constraint in all_checks
        if _categoria_check_values(constraint) is not None
    ]
    current = [
        constraint for constraint in category_checks
        if _categoria_check_values(constraint) == allowed_values
    ]
    previous = [
        constraint for constraint in category_checks
        if _categoria_check_values(constraint) == previous_values
    ]

    # An equivalent constraint may already exist after a previous attempted
    # upgrade. Keep it and only remove the now-redundant older restriction.
    if current:
        for constraint in previous:
            op.drop_constraint(
                constraint['name'], DOCUMENTOS_SEGUIMIENTO, type_='check',
            )
        return

    # Do not commandeer the stable name if it happens to identify a different
    # CHECK. That situation needs a human decision, not an unsafe drop.
    collision = next(
        (
            constraint for constraint in all_checks
            if constraint.get('name') == CATEGORIA_CONSTRAINT
            and constraint not in previous
        ),
        None,
    )
    if collision:
        raise RuntimeError(
            f'{CATEGORIA_CONSTRAINT} existe pero no es el CHECK de categoria esperado.'
        )

    for constraint in previous:
        op.drop_constraint(constraint['name'], DOCUMENTOS_SEGUIMIENTO, type_='check')
    values_sql = ', '.join(f"'{value}'" for value in sorted(allowed_values))
    op.create_check_constraint(
        CATEGORIA_CONSTRAINT,
        DOCUMENTOS_SEGUIMIENTO,
        f'categoria IN ({values_sql})',
    )


def upgrade():
    with op.batch_alter_table('ot_origen') as batch:
        batch.add_column(sa.Column('cliente_documental', sa.String(length=160), nullable=True))
        batch.add_column(sa.Column('ruc_cliente', sa.String(length=20), nullable=True))
        batch.add_column(sa.Column('doc_presupuesto', sa.String(length=60), nullable=True))
        batch.add_column(sa.Column('doc_orden_compra', sa.String(length=80), nullable=True))
        batch.add_column(sa.Column('cantidad', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('suministro', sa.String(length=1000), nullable=True))
        batch.add_column(sa.Column('doc_fecha_inicio', sa.Date(), nullable=True))
        for nombre in ALCANCE:
            batch.add_column(sa.Column(f'alcance_{nombre}', sa.Boolean(), nullable=True))
        batch.add_column(sa.Column('peso_acero_kg', sa.Numeric(12, 2), nullable=True))
        batch.add_column(sa.Column('peso_perneria_kg', sa.Numeric(12, 2), nullable=True))
        batch.add_column(sa.Column('documento_cargado_por_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('documento_cargado_por_nombre', sa.String(length=160), nullable=True))
        batch.add_column(sa.Column('documento_cargado_en', sa.DateTime(), nullable=True))
        batch.add_column(sa.Column('analizador_version', sa.String(length=10), nullable=True))
        batch.create_foreign_key(
            'fk_ot_origen_documento_cargado_por', 'usuarios',
            ['documento_cargado_por_id'], ['id'], ondelete='SET NULL',
        )

    op.create_table(
        'ot_sub_ot',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('orden', sa.Integer(), nullable=False),
        sa.Column('numero', sa.String(length=40), nullable=True),
        sa.Column('descripcion', sa.String(length=500), nullable=True),
        sa.Column('cantidad', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('ot_id', 'orden', name='uq_ot_sub_ot_orden'),
        sa.CheckConstraint('orden >= 1', name='ck_ot_sub_ot_orden'),
        sa.CheckConstraint('cantidad IS NULL OR cantidad >= 0', name='ck_ot_sub_ot_cantidad'),
    )

    op.create_table(
        'ot_documento_analisis',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('usuario_id', sa.Integer(), nullable=False),
        sa.Column('ot_id', sa.Integer(), nullable=True),
        sa.Column('nombre_archivo', sa.String(length=255), nullable=False),
        sa.Column('tamano', sa.Integer(), nullable=False),
        sa.Column('sha256', sa.String(length=64), nullable=False),
        sa.Column('contenido', sa.LargeBinary(), nullable=False),
        sa.Column('estado', sa.String(length=20), nullable=False),
        sa.Column('resultado', sa.JSON(), nullable=False),
        sa.Column('creado_en', sa.DateTime(), nullable=False),
        sa.Column('expira_en', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_ot_documento_analisis_expira_en', 'ot_documento_analisis', ['expira_en'],
    )

    _replace_categoria_check(CATEGORIAS_CON_ORIGEN, CATEGORIAS_ANTERIORES)


def downgrade():
    # Una fila «origen» impediría restaurar la restricción anterior. Bajar esta
    # revisión con documentos de origen confirmados exige decidir antes qué
    # hacer con ellos: se detiene en lugar de borrarlos.
    bind = op.get_bind()
    pendientes = bind.execute(sa.text(
        "SELECT count(*) FROM documentos_seguimiento WHERE categoria = 'origen'"
    )).scalar()
    if pendientes:
        raise RuntimeError(
            f'Hay {pendientes} documentos de origen confirmados; no se bajan '
            'automáticamente para no perder la relación con sus OT.'
        )
    _replace_categoria_check(CATEGORIAS_ANTERIORES, CATEGORIAS_CON_ORIGEN)
    op.drop_index('ix_ot_documento_analisis_expira_en', table_name='ot_documento_analisis')
    op.drop_table('ot_documento_analisis')
    op.drop_table('ot_sub_ot')
    with op.batch_alter_table('ot_origen') as batch:
        batch.drop_constraint('fk_ot_origen_documento_cargado_por', type_='foreignkey')
        for columna in (
            'analizador_version', 'documento_cargado_en', 'documento_cargado_por_nombre',
            'documento_cargado_por_id', 'peso_perneria_kg', 'peso_acero_kg',
            *(f'alcance_{nombre}' for nombre in reversed(ALCANCE)),
            'doc_fecha_inicio', 'suministro', 'cantidad', 'doc_orden_compra',
            'doc_presupuesto', 'ruc_cliente', 'cliente_documental',
        ):
            batch.drop_column(columna)
