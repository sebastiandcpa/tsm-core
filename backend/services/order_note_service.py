"""La nota operativa de una OT: el contexto que se lee desde el listado.

Qué es: una frase corta que dice qué está pasando con la OT ahora mismo
—«Esperando perfiles de 3", se continúa con soportes»— para no tener que entrar
al detalle a averiguarlo.

Qué no es:

* **No es un estado.** Guardarla no cambia el estado, la prioridad, las fechas
  ni el avance, y nada se infiere de lo que diga. Una OT puede seguir
  EN_PROCESO con una nota que dice que está detenida; el Stand By real es otra
  cosa y llegará en su propio lote.
* **No es la bitácora.** La bitácora es conversación que se acumula; la nota
  es un único valor vigente. Por eso vive en su propia tabla y no se escribe
  como mensaje.
* **No pierde lo anterior.** Cada cambio deja su evento en
  ``eventos_auditoria`` con el texto previo y el nuevo, quién y cuándo. La
  tabla guarda sólo el vigente; la historia está en la auditoría.

Nada hace commit: el llamador es dueño de la transacción.
"""

from db_config import db
from models.catalogo_ot import CatalogoOT, OTNotaOperativa, utc_now
from services import audit_trail
from utils.schema_capabilities import get_schema_capabilities

#: Una nota operativa es corta. Lo que no quepa aquí es un mensaje de bitácora.
MAX_NOTA = 500
MAX_NOMBRE = 160
ACCION = 'OT_NOTA_OPERATIVA_ACTUALIZADA'


class OrderNoteError(ValueError):
    """La nota no se puede guardar tal como se pidió."""


class OrderNoteSchemaError(OrderNoteError):
    """El esquema todavía no tiene dónde guardarla."""


def _limpiar(texto):
    if texto is None:
        return None
    if not isinstance(texto, str):
        raise OrderNoteError('La nota debe ser texto.')
    limpio = texto.strip()
    if len(limpio) > MAX_NOTA:
        raise OrderNoteError(f'La nota admite hasta {MAX_NOTA} caracteres.')
    return limpio or None


def update_note(order_id, texto, *, actor):
    """Guarda la nota vigente y registra el cambio. Devuelve la nota o ``None``.

    Un texto vacío la quita. Guardar el mismo texto no hace nada y no deja
    evento: un evento por cada «Guardar» sin cambios enterraría los reales.
    """
    if not get_schema_capabilities().supports_ot_nota_operativa:
        raise OrderNoteSchemaError(
            'La nota operativa requiere la revisión 20260913_0044 de la base de datos.'
        )
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        raise LookupError('La OT no está disponible.')

    nuevo = _limpiar(texto)
    vigente = db.session.get(OTNotaOperativa, order_id)
    anterior = vigente.texto if vigente is not None else None
    if nuevo == anterior:
        return vigente.to_dict() if vigente is not None else None

    if nuevo is None:
        db.session.delete(vigente)
    else:
        if vigente is None:
            vigente = OTNotaOperativa(ot_id=order_id)
            db.session.add(vigente)
        nombre = getattr(actor, 'nombre', None)
        vigente.texto = nuevo
        vigente.actualizado_por_id = getattr(actor, 'id', None)
        vigente.actualizado_por_nombre = str(nombre)[:MAX_NOMBRE] if nombre else None
        vigente.fecha_actualizacion = utc_now()

    audit_trail.record(
        ACCION,
        entidad_tipo='ot_nota_operativa',
        entidad_id=order_id,
        ot_id=order_id,
        antes={'texto': anterior},
        despues={'texto': nuevo},
        actor=actor,
    )
    db.session.flush()
    return vigente.to_dict() if nuevo is not None else None
