"""El único reloj de la aplicación (TSM-DB-001).

Convención de fechas de TSM Core:

* La base guarda **instantes en UTC**.
* Las columnas ``db.DateTime()`` (sin zona, la mayoría por historia) reciben
  UTC **ingenuo**: :func:`utc_now_naive`.
* Las columnas ``db.DateTime(timezone=True)`` reciben UTC **con zona**:
  :func:`utc_now_aware`.
* La hora de planta (Lima, UTC−5) sólo se aplica al presentar o al decidir
  un día de trabajo (``utils.plant_time.plant_day``), nunca al guardar.

Antes había ocho copias de ``utc_now`` repartidas en modelos y servicios, con
y sin zona. Mezclarlas es lo que produce comparaciones ``naive`` contra
``aware`` que fallan sólo en PostgreSQL. ``tests/test_clock_convention.py``
impide que vuelvan a aparecer relojes propios.
"""

from datetime import datetime, timezone


def utc_now_aware():
    """Instante actual en UTC con zona, para columnas ``timezone=True``."""
    return datetime.now(timezone.utc)


def utc_now_naive():
    """Instante actual en UTC sin zona, para columnas ``DateTime()``."""
    return utc_now_aware().replace(tzinfo=None)
