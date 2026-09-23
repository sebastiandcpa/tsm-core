"""Keep the local attendance bridge running after logon and append UTF-8 logs."""

import argparse
import os
from pathlib import Path
import subprocess
import sys
import time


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
