# TSM Core — Error Contracts

> Status: CURRENT (documents reality, including its inconsistency — does not
> normalize it in code) · Last verified: 2026-09-04

## `/api/v1` — consistent envelope

```json
{ "error": { "code": "ORDER_NOT_FOUND", "message": "La orden solicitada no existe." } }
```

Status codes in use: `400` malformed pagination/input, `401`
unauthenticated, `403` forbidden, `404` missing resource, `422` invalid
search/identifier input, `429` rate limit exceeded (photo-report only),
`500` safe unexpected failure (traceback stays server-side), `503`
dependency unavailable (Google Drive not configured, photo-report only).

Every `/api/v1` error is produced this way — verified: no route in
`api_v1_controller.py` returns a bare Flask `abort(...)` without going
through the shared error-response helper.

## Legacy blueprints — inconsistent, documented as-is

Two different failure shapes, depending on which decorator rejected the
request:

1. **`login_required` failure** → Flask-Login's
   `unauthorized_handler` (`app.py`) checks if the path looks like an API
   call and returns **JSON 401** in that case, else redirects to `/login`.
   Reasonably consistent.
2. **`permission_required`/`roles_required` failure** (authenticated, but
   missing the permission) → bare `abort(403)`. **No
   `@app.errorhandler(403)` is registered**, so Werkzeug's default HTML
   error page is returned — even though every one of these routes is
   conceptually a JSON API. A client written to always `response.json()`
   will throw on this path.

**This is not fixed as part of documentation work** — recorded here and in
[`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)
P2-01/P2-02 territory as a real, small, low-risk fix a future session could
make (register a JSON 403 handler, or migrate the affected routes to
`api_permission_required`-style checks).

## CSRF errors

Legacy blueprints (not `/api/v1`, which is CSRF-exempt) can also fail with a
`CSRFError` (Flask-WTF) — check `app.py`'s registered `@app.errorhandler(CSRFError)`
for its exact response shape before assuming it matches either pattern
above; not independently re-verified for this document.

## Recommended future standard (not implemented — a recommendation only)

If the legacy surface is ever touched again: adopt the `/api/v1` envelope
uniformly, and add a project-wide `@app.errorhandler(403)`/`(401)` pair that
inspects `Accept`/path shape the same way the login-required handler already
does, so every JSON-serving route — canonical or legacy — fails the same
way. This is a recommendation for a future change, not a description of
current behavior.
