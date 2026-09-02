# TSM Core — Full React Cutover

**Documento maestro:** `TSM_CORE_MIGRACION_TOTAL_HTML_A_REACT_MASTER_ANTIGRAVITY.docx`

## Misión

Migrar **todas las vistas HTML/Jinja legacy** a React con paridad visual y funcional. No rediseñar.

- Fuente visual primaria: legacy real (`templates/`, `static/css/`, `static/js/`) + capturas `references/`.
- React/API/lógica actual se preservan.
- Catálogo OT, usuarios, auth y reglas de negocio son críticos.
- RRHH no se migra como módulo visible.
- Final: React único frontend visible; Flask sirve `frontend/dist` y `/api/v1`; uso normal en una sola terminal.
- Después de validar paridad: borrar templates Jinja y CSS/JS legacy sin consumidores.
- **Conservar `frontend/index.html`** porque Vite/React lo requiere.
- No tocar DB schema, Neon o Azure.

## Referencias incluidas

1. `reference-01-classic-orders.png`
2. `reference-02-classic-dashboard.png`
3. `reference-03-classic-production-ot.png`

Para detalles, gates, fases y reporte obligatorio: leer íntegramente el DOCX maestro.
