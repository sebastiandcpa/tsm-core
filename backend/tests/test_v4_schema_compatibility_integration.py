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
        [sys.executable, str(repo / 'scripts/verify_v4_application_compatibility.py'),
         '--upgrade-restored-v4'],
        cwd=repo,
        env=environment,
        text=True,
        capture_output=True,
        timeout=300,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert 'V4_LEGACY_WRITE_PATH=PASS' in result.stdout
    assert 'V4_RUNTIME_BOUNDARY=PASS' in result.stdout
    assert 'V4_UPGRADE=PASS' in result.stdout
    assert 'V4_DATA_PRESERVATION=PASS' in result.stdout
    assert 'V4_APPLICATION_COMPATIBILITY=PASS' in result.stdout
    print(result.stdout)


@pytest.mark.parametrize('target', [
    '',
    'invalid-url',
    'postgresql://test_user@database.invalid/tsm_core_v5_restore_test',
    'postgresql://test_user@127.0.0.1:55439/tsm_core',
    'postgresql://test_user@127.0.0.1:55439/unrelated_test',
    'sqlite:///:memory:',
])
def test_v4_upgrade_refuses_missing_or_unsafe_target(target):
    environment = os.environ.copy()
    environment['V4_COMPAT_DATABASE_URL'] = target
    repo = Path(__file__).resolve().parents[1]
    result = subprocess.run(
        [sys.executable, str(repo / 'scripts/verify_v4_application_compatibility.py'),
         '--upgrade-restored-v4'],
        cwd=repo, env=environment, text=True, capture_output=True, timeout=30,
    )
    assert result.returncode == 2, result.stdout + result.stderr
    assert ('V4_COMPAT_DATABASE_URL_MISSING' if not target else 'UNSAFE_V4_COMPAT_TARGET') in result.stdout


def test_v4_upgrade_refuses_the_configured_application_database():
    target = 'postgresql://test_user@127.0.0.1:55439/tsm_core_v5_restore_test'
    environment = os.environ.copy()
    environment.update(V4_COMPAT_DATABASE_URL=target, DATABASE_URL=target)
    repo = Path(__file__).resolve().parents[1]
    result = subprocess.run(
        [sys.executable, str(repo / 'scripts/verify_v4_application_compatibility.py'),
         '--upgrade-restored-v4'],
        cwd=repo, env=environment, text=True, capture_output=True, timeout=30,
    )
    assert result.returncode == 2, result.stdout + result.stderr
    assert 'UNSAFE_V4_COMPAT_TARGET' in result.stdout
