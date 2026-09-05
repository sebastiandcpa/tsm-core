# Authentication Flow — CURRENT

> Status: CURRENT · Verified: 2026-09-04. Narrative:
> [`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md).

```mermaid
sequenceDiagram
    participant B as Browser
    participant R as React SPA
    participant F as Flask
    participant DB as PostgreSQL

    B->>R: load app
    R->>F: GET /api/v1/auth/me
    alt no session cookie
        F-->>R: 200 {authenticated:false, user:null}
        R->>B: render LoginPage
        B->>R: submit username/password
        R->>F: POST /api/v1/auth/login
        F->>DB: check_password_hash(stored_hash, password)
        alt valid + active
            F->>F: login_user(), set session cookie (HttpOnly, SameSite=Lax)
            F-->>R: 200
            R->>F: GET /api/v1/auth/me (re-check)
            F-->>R: 200 {authenticated:true, user:{...roles, permissions}}
            R->>B: render app shell
        else invalid or deactivated
            F-->>R: 401
            R->>B: show inline error
        end
    else valid session cookie present
        F-->>R: 200 {authenticated:true, user:{...}}
        R->>B: render app shell directly
    end

    Note over R,F: Every subsequent /api/v1 call re-checks permission\nserver-side — the session cookie alone is not sufficient,\nthe permission decorator runs on every protected route.

    B->>R: click "Cerrar sesión"
    R->>F: POST /api/v1/auth/logout
    F->>F: logout_user() (safe no-op if already anonymous)
    F-->>R: 200
    R->>B: redirect to /login
```

`useCan(permission)` in the React shell only controls what *renders* — the
diagram's "Note" line is the actual security boundary, verified by
`test_security.py::test_only_admin_can_open_user_management` (SPA shell
200s for a non-admin; the data-bearing `/api/v1/users` call still 403s).
