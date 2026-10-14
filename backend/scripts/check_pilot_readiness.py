"""Compatibility entry point; the full MES preflight owns the checks now.

PILOT_READINESS_DATABASE_URL remains accepted; prefer MES_READINESS_DATABASE_URL.
"""
from check_mes_readiness import main


if __name__ == '__main__':
    raise SystemExit(main())
