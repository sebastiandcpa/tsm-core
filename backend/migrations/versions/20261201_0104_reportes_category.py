"""«Planos» pasa a ser «Reportes»; los planos publicados se mudan a Documentos.

Revision ID: 20261201_0104
Revises: 20261130_0103

- ``documentos_seguimiento.categoria`` admite ``reportes`` y deja de admitir
  ``planos``. Los documentos que estaban en ``planos`` pasan a ``otros``
  (Documentos). Si el mismo archivo de Drive ya estaba publicado en Documentos
  para esa OT, se conserva sólo el de Documentos (la restricción única no
  permite dos filas iguales).
- Los avisos ya emitidos de «Planos publicados» quedan como «Documentos
  publicados», que es donde están ahora esos archivos.
- Quien se había suscrito a «Planos publicados» queda suscrito a «Reportes
  publicados».
"""
from alembic import op

revision = '20261201_0104'
down_revision = '20261130_0103'
branch_labels = None
depends_on = None

CHECK = 'ck_documentos_seguimiento_categoria'


def upgrade():
    op.execute(
        """
        DELETE FROM documentos_seguimiento AS plano
        WHERE plano.categoria = 'planos'
          AND EXISTS (
            SELECT 1 FROM documentos_seguimiento AS otro
            WHERE otro.categoria = 'otros'
              AND otro.ot_id = plano.ot_id
              AND otro.drive_file_id = plano.drive_file_id
          )
        """
    )
    with op.batch_alter_table('documentos_seguimiento') as batch:
        batch.drop_constraint(CHECK, type_='check')
    op.execute("UPDATE documentos_seguimiento SET categoria = 'otros' WHERE categoria = 'planos'")
    with op.batch_alter_table('documentos_seguimiento') as batch:
        batch.create_check_constraint(CHECK, "categoria IN ('reportes', 'otros', 'origen')")

    op.execute(
        "UPDATE notificaciones SET categoria = 'order.documents.otros' "
        "WHERE categoria = 'order.documents.planos'"
    )
    op.execute(
        "UPDATE notificacion_suscripciones SET categoria = 'order.documents.reportes' "
        "WHERE categoria = 'order.documents.planos'"
    )


def downgrade():
    # Los planos ya están mezclados con Documentos: no se pueden separar de nuevo.
    # Los reportes vuelven a la categoría que ocupaba esa pestaña.
    op.execute(
        "UPDATE notificacion_suscripciones SET categoria = 'order.documents.planos' "
        "WHERE categoria = 'order.documents.reportes'"
    )
    op.execute(
        "UPDATE notificaciones SET categoria = 'order.documents.planos' "
        "WHERE categoria = 'order.documents.reportes'"
    )
    with op.batch_alter_table('documentos_seguimiento') as batch:
        batch.drop_constraint(CHECK, type_='check')
    op.execute("UPDATE documentos_seguimiento SET categoria = 'planos' WHERE categoria = 'reportes'")
    with op.batch_alter_table('documentos_seguimiento') as batch:
        batch.create_check_constraint(CHECK, "categoria IN ('planos', 'otros', 'origen')")
