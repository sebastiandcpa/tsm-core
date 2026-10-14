"""Consumo de la cola duradera de fotografías.

La cola ya existe: ``bandeja_fotografias.revisar_pendiente``, escrita en la
misma transacción que el cambio de tareo que la origina. Este módulo decide
cómo se consume:

* **Quién.** Un único consumidor activo a la vez. En PostgreSQL lo garantiza
  un candado consultivo; un segundo proceso o réplica simplemente salta la
  vuelta. Corre dentro del proceso web (``start_background_worker``, lo
  arranca ``gunicorn.conf.py``) o como ``scripts/reconcile_photo_inbox.py``.
* **Reintentos.** Cada fallo espera el doble que el anterior —30 s, 1 min,
  2 min… hasta una hora— y tras ``MAX_ATTEMPTS`` la foto queda detenida: deja
  de consumir llamadas a Drive y su motivo lo dice. Vuelve a la cola cuando
  alguien la reenvía o cambia su tareo (``forget``).
* **Estado.** Cada vuelta deja su marca en ``consumidores_cola``;
  ``queue_status`` responde si hay consumidor, cuánto hay pendiente, desde
  cuándo, y qué fotos fallan.

Un reinicio no pierde nada: la intención vive en la base, no en memoria. Una
vuelta interrumpida a medias deshace su transacción y la foto sigue pendiente.
Sin la revisión 20261002_0084 el consumo sigue funcionando como antes, sin
espera creciente ni estado.
"""

from __future__ import annotations

import logging
import os
import socket
import threading
from datetime import timedelta

from sqlalchemy import func, or_, text

from db_config import db
from models.photo_inbox import PhotoInbox, PhotoQueueRetry, QueueConsumer
from models.produccion import utc_now
from utils.schema_capabilities import get_schema_capabilities

logger = logging.getLogger('app')

QUEUE_NAME = 'bandeja_fotografias'
BATCH_SIZE = 30
INTERVAL_SECONDS = 30
MAX_ATTEMPTS = 8
BASE_DELAY_SECONDS = 30
MAX_DELAY_SECONDS = 3600
#: Clave del candado consultivo de PostgreSQL para este consumidor.
ADVISORY_LOCK_KEY = 772_010_084


def _tracks_retries():
    return bool(get_schema_capabilities().supports_photo_queue)


def retry_delay(attempts):
    """Espera antes del intento siguiente al número ``attempts`` (1, 2, …)."""
    return timedelta(seconds=min(BASE_DELAY_SECONDS * 2 ** max(attempts - 1, 0), MAX_DELAY_SECONDS))


def record_failure(photo, error, *, now=None):
    """Anota un fallo de la foto, dentro de la transacción de quien llama.

    Devuelve ``True`` si con este fallo la foto agotó sus intentos y quedó
    detenida; en ese caso se retira de la cola y su motivo lo explica.
    """
    if not _tracks_retries():
        return False
    now = now or utc_now()
    retry = db.session.get(PhotoQueueRetry, photo.id, with_for_update=True)
    if retry is None:
        retry = PhotoQueueRetry(foto_id=photo.id, intentos=0)
        db.session.add(retry)
    retry.intentos = (retry.intentos or 0) + 1
    retry.ultimo_error = type(error).__name__[:120]
    retry.proximo_intento = now + retry_delay(retry.intentos)
    retry.fecha_actualizacion = now
    if retry.intentos >= MAX_ATTEMPTS:
        retry.detenida = True
        photo.revisar_pendiente = False
        photo.motivo = (
            f'No se pudo publicar tras {retry.intentos} intentos automáticos '
            f'(último error: {retry.ultimo_error}). Revisa la foto y vuelve a enviarla.'
        )
        logger.error('photo_queue_photo_parked id=%s attempts=%s error_type=%s',
                     photo.id, retry.intentos, retry.ultimo_error)
        return True
    return False


def forget(photo_ids):
    """La foto vuelve a la cola desde cero: alguien la reenvió o cambió su tareo."""
    if not _tracks_retries():
        return
    PhotoQueueRetry.query.filter(PhotoQueueRetry.foto_id.in_(photo_ids)).delete(synchronize_session=False)


def clear_after_success(photo_id):
    """Una revisión que terminó bien borra el contador de fallos."""
    if not _tracks_retries():
        return
    deleted = PhotoQueueRetry.query.filter_by(foto_id=photo_id).delete(synchronize_session=False)
    if deleted:
        db.session.commit()


def due_photo_ids(limit=BATCH_SIZE, *, now=None):
    query = db.session.query(PhotoInbox.id).filter(
        PhotoInbox.almacenada.is_(True),
        PhotoInbox.revisar_pendiente.is_(True),
        PhotoInbox.estado != 'RETIRADA',
    )
    if _tracks_retries():
        now = now or utc_now()
        query = query.outerjoin(PhotoQueueRetry, PhotoQueueRetry.foto_id == PhotoInbox.id).filter(or_(
            PhotoQueueRetry.foto_id.is_(None),
            (PhotoQueueRetry.detenida.is_(False)) & (PhotoQueueRetry.proximo_intento <= now),
        ))
    rows = query.order_by(PhotoInbox.fecha_actualizacion, PhotoInbox.id).limit(limit).all()
    return [row.id for row in rows]


class _SingleConsumer:
    """Candado consultivo en una conexión propia, fuera del pool de la sesión."""

    def __init__(self):
        self.connection = None

    def __enter__(self):
        if db.engine.dialect.name != 'postgresql':
            return True
        self.connection = db.engine.connect()
        # The coordination connection stays idle while other connections
        # reconcile photos/Drive. Keep its lock through a long batch without
        # weakening the idle timeout for business transactions in the pool.
        try:
            self.connection.execute(text('SET LOCAL idle_in_transaction_session_timeout = 0'))
            acquired = self.connection.execute(
                text('SELECT pg_try_advisory_lock(:key)'), {'key': ADVISORY_LOCK_KEY},
            ).scalar()
        except Exception:
            self.connection.close()
            self.connection = None
            raise
        if not acquired:
            self.connection.close()
            self.connection = None
        return bool(acquired)

    def __exit__(self, *_exc):
        if self.connection is not None:
            try:
                self.connection.execute(text('SELECT pg_advisory_unlock(:key)'), {'key': ADVISORY_LOCK_KEY})
            finally:
                self.connection.close()
        return False


def _heartbeat(processed, failed, error=None):
    if not _tracks_retries():
        return
    now = utc_now()
    consumer = db.session.get(QueueConsumer, QUEUE_NAME)
    if consumer is None:
        consumer = QueueConsumer(nombre=QUEUE_NAME)
        db.session.add(consumer)
    consumer.ultima_vuelta = now
    consumer.procesadas = processed
    consumer.errores = failed
    consumer.proceso = f'{socket.gethostname()}:{os.getpid()}'[:120]
    if error is None:
        consumer.ultima_vuelta_ok = now
        consumer.ultimo_error = None
    else:
        consumer.ultimo_error = error[:200]
    db.session.commit()


def drain(limit=BATCH_SIZE, *, now=None):
    """Una vuelta del consumidor. ``None`` si otro consumidor está activo."""
    from services.photo_inbox import available, reconcile_photo

    if not available():
        return {'skipped': 'schema'}
    with _SingleConsumer() as acquired:
        if not acquired:
            return None
        ids = due_photo_ids(limit, now=now)
        db.session.commit()
        processed = failed = 0
        for photo_id in ids:
            photo = reconcile_photo(photo_id)
            if photo is not None and photo.estado == 'REINTENTAR':
                failed += 1
            else:
                processed += 1
        _heartbeat(processed, failed)
        return {'revisadas': processed, 'fallidas': failed}


def queue_status(*, now=None):
    """Qué tan sana está la cola, para quien opera la planta."""
    from services.photo_inbox import available

    if not available():
        return {'disponible': False}
    now = now or utc_now()
    pending = PhotoInbox.query.filter(
        PhotoInbox.almacenada.is_(True), PhotoInbox.revisar_pendiente.is_(True),
        PhotoInbox.estado != 'RETIRADA',
    )
    oldest = pending.with_entities(func.min(PhotoInbox.fecha_actualizacion)).scalar()
    status = {
        'disponible': True,
        'pendientes': pending.count(),
        'pendiente_mas_antigua_segundos': int((now - oldest).total_seconds()) if oldest else 0,
        'consumidor': None,
        'reintentando': 0,
        'detenidas': [],
    }
    if not _tracks_retries():
        return status
    consumer = db.session.get(QueueConsumer, QUEUE_NAME)
    if consumer is not None:
        age = (now - consumer.ultima_vuelta).total_seconds()
        status['consumidor'] = {
            'activo': age <= INTERVAL_SECONDS * 3,
            'ultima_vuelta': consumer.ultima_vuelta.isoformat(),
            'ultima_vuelta_ok': consumer.ultima_vuelta_ok.isoformat() if consumer.ultima_vuelta_ok else None,
            'procesadas': consumer.procesadas,
            'errores': consumer.errores,
            'ultimo_error': consumer.ultimo_error,
            'proceso': consumer.proceso,
        }
    status['reintentando'] = PhotoQueueRetry.query.filter_by(detenida=False).count()
    status['detenidas'] = [
        {'foto_id': retry.foto_id, 'intentos': retry.intentos, 'ultimo_error': retry.ultimo_error,
         'desde': retry.fecha_actualizacion.isoformat()}
        for retry in PhotoQueueRetry.query.filter_by(detenida=True)
        .order_by(PhotoQueueRetry.fecha_actualizacion.desc()).limit(50)
    ]
    return status


# ---------------------------------------------------------------- en proceso

_worker_lock = threading.Lock()
_worker_thread = None
_stop = threading.Event()


def _run(app, interval):
    logger.info('photo_queue_worker_started interval=%s pid=%s', interval, os.getpid())
    while not _stop.wait(interval):
        with app.app_context():
            try:
                drain()
            except Exception as error:  # la vuelta siguiente lo reintenta
                db.session.rollback()
                logger.exception('photo_queue_pass_failed error_type=%s', type(error).__name__)
                try:
                    _heartbeat(0, 0, error=type(error).__name__)
                except Exception:
                    db.session.rollback()
            finally:
                db.session.remove()


def worker_enabled(environ=None):
    """``PHOTO_QUEUE_WORKER``: ``thread`` lo arranca, ``off`` lo apaga.

    Por omisión corre en producción —ningún otro proceso consume la cola en
    Docker ni en Azure— y no en desarrollo ni en pruebas.
    """
    environ = os.environ if environ is None else environ
    mode = (environ.get('PHOTO_QUEUE_WORKER') or '').strip().lower()
    if mode in ('off', 'false', '0', 'no'):
        return False
    if mode == 'thread':
        return True
    return (environ.get('APP_ENV') or '').strip().lower() == 'production'


def start_background_worker(app, *, interval=INTERVAL_SECONDS):
    """Arranca el consumidor en un hilo del proceso, una sola vez."""
    global _worker_thread
    with _worker_lock:
        if _worker_thread is not None and _worker_thread.is_alive():
            return _worker_thread
        _stop.clear()
        _worker_thread = threading.Thread(
            target=_run, args=(app, interval), name='photo-queue', daemon=True,
        )
        _worker_thread.start()
        return _worker_thread


def stop_background_worker(timeout=5):
    global _worker_thread
    _stop.set()
    thread = _worker_thread
    if thread is not None:
        thread.join(timeout)
    _worker_thread = None
