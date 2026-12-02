# Imágenes base fijadas por digest (TSM-SEC-008): la misma etiqueta puede
# apuntar a otra imagen al día siguiente. Dependabot (ecosistema docker)
# propone el digest nuevo cada semana y la CI lo prueba antes de publicar.
FROM node:24-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS frontend-build

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016

# One worker is the default. Multiple workers/replicas require shared Redis
# rate limits and an explicit database pool budget; runtime readiness checks
# enforce those prerequisites and disable volatile local caches when scaled.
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
