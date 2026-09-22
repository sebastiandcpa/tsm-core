"""Busca el terminal Hikvision en la red local, sin multicast.

Por qué existe
--------------
La búsqueda «Online Device» de iVMS-4200 usa SADP, que es **multicast**. El
multicast no suele cruzar del segmento cableado al WiFi, así que desde una
laptop en WiFi el marcador «no aparece» aunque esté ahí y sea perfectamente
alcanzable.

Este script no usa multicast: recorre la subred abriendo conexiones normales
—unicast— al puerto HTTP y pregunta por ISAPI quién es cada quien. Encuentra
el equipo desde WiFi, que es justo donde SADP falla.

Lo que busca es la **IP**, que es el único dato que el agente necesita del
terminal. No cambia nada en ningún equipo: sólo lee.

Uso
---
    # Barrer la subred de esta PC:
    python find_attendance_terminal.py

    # Otra subred, y con credenciales para leer modelo y número de serie:
    python find_attendance_terminal.py --network 192.168.1.0/24 ^
        --user admin --password MiClave123
"""

import argparse
import base64
import ipaddress
import re
import socket
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

#: Puertos HTTP habituales de estos equipos. 80 es el de fábrica.
HTTP_PORTS = (80, 8080)

#: Un puerto abierto no dice nada por sí solo; el reconocimiento viene de la
#: respuesta ISAPI. Estos tiempos bastan en una LAN y mantienen el barrido
#: por debajo del minuto.
CONNECT_TIMEOUT = 0.35
READ_TIMEOUT = 2.5

#: Rastros de Hikvision en una respuesta, con o sin credenciales. El 401 de
#: estos equipos ya se identifica en el realm del Digest.
HIKVISION_HINTS = ('hikvision', 'ds-k1t', 'ds-k', 'acs', 'webs', 'app-webs')


def use_utf8_console():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):  # pragma: no cover
            pass


def local_networks():
    """Subredes /24 donde vive esta PC, deducidas de sus propias IP."""
    found = []
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            address = ipaddress.ip_address(info[4][0])
            if address.is_loopback or address.is_link_local:
                continue
            network = ipaddress.ip_network(f'{address}/24', strict=False)
            if network not in found:
                found.append(network)
    except socket.gaierror:  # pragma: no cover - PC sin nombre resoluble
        pass
    return found


def port_open(host, port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(CONNECT_TIMEOUT)
        return probe.connect_ex((host, port)) == 0


def ask_isapi(host, port, user, password):
    """Consulta `/ISAPI/System/deviceInfo`. Devuelve (identificado, detalle).

    Sin credenciales el equipo responde 401, y eso ya sirve: el encabezado
    `WWW-Authenticate` de estos terminales los delata. Con credenciales se
    obtiene además modelo y número de serie.
    """
    url = f'http://{host}:{port}/ISAPI/System/deviceInfo'
    headers = {'Accept': 'application/xml, text/xml, */*'}
    if user and password:
        headers['Authorization'] = 'Basic ' + base64.b64encode(
            f'{user}:{password}'.encode('utf-8')
        ).decode('ascii')
    request = urllib.request.Request(url, headers=headers, method='GET')
    try:
        with urllib.request.urlopen(request, timeout=READ_TIMEOUT) as response:
            body = response.read(4096).decode('utf-8', 'replace')
        model = re.search(r'<model>([^<]+)</model>', body, re.I)
        serial = re.search(r'<serialNumber>([^<]+)</serialNumber>', body, re.I)
        name = re.search(r'<deviceName>([^<]+)</deviceName>', body, re.I)
        detail = ' · '.join(filter(None, (
            model.group(1).strip() if model else None,
            name.group(1).strip() if name else None,
            f'serie {serial.group(1).strip()}' if serial else None,
        )))
        return True, detail or 'responde ISAPI'
    except urllib.error.HTTPError as error:
        if error.code == 401:
            challenge = (error.headers.get('WWW-Authenticate') or '').lower()
            if any(hint in challenge for hint in HIKVISION_HINTS):
                return True, 'pide credenciales (parece Hikvision)'
            return True, 'pide credenciales'
        return False, f'HTTP {error.code}'
    except (urllib.error.URLError, socket.timeout, ConnectionError, OSError):
        return False, ''


def probe(host, user, password):
    for port in HTTP_PORTS:
        if not port_open(host, port):
            continue
        identified, detail = ask_isapi(host, port, user, password)
        if identified:
            return host, port, detail
    return None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--network', action='append', dest='networks',
                        help='Subred a barrer, p. ej. 192.168.1.0/24. Repetible.')
    parser.add_argument('--user', help='Usuario del terminal (opcional)')
    parser.add_argument('--password', help='Clave del terminal (opcional)')
    parser.add_argument('--workers', type=int, default=64,
                        help='Sondas en paralelo (por defecto 64)')
    args = parser.parse_args(argv)
    use_utf8_console()

    if args.networks:
        try:
            networks = [ipaddress.ip_network(value, strict=False)
                        for value in args.networks]
        except ValueError as error:
            raise SystemExit(f'Subred inválida: {error}') from None
    else:
        networks = local_networks()
        if not networks:
            raise SystemExit(
                'No pude deducir la subred de esta PC. Indícala con '
                '--network 192.168.1.0/24'
            )

    if not args.user or not args.password:
        print('Sin credenciales: reconoce equipos, pero no lee modelo ni serie.')
        print('Para el detalle completo, agrega --user y --password.\n')

    hits = []
    for network in networks:
        hosts = [str(host) for host in network.hosts()]
        print(f'Barriendo {network} ({len(hosts)} direcciones)…')
        with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
            for result in pool.map(
                lambda host: probe(host, args.user, args.password), hosts,
            ):
                if result:
                    hits.append(result)
                    host, port, detail = result
                    print(f'  ENCONTRADO  {host}:{port}  {detail}')

    if not hits:
        print(
            '\nNada. Cosas que descartar, en orden:\n'
            '  1. ¿La PC y el terminal están en la MISMA subred? Compara tu IP\n'
            '     (ipconfig) con la del equipo.\n'
            '  2. ¿El router tiene aislamiento de clientes (AP isolation)?\n'
            '  3. ¿El terminal usa un puerto HTTP distinto de 80 u 8080?\n'
            '  4. Como último recurso, mira la lista de dispositivos\n'
            '     conectados en la administración del router.'
        )
        return 1

    print(f'\n{len(hits)} equipo(s). La IP del marcador es la que va en HIK_HOST.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
