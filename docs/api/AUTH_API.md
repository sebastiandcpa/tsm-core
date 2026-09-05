# Auth API

> Status: CURRENT · Verified against `backend/controllers/api_v1_controller.py:88-350`

## `GET /api/v1/auth/me`

No permission required — always `200`.

```json
// anonymous
{ "data": { "authenticated": false, "user": null } }
// authenticated
{ "data": { "authenticated": true, "user": {
  "id": 7, "display_name": "Sebastian DC", "roles": ["administrador_sistema"],
  "permissions": ["users.manage", "roles.manage", "..."]
}}}
```

Only ID, display name, active role keys and the permission subset needed for
navigation gating are serialized — never password hash or session internals.

## `POST /api/v1/auth/login`

No permission required (pre-auth by necessity).

Request: `{"username": "...", "password": "..."}`.
Success: `200`, session cookie set (`Set-Cookie`, `HttpOnly`, `SameSite=Lax`).
Failure: `401` with the standard error envelope — deliberately does not
distinguish "unknown user" from "wrong password" in the message.

## `POST /api/v1/auth/logout`

No permission required. `logout_user()`; safe no-op if already anonymous.

## What is NOT here

No password-reset flow, no "remember me" toggle beyond the fixed session
lifetime, no MFA, no OAuth/SSO. No rate limit on login attempts (see
[`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md)
— `Flask-Limiter`'s `default_limits=[]` means nothing is limited unless
explicitly decorated, and this route isn't).
