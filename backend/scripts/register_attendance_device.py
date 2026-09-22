"""Da de alta un terminal de asistencia y emite su token de agente.

Hace lo mismo que ``POST /api/v1/attendance/devices``, pero sin sesión: sirve
para la puesta en marcha, cuando todavía no hay pantalla de administración y
pedir credenciales de usuario para una tarea de instalación sería peor.

El token se muestra **una sola vez**: la base guarda su hash. Si se pierde, se
reemite con ``--rotate``, lo que invalida el anterior.

Uso
---
    cd backend
    ..\\.venv\\Scripts\\python.exe scripts/register_attendance_device.py ^
        --name "Puerta principal" --ip 192.168.1.90

    ..\\.venv\\Scripts\\python.exe scripts/register_attendance_device.py --list
    ..\\.venv\\Scripts\\python.exe scripts/register_attendance_device.py --rotate 1

Escribe en la base a la que apunte ``DATABASE_URL``. Antes de tocar nada
imprime el destino y pide confirmación, porque dar de alta un terminal en la
base equivocada se descubre tarde y mal.
"""

import argparse
import sys
from pathlib import Path
from urllib.parse import urlsplit

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app import app  # noqa: E402
from db_config import db  # noqa: E402
from models.asistencia import AttendanceDevice  # noqa: E402
from services.attendance_service import issue_ingest_token  # noqa: E402


def use_utf8_console():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):  # pragma: no cover
            pass


def show(device):
    print(f'  id {device.id}  {device.name}  [{device.model}]')
    print(f'     ubicacion : {device.location or "—"}')
    print(f'     ip        : {device.ip_address or "—"}')
    print(f'     emparejado: {"si" if device.ingest_token_hash else "NO"}')
    print(f'     ultimo contacto: {device.last_seen_at or "nunca"}')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--name', help='nombre del terminal')
    parser.add_argument('--model', default='DS-K1T342')
    parser.add_argument('--location', default='')
    parser.add_argument('--ip', help='IP del equipo en la red de planta')
    parser.add_argument('--serial', help='numero de serie')
    parser.add_argument('--list', action='store_true', help='listar terminales')
    parser.add_argument('--rotate', type=int, metavar='ID',
                        help='reemitir el token de un terminal')
    parser.add_argument('--yes', action='store_true',
                        help='no pedir confirmacion del destino')
    args = parser.parse_args(argv)
    use_utf8_console()

    with app.app_context():
        target = urlsplit(str(db.engine.url))
        print(f'Base de datos: {target.hostname or "(local)"}{target.path}')

        if args.list:
            devices = AttendanceDevice.query.order_by(AttendanceDevice.id).all()
            if not devices:
                print('No hay terminales dados de alta.')
            for device in devices:
                show(device)
            return 0

        if args.rotate:
            device = db.session.get(AttendanceDevice, args.rotate)
            if device is None:
                raise SystemExit(f'No existe el terminal {args.rotate}.')
            if not args.yes:
                print(f'Se reemitira el token de «{device.name}». El anterior '
                      f'dejara de servir.')
                if input('Escribe SI para continuar: ').strip().upper() != 'SI':
                    raise SystemExit('Cancelado.')
            token = issue_ingest_token(device)
            db.session.commit()
            print(f'\nTOKEN (guardalo, no se vuelve a mostrar):\n  {token}')
            return 0

        if not args.name:
            raise SystemExit('Indica --name, o usa --list.')

        existing = AttendanceDevice.query.filter_by(name=args.name).first()
        if existing is not None:
            raise SystemExit(
                f'Ya existe un terminal llamado «{args.name}» (id {existing.id}). '
                f'Usa --rotate {existing.id} si sólo quieres un token nuevo.'
            )

        if not args.yes:
            print(f'Se dara de alta «{args.name}» en esa base.')
            if input('Escribe SI para continuar: ').strip().upper() != 'SI':
                raise SystemExit('Cancelado.')

        device = AttendanceDevice(
            name=args.name,
            model=args.model,
            location=args.location,
            ip_address=args.ip,
            serial_number=args.serial,
            active=True,
        )
        token = issue_ingest_token(device)
        db.session.add(device)
        db.session.commit()
        print()
        show(device)
        print(f'\nTOKEN (guardalo, no se vuelve a mostrar):\n  {token}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
