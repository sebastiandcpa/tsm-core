"""Process/replica safety shared by startup, caches and readiness.

APP_MAX_REPLICAS must reflect the deployment's autoscaling ceiling, not the
number of currently warm replicas. No secrets or provider names are returned.
"""
import os
from urllib.parse import urlsplit

from flask import current_app, has_app_context


def runtime_topology(environ=None):
    environ = os.environ if environ is None else environ
    issues = []

    def positive(name, default):
        raw = environ.get(name, default)
        try:
            value = int(raw)
            if value < 1:
                raise ValueError
            return value
        except (TypeError, ValueError):
            issues.append(f'INVALID_{name}')
            return default

    workers = positive('WEB_CONCURRENCY', 1)
    replicas = positive('APP_MAX_REPLICAS', 1)
    mode = str(environ.get('APP_RUNTIME_MODE', 'auto')).strip().lower()
    if mode not in {'auto', 'single', 'scaled'}:
        issues.append('INVALID_APP_RUNTIME_MODE')
    scaled = mode == 'scaled' or workers > 1 or replicas > 1
    if mode == 'single' and scaled:
        issues.append('SINGLE_MODE_WITH_MULTIPLE_PROCESSES')
    return {'workers': workers, 'max_replicas': replicas, 'scaled': scaled,
            'issues': issues}


def local_operational_cache_allowed():
    """Local snapshots cannot be invalidated by another worker's commit."""
    if has_app_context():
        return not current_app.config.get('MES_SCALED_RUNTIME', False)
    return not runtime_topology()['scaled']


def configuration_issues(config):
    """Readiness blockers for an explicitly scaled production installation."""
    issues = list(config.get('MES_RUNTIME_TOPOLOGY', {}).get('issues', ()))
    if not config.get('MES_SCALED_RUNTIME'):
        return issues
    uri = config.get('RATELIMIT_STORAGE_URI', '')
    try:
        scheme = urlsplit(uri).scheme
    except (TypeError, ValueError):
        scheme = ''
    if scheme not in {'redis', 'rediss', 'redis+cluster', 'redis+unix'}:
        issues.append('SHARED_RATE_LIMIT_STORAGE_REQUIRED')
    budget = config.get('MES_DATABASE_CONNECTION_BUDGET')
    if budget is None:
        issues.append('DATABASE_CONNECTION_BUDGET_REQUIRED')
    topology = config.get('MES_RUNTIME_TOPOLOGY', {})
    pool = config.get('SQLALCHEMY_ENGINE_OPTIONS', {})
    maximum = (topology.get('workers', 1) * topology.get('max_replicas', 1)
               * (pool.get('pool_size', 5) + pool.get('max_overflow', 5)))
    if budget is not None and maximum > budget:
        issues.append('DATABASE_CONNECTION_BUDGET_EXCEEDED')
    return issues
