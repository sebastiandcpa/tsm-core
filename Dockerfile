FROM node:24-slim AS frontend-build

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim

# A single worker keeps the in-process caches (Drive listings, photo counts)
# coherent with their invalidation on upload. Each recycle leaves that worker
# unavailable for 1-3 s, so it recycles every ~5000 requests instead of 1000:
# at 10 users that was every few minutes. Memory stayed flat (~125 MB) under
# a local 30-user load test.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    GUNICORN_MAX_REQUESTS=5000 \
    GUNICORN_MAX_REQUESTS_JITTER=500

WORKDIR /app

RUN addgroup --system tsmcore && adduser --system --ingroup tsmcore tsmcore

COPY backend/requirements.txt backend/constraints.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt -c backend/constraints.txt \
    && python -m pip uninstall --yes pip

COPY --chown=tsmcore:tsmcore backend/ backend/
COPY --chown=tsmcore:tsmcore --from=frontend-build /app/frontend/dist frontend/dist

USER tsmcore
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os, urllib.request; port=os.environ.get('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/health/live', timeout=4)" || exit 1

CMD ["sh", "-c", "exec gunicorn --config /app/backend/gunicorn.conf.py --chdir backend --bind 0.0.0.0:${PORT} --no-control-socket --workers ${WEB_CONCURRENCY:-1} --threads ${WEB_THREADS:-8} --timeout ${GUNICORN_TIMEOUT:-120} --graceful-timeout ${GUNICORN_GRACEFUL_TIMEOUT:-60} --max-requests ${GUNICORN_MAX_REQUESTS:-1000} --max-requests-jitter ${GUNICORN_MAX_REQUESTS_JITTER:-100} app:app"]
