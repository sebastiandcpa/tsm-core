import os
from pathlib import Path
import subprocess
import sys

import pytest


def test_dashboard_and_catalog_work_against_restored_v4():
    target = os.environ.get('V4_COMPAT_DATABASE_URL')
    if not target:
        pytest.skip('requires isolated V4_COMPAT_DATABASE_URL')
    repo = Path(__file__).resolve().parents[1]
    environment = os.environ.copy()
    result = subprocess.run(
        [sys.executable, str(repo / 'scripts/verify_v4_application_compatibility.py')],
        cwd=repo,
        env=environment,
        text=True,
        capture_output=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert 'V4_APPLICATION_COMPATIBILITY=PASS' in result.stdout
