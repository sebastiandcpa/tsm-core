# Users / Profile API

> Status: CURRENT · Verified against `frontend/src/features/users/api.ts`,
> `frontend/src/features/profile/api.ts`, `backend/controllers/api_v1_controller.py`

## User administration (`users.manage`)

### `GET /api/v1/users`

```json
{ "data": {
  "users": [{"id": 1, "nombre": "Sebastian DC", "username": "sebastian",
             "roles": ["administrador_sistema"], "activo": true}],
  "roles": [{"clave": "administrador_sistema", "nombre": "Administrador del sistema"}],
  "stats": {"total": 12, "active": 11, "admins": 2, "office": 4, "plant": 3}
}}
```

`roles` in a user row is `string[]` of role **keys** (`clave`), not display
names; `roles` at the top level is the full assignable catalog as
`{clave, nombre}` pairs — a real, previously-shipped bug had the frontend
expect `string[]` for both and compare an object against a string, silently
breaking role assignment in the create/edit modal (Gap P0-04, fixed).

### `POST /api/v1/users`

Request: `{nombre, username, password, roles: string[]}` (role keys).

### `PUT /api/v1/users/<id>`

Request: `{nombre, username, activo, roles: string[], password?}` (password
optional — omit to leave unchanged). Server blocks an admin from
deactivating or de-roling their **own** account (BR-RBAC-002) — this
constraint is enforced server-side regardless of what the client sends.

## Profile (own account, no RBAC permission — session only)

### `GET /api/v1/profile` / `PUT /api/v1/profile`

Own name/username. No role field — profile edits never touch RBAC.

### `PUT /api/v1/profile/password`

Request: `{current_password, new_password, confirmation}`. Server
re-verifies `current_password` against the stored hash before accepting a
change — this is not merely a UI-side check.
