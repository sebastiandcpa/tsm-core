"""Run the durable photo queue using the explicitly configured application DB.

python scripts/reconcile_photo_inbox.py --watch (or --once for one batch).
No schema changes are performed by this worker.
"""
import argparse
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app
from db_config import db
from models.photo_inbox import PhotoInbox
from services.photo_inbox import require_schema, reconcile_photo


def drain_batch(limit=30):
    require_schema()
    ids = [row.id for row in PhotoInbox.query.filter(
        PhotoInbox.almacenada.is_(True), PhotoInbox.revisar_pendiente.is_(True),
        PhotoInbox.estado != 'RETIRADA',
    ).order_by(PhotoInbox.fecha_actualizacion, PhotoInbox.id).limit(limit).all()]
    db.session.commit()
    for photo_id in ids:
        reconcile_photo(photo_id)
    return len(ids)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--watch', action='store_true')
    parser.add_argument('--once', action='store_true')
    options = parser.parse_args()
    while True:
        with app.app_context():
            count = drain_batch()
            print(f'Revisadas {count} fotografías.', flush=True)
        if not options.watch:
            break
        time.sleep(30)
