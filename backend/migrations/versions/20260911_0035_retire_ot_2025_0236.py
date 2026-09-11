"""Retirar del catálogo la OT 2025-0236.

Revision ID: 20260911_0035
Revises: 20260911_0034

Retiro puntual y auditable de UNA orden de trabajo. No es una limpieza masiva:
la revisión nombra la OT y sólo esa. Si en el momento de aplicarla la OT ya no
existe, no hace nada; si tiene historial operativo colgando, se detiene en vez
de arrastrarlo por cascada.

El retiro es un borrado real de la fila. La alternativa no destructiva es
marcar ``archivado = true``, que la saca del catálogo conservando el historial;
esta revisión existe porque lo pedido fue retirarla.

IMPORTANTE: la fila no se puede recuperar con ``downgrade``. Una OT es un
registro operativo, no un cambio de esquema: el ``downgrade`` deja constancia
de ello y no inventa datos.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260911_0035'
down_revision = '20260911_0034'
branch_labels = None
depends_on = None


OT_NUMERO = '2025-0236'

# Todo lo que apunta a ``catalogo_ot``. Si alguna de estas tablas tiene filas
# de esta OT, la revisión se detiene: borrarla significaría destruir historial
# de producción, almacén o auditoría por cascada, sin que nadie lo decidiera.
TABLAS_DEPENDIENTES = (
    'bitacora_ot',
    'bloqueos_ot',
    'documentos_seguimiento',
    'eventos_auditoria',
    'eventos_produccion',
    'fotos_seguimiento',
    'incidencias_produccion',
    'movimientos_almacen',
    'ot_ciclo_vida',
    'ot_produccion_meta',
    'packing_lists',
    'requerimientos',
    'rutas_produccion',
)


def dependencias(connection, item):
    """Filas hijas por tabla. Sólo se inspeccionan las tablas que existan."""
    inspector = sa.inspect(connection)
    existentes = set(inspector.get_table_names())
    encontradas = {}
    for tabla in TABLAS_DEPENDIENTES:
        if tabla not in existentes:
            continue
        total = connection.execute(
            sa.text('SELECT COUNT(*) FROM %s WHERE ot_id = :item' % tabla),
            {'item': item},
        ).scalar()
        if total:
            encontradas[tabla] = int(total)
    return encontradas


def retirar(connection):
    """El retiro en sí, separado de Alembic para poder probarlo."""
    item = connection.execute(
        sa.text('SELECT item FROM catalogo_ot WHERE ot = :ot'), {'ot': OT_NUMERO}
    ).scalar()
    if item is None:
        # Ya retirada, o base que nunca la tuvo: nada que hacer.
        return

    encontradas = dependencias(connection, item)
    if encontradas:
        raise RuntimeError(
            'La OT %s tiene historial operativo asociado (%s). No se retira '
            'automáticamente: borrarla destruiría esa información.'
            % (OT_NUMERO, ', '.join(
                '%s=%d' % par for par in sorted(encontradas.items())))
        )

    connection.execute(
        sa.text('DELETE FROM catalogo_ot WHERE item = :item'), {'item': item}
    )


def upgrade():
    retirar(op.get_bind())


def downgrade():
    # Una OT retirada no se puede reconstruir: no hay copia de sus datos en
    # ninguna parte del esquema. Restaurarla con valores inventados sería peor
    # que no restaurarla.
    raise RuntimeError(
        'El retiro de la OT %s no es reversible: repón la fila desde una '
        'copia de seguridad si hace falta.' % OT_NUMERO
    )
