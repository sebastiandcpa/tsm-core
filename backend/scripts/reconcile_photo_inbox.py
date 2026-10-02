"""Consume the durable photo queue from a separate process.

python scripts/reconcile_photo_inbox.py --watch (or --once for one batch).

The web process already runs this consumer in a thread in production
(``gunicorn.conf.py`` → ``services.photo_queue.start_background_worker``).
This script is the same consumer for a one-off pass or an external process;
both can run at once, the PostgreSQL advisory lock keeps a single one active.
No schema changes are performed by this worker.
"""
import argparse
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app
from services.photo_queue import BATCH_SIZE, INTERVAL_SECONDS, drain


def drain_batch(limit=BATCH_SIZE):
    """Fotos revisadas en esta vuelta; 0 si otro consumidor está activo."""
    result = drain(limit)
    if not result or 'skipped' in result:
        return 0
    return result['revisadas'] + result['fallidas']


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--watch', action='store_true')
    parser.add_argument('--once', action='store_true')
    options = parser.parse_args()
    while True:
        with app.app_context():
            print(f'Revisadas {drain_batch()} fotografías.', flush=True)
        if not options.watch:
            break
        time.sleep(INTERVAL_SECONDS)
