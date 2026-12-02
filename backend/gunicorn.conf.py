"""Gunicorn hooks for the production container (see Dockerfile CMD).

Only process-level hooks live here; every tunable stays on the command line
so the existing environment variables keep working.
"""

from gunicorn.http import wsgi as _gunicorn_wsgi

# Gunicorn anuncia «Server: gunicorn» en cada respuesta. No es un secreto,
# pero no le sirve a nadie más que a quien busca versiones vulnerables
# (TSM-SEC-009). ``Response`` lee este nombre del módulo al crear cada
# respuesta, y este archivo se carga en el maestro antes de crear los workers.
_gunicorn_wsgi.SERVER = 'tsm-core'


def post_worker_init(worker):
    """Start the photo queue consumer inside each web worker.

    Nothing else consumes ``bandeja_fotografias`` in Docker or Azure, so a
    pending photo waited for the next person to open the gallery. With one
    worker this is one consumer; with more, the PostgreSQL advisory lock in
    ``services.photo_queue`` keeps a single one active. ``PHOTO_QUEUE_WORKER=off``
    disables it.
    """
    from app import app
    from services.photo_queue import start_background_worker, worker_enabled

    if worker_enabled():
        start_background_worker(app)


def worker_exit(server, worker):
    from services.photo_queue import stop_background_worker

    stop_background_worker()
