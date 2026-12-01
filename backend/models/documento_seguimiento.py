from datetime import datetime, timezone

from db_config import db


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class DocumentoSeguimiento(db.Model):
    __tablename__ = 'documentos_seguimiento'
    __table_args__ = (
        db.UniqueConstraint(
            'ot_id',
            'categoria',
            'drive_file_id',
            name='uq_documentos_seguimiento_ot_categoria_drive_file',
        ),
        db.CheckConstraint(
            # «origen»: el PDF que originó la OT (revisión 0045). No aparece
            # en las pestañas Reportes/Documentos, que filtran por su categoría.
            # «planos» pasó a Documentos en la revisión 20261201_0104.
            "categoria IN ('reportes', 'otros', 'origen')",
            name='ck_documentos_seguimiento_categoria',
        ),
        db.Index(
            'ix_documentos_seguimiento_ot_categoria',
            'ot_id',
            'categoria',
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    ot_id = db.Column(
        db.Integer,
        db.ForeignKey('catalogo_ot.item', ondelete='CASCADE'),
        nullable=False,
    )
    categoria = db.Column(db.String(20), nullable=False)
    drive_file_id = db.Column(db.String(150), nullable=False)
    drive_folder_id = db.Column(db.String(150), nullable=False)
    nombre = db.Column(db.String(255), nullable=False)
    mime_type = db.Column(db.String(150), nullable=False)
    tamano = db.Column(db.BigInteger, nullable=True)
    carpeta_nombre = db.Column(db.String(255), nullable=False)
    actualizado_por_id = db.Column(
        db.Integer,
        db.ForeignKey('usuarios.id', ondelete='SET NULL'),
        nullable=True,
    )
    fecha_actualizacion = db.Column(
        db.DateTime,
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    @property
    def es_previsualizable(self):
        return (
                self.mime_type == 'application/pdf'
                or self.mime_type in {
                    'application/vnd.google-apps.document',
                    'application/vnd.google-apps.spreadsheet',
                    'application/vnd.google-apps.presentation',
                    'application/vnd.google-apps.drawing',
                }
                or self.nombre.lower().endswith('.pdf')
                or self.mime_type in {
                    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
                }
                or self.nombre.lower().endswith(
                    ('.jpg', '.jpeg', '.png', '.webp', '.gif')
                )
        )
