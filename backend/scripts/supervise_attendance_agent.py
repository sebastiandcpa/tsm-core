"""Keep the local attendance bridge running after logon and append UTF-8 logs.

Each log is rotated before the agent (re)starts once it passes ``MAX_LOG_BYTES``:
``attendance_agent.log`` becomes ``.1``, ``.1`` becomes ``.2`` and so on, keeping
``KEEP_LOGS`` generations. Nothing is deleted except the oldest generation, and
nothing changes while the agent is running: its file handle stays the same.
"""

import argparse
import os
from pathlib import Path
import subprocess
import sys
import time

MAX_LOG_BYTES = 10 * 1024 * 1024
KEEP_LOGS = 3


def rotate(log, *, max_bytes=MAX_LOG_BYTES, keep=KEEP_LOGS):
    """Rename ``log`` to ``log.1`` (shifting older ones) if it grew too large."""
    try:
        if not log.exists() or log.stat().st_size < max_bytes:
            return False
        oldest = log.with_name(f'{log.name}.{keep}')
        if oldest.exists():
            oldest.unlink()
        for index in range(keep - 1, 0, -1):
            source = log.with_name(f'{log.name}.{index}')
            if source.exists():
                source.replace(log.with_name(f'{log.name}.{index + 1}'))
        log.replace(log.with_name(f'{log.name}.1'))
        return True
    except OSError:
        # A locked file on Windows must not stop the agent from starting.
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file', required=True)
    args = parser.parse_args()

    scripts = Path(__file__).resolve().parent
    repo = scripts.parent.parent
    agent = scripts / 'attendance_hikvision_agent.py'
    out_log = scripts / 'attendance_agent.log'
    err_log = scripts / 'attendance_agent_error.log'
    child_env = os.environ.copy()
    child_env['PYTHONIOENCODING'] = 'utf-8'

    while True:
        rotate(out_log)
        rotate(err_log)
        with out_log.open('ab', buffering=0) as stdout, err_log.open('ab', buffering=0) as stderr:
            try:
                result = subprocess.run(
                    [sys.executable, '-u', str(agent), '--env-file', args.env_file],
                    cwd=repo, env=child_env, stdout=stdout, stderr=stderr, check=False,
                )
                stderr.write(f'[supervisor] El agente terminó con código {result.returncode}. Reinicio en 30 s.\n'.encode())
            except OSError as error:
                stderr.write(f'[supervisor] No se pudo iniciar: {type(error).__name__}. Reinicio en 30 s.\n'.encode())
        time.sleep(30)


if __name__ == '__main__':
    main()
