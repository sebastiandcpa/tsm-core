"""Configuración privada del agente. Introducir secretos sólo en esta consola."""
import argparse
import getpass
import os
import subprocess
from pathlib import Path

from attendance_hikvision_agent import load_config, main as check_agent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', default=str(Path(__file__).resolve().parents[2] / '.env.attendance'))
    parser.add_argument('--api', default='http://localhost:5000')
    parser.add_argument('--host', default='192.168.1.90')
    args = parser.parse_args()
    path = Path(args.config).resolve()
    if path.exists():
        load_config(path)
    values = {
        'TSM_API_BASE': os.environ.get('TSM_API_BASE', args.api),
        'HIK_HOST': os.environ.get('HIK_HOST', args.host),
        'HIK_USER': os.environ.get('HIK_USER', 'admin'),
        'HIK_SCHEME': os.environ.get('HIK_SCHEME', 'http'),
    }
    print(f"Destino: {values['TSM_API_BASE']} · Terminal: {values['HIK_HOST']}")
    for key, prompt in (('TSM_ATTENDANCE_TOKEN', 'Token del agente'), ('HIK_PASSWORD', 'Contraseña de Hikvision')):
        current = os.environ.get(key)
        if current:
            values[key] = current
        else:
            values[key] = getpass.getpass(f'{prompt} (no se muestra): ')
        if not values[key] or '\n' in values[key] or '\r' in values[key]:
            raise SystemExit('Configuración incompleta; no se guardó.')
    # Archivo fuera de Git; no se imprimen sus valores privados.
    descriptor = os.open(path, os.O_CREAT | os.O_WRONLY, 0o600)
    os.close(descriptor)
    if os.name == 'nt':
        account = f"{os.environ['USERDOMAIN']}\\{os.environ['USERNAME']}"
        subprocess.run(['icacls', str(path), '/inheritance:r', '/grant:r', f'{account}:(F)', 'SYSTEM:(F)'],
                       check=True, capture_output=True)
    path.write_text(''.join(f'{key}={value}\n' for key, value in values.items()), encoding='utf-8')
    print(f'Configuración guardada en {path}. Comprobando conexiones…')
    return check_agent(['--env-file', str(path), '--check'])


if __name__ == '__main__':
    raise SystemExit(main())
