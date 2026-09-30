# Comercial: horas por OT, sin tareo global

Comercial conserva `production.labor_cost.view` para consultar horas y costos en
el seguimiento de una OT. No recibe `production.labor.view`,
`production.labor.manage` ni `production.labor.audit`.

El menú y la ruta `/labor` usan el permiso de tareo global;
los datos diarios, el directorio del tareo, las métricas globales y la auditoría
responden 403 a Comercial. El detalle `/production/labor/orders/:id/breakdown`
y la pestaña Horas hombre admiten consulta de tareo o consulta de costos, sin
abrir acceso al módulo global. La unión de roles conserva su comportamiento:
otra función autorizada, como administrador, puede aportar acceso al tareo.

La revisión `20260930_0078` retira los permisos de tareo ya concedidos al rol
Comercial, preservando costos por OT y los demás roles. Es idempotente. El
catálogo actualizado gobierna las bases nuevas; las existentes requieren la
migración, el despliegue del código y actualizar la sesión de la aplicación.
La revisión depende directamente de `20260929_0075`: no incluye ni requiere
las mejoras de intervalos o bandeja fotográfica que continúan en desarrollo.

Validación: 40 pruebas backend (matriz, rechazo de consulta global, consulta
por OT y migración), 79 frontend (menú y seguimiento), compilación correcta.
Todas las pruebas usan una base SQLite desechable.

## Publicación autorizada: 30/09/2026

Commit aislado `0554858cfa85f547cd7f76b8ad444b738ae6464b`, enviado a
`redesign/erp-plant-ui`. GitHub Actions 36759822800 construyó la imagen Docker;
Azure usa `tsmcoreac2026.azurecr.io/tsm-core:0554858`, digest
`sha256:ec84a06df85e6a1d4103a7e7e3bf45d5b951d9c9a650b47c7eca6657ffd0ba15`.
La revisión `tsm-core-stg--comercial-0554858` está saludable con 100% del tráfico.

Se aplicó únicamente `0075 -> 0078`. Dentro del contenedor, el rol real
Comercial carece de los tres permisos de tareo y conserva consulta de costos.
Las consultas globales responden 403 y el detalle por OT responde 200. La
sesión publica los permisos actualizados. `/health/live` y `/health` del
dominio público responden 200. La base no contiene la nueva bandeja de fotos.
Los archivos de las mejoras en curso permanecen locales y sin publicar.
