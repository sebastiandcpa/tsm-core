"""Qué día de calendario es un instante, en la planta.

El servidor guarda instantes en UTC y los publica en UTC; la zona de
presentación la aplica el navegador (ver ``services/photo_dates``). Este módulo
resuelve un problema distinto: **una fecha de trabajo no es presentación, es un
hecho de negocio**. Si una soldadura terminó a las 20:00 hora de Lima del día
10, ocurrió el día 10 — y ``date.today()`` en un contenedor que corre en UTC
devuelve el 11. El turno tarde producía, sistemáticamente, fechas adelantadas
un día.

El desfase se configura y no se lee de ``system_installation.timezone_name``
por una razón concreta: ``zoneinfo`` necesita la base de datos IANA, que en
Windows sólo llega con el paquete ``tzdata``, ausente de ``requirements.txt``.
Para Perú la simplificación es exacta —no hay horario de verano y el país está
en UTC−5 desde 1994—, así que un desfase fijo no pierde nada. El día que exista
una instalación en una zona con cambio de hora, la salida correcta es añadir
``tzdata`` y resolver aquí el nombre de zona; el resto del código no se entera
porque sólo llama a :func:`plant_day`.
"""

import os
from datetime import timedelta, timezone
from utils.clock import utc_now_aware


def _configured_offset_hours():
    try:
        return float(os.environ.get('PLANT_UTC_OFFSET_HOURS', '-5'))
    except (TypeError, ValueError):
        return -5.0


#: Desfase de la planta respecto de UTC. Perú: −5, sin horario de verano.
PLANT_UTC_OFFSET = timedelta(hours=_configured_offset_hours())


def plant_day(instant=None):
    """Fecha de calendario en la planta para ``instant``.

    Acepta un ``datetime`` con zona o ingenuo —los ingenuos del sistema son
    UTC, como los deja ``utc_now``— y sin argumento devuelve el día de hoy en
    la planta.
    """
    moment = instant if instant is not None else utc_now_aware()
    if moment.tzinfo is not None:
        moment = moment.astimezone(timezone.utc).replace(tzinfo=None)
    return (moment + PLANT_UTC_OFFSET).date()
