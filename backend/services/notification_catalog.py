"""Catálogo de categorías de la campana: quién puede recibir qué.

Es la única definición de «qué permisos exige cada aviso». La emisión, las
lecturas, los contadores y las suscripciones la consultan; ningún controlador
decide por nombre de rol. Ver ``docs/NOTIFICATIONS_CONTRACT.md`` §1.

Tres preguntas por usuario y categoría:

* **elegible**: tiene todos los permisos exigidos. Sin eso no recibe nada y
  ninguna suscripción lo cambia.
* **obligatoria**: recibe siempre; no puede silenciarla.
* **activa por defecto**: la recibe salvo que la silencie. Si no, es opt-in.
"""

from dataclasses import dataclass


#: Marca «todos los elegibles» en ``mandatory_for``/``default_for``.
EVERYONE = '*'

KIND_EVENT = 'event'
KIND_ALERT = 'alert'
KIND_BOTH = 'event+alert'

SCOPE_ORDER = 'order'
SCOPE_GLOBAL = 'global'


@dataclass(frozen=True)
class Category:
    key: str
    label: str
    kind: str
    scope: str
    #: Permisos exigidos, todos. Se comprueban al emitir y en cada lectura.
    required: tuple
    #: Permiso que la vuelve obligatoria (``EVERYONE``: para todo elegible).
    mandatory_for: str | None = None
    #: Permiso que la activa por defecto (``EVERYONE``: para todo elegible).
    default_for: str | None = None

    def eligible(self, user):
        has_permission = getattr(user, 'has_permission', None)
        if not callable(has_permission):
            return False
        return all(has_permission(permission) for permission in self.required)

    def _holds(self, user, marker):
        if marker is None:
            return False
        if marker == EVERYONE:
            return True
        return bool(user.has_permission(marker))

    def mandatory(self, user):
        return self.eligible(user) and self._holds(user, self.mandatory_for)

    def default_enabled(self, user):
        return self.eligible(user) and (
            self._holds(user, self.mandatory_for)
            or self._holds(user, self.default_for)
        )


CATEGORIES = (
    Category(
        'order.fin_doc', 'Cambios de Fin doc.', KIND_EVENT, SCOPE_ORDER,
        ('ot.view',), mandatory_for=EVERYONE,
    ),
    Category(
        'order.due_reminder', 'Vencimiento de Fin doc.', KIND_ALERT, SCOPE_ORDER,
        ('ot.view',), default_for='ot.edit',
    ),
    Category(
        'order.important_message', 'Mensajes importantes de OT', KIND_EVENT,
        SCOPE_ORDER, ('ot.view', 'messages.view'), mandatory_for=EVERYONE,
    ),
    Category(
        'order.photos', 'Fotografías publicadas', KIND_EVENT, SCOPE_ORDER,
        ('ot.view', 'photos.view'),
    ),
    Category(
        'order.documents.reportes', 'Reportes publicados', KIND_EVENT, SCOPE_ORDER,
        ('ot.view', 'documents.view'),
    ),
    Category(
        'order.documents.otros', 'Documentos publicados', KIND_EVENT, SCOPE_ORDER,
        ('ot.view', 'documents.view'),
    ),
    # Quien revisa y resuelve incidencias es quien registra producción. Leer el
    # aviso no la resuelve: la alerta sigue hasta que alguien la cierra.
    Category(
        'production.incident', 'Incidencias de producción', KIND_BOTH, SCOPE_ORDER,
        ('ot.view', 'production.edit'), mandatory_for=EVERYONE,
    ),
    Category(
        'production.labor_difference', 'Diferencias producción–tareo', KIND_ALERT,
        SCOPE_GLOBAL, ('production.labor.audit',), default_for=EVERYONE,
    ),
    Category(
        'attendance.incident', 'Incidencias de asistencia pendientes', KIND_ALERT,
        SCOPE_GLOBAL, ('attendance.view',), default_for='attendance.justify',
    ),
    Category(
        'attendance.inactive_mark', 'Marcación durante baja', KIND_ALERT,
        SCOPE_GLOBAL, ('attendance.view',), mandatory_for='attendance.justify',
    ),
    # Aprobar el periodo es de quien justifica jornadas (administrador, RR. HH.).
    Category(
        'attendance.period_review', 'Periodos de tareo en revisión', KIND_ALERT,
        SCOPE_GLOBAL, ('attendance.justify',), mandatory_for=EVERYONE,
    ),
    # Los fallos técnicos del terminal son soporte, no personal.
    Category(
        'attendance.device', 'Fallos de terminal y sincronización', KIND_ALERT,
        SCOPE_GLOBAL, ('attendance.devices.manage',), mandatory_for=EVERYONE,
    ),
    # Buzón de soporte. Quien atiende recibe cada reporte nuevo; el autor, la
    # respuesta a lo suyo. La respuesta no exige permisos porque cualquier
    # sesión puede reportar: la emisión la dirige sólo al autor.
    Category(
        'support.report', 'Reportes de soporte nuevos', KIND_EVENT, SCOPE_GLOBAL,
        ('support.manage',), mandatory_for=EVERYONE,
    ),
    Category(
        'support.reply', 'Respuestas a tus reportes', KIND_EVENT, SCOPE_GLOBAL,
        (), mandatory_for=EVERYONE,
    ),
)

BY_KEY = {category.key: category for category in CATEGORIES}

#: Categoría de documentos de Seguimiento -> categoría de la campana.
DOCUMENT_CATEGORY_KEYS = {
    'reportes': 'order.documents.reportes',
    'otros': 'order.documents.otros',
}


def get(key):
    return BY_KEY.get(key)


def eligible_keys(user):
    """Las categorías que este usuario puede recibir con sus permisos de hoy."""
    return {category.key for category in CATEGORIES if category.eligible(user)}
