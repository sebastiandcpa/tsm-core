# Validación local previa al despliegue — 02/10/2026

## Alcance y entregas

Se conservan las tres entregas solicitadas, sin dividirlas por módulo:

1. Landing: `8bce5d3`, recorrido, movimiento accesible y ajustes de alineación y color.
2. Login: `984781d`, plantilla aprobada A/A/C/C/E y avisos adaptados a pantallas pequeñas.
3. Cambios generales: interfaz de la aplicación y asistencia, validaciones, correcciones PostgreSQL, auditoría, cola de fotos, migraciones y proceso de publicación.

La validación usa datos sintéticos y bases desechables. No se modificó ninguna base real, no se subió código ni se desplegó en Azure. Los resultados de Claude se conservan como antecedentes; los siguientes corresponden a comprobaciones nuevas de esta sesión.

## Comprobaciones

| Comprobación | Resultado |
| --- | --- |
| Suite completa del frontend | 694 pruebas aprobadas, 73 archivos |
| Asistencia tras quitar los íconos principales | 29 pruebas aprobadas en AttendancePage/AttendanceViews |
| Tipos y compilación final del frontend | Aprobados; permanece el aviso de paquetes mayores de 500 kB |
| Suite completa del backend en PostgreSQL | 1524 aprobadas, 1 omitida, 0 fallos/errores; 54 min 33 s |
| PDF con pypdf 6.19.0 | 77 pruebas aprobadas en SQLite y otras 77 en PostgreSQL |
| Integraciones de Drive con oauthlib 4.0.0 | 42 pruebas aprobadas, incluidos los manifiestos; interoperabilidad local con requests-oauthlib y Google Flow aprobada sin solicitudes externas |
| Dependencias Python exactas de la imagen | 61 versiones auditadas, sin vulnerabilidades conocidas |
| Resolución conjunta de requirements y constraints | Compatible; comprobada sin modificar el entorno instalado |
| Dependencias frontend | 0 altas/críticas; permanecen 2 moderadas en la cadena exceljs/uuid |
| Compilación de Python y sintaxis de workflows | Aprobadas |
| Migraciones desde base vacía hasta 0084 | Aprobadas; 90 tablas y 48 consultas GET sin error 500 |
| Actualización desde 0078 hasta 0084 con datos | Conserva las 9 filas y 6 relaciones del ejemplo; verificaciones posteriores aprobadas |
| Protección del historial en PostgreSQL | UPDATE/DELETE rechazados; borrar una cuenta sintética conserva sus eventos y el nombre del actor |
| Verificador de restauración | Aprobado sobre la base local migrada; no acredita un simulacro de restauración de Azure |

La suite principal usa Python 3.12 y PostgreSQL 18 locales. Las nuevas versiones de pypdf y oauthlib se probaron en carpetas aisladas para no cambiar dependencias mientras la suite principal estaba ejecutándose. El CI configura PostgreSQL 16; su ejecución sigue pendiente.

La prueba omitida es `test_dashboard_and_catalog_work_against_restored_v4`: necesita `V4_COMPAT_DATABASE_URL` apuntando a una base restaurada y aislada. No se sustituyó esa restauración por datos inventados. La suite emitió cuatro advertencias de pruebas (adaptador datetime de SQLite y una asociación de roles fuera de sesión), sin fallos ni errores.

Al ejecutar CI para publicar, GitHub detectó que `useMovementNoticeQueue.test.tsx` combinaba marcaciones con offset de Lima y una expectativa de hora local fija. Se corrigieron sus datos sintéticos para construir la hora local del entorno y serializarla como ISO; la lógica del producto no cambió. Las tres pruebas del archivo pasan tanto con `TZ=UTC` como con `TZ=America/Lima`. Esta corrección de validación se integra al tercer commit, manteniendo las tres entregas solicitadas.

La ejecución `37039905260` aprobó el frontend y 1490 pruebas de backend, pero falló en 30 comprobaciones de páginas/recursos porque su runner no tenía `frontend/dist`; omitió cinco pruebas condicionadas a recursos externos o a la compilación. Se corrigió el CI para transferir el frontend compilado y verificado antes de importar Flask. La suite completa se reparte en cuatro runners, cada uno con PostgreSQL desechable propio; un control verifica que los archivos se cubren exactamente una vez. No se cambiaron las pruebas ni el código de la aplicación para resolver esta falla de preparación.

El dueño amplió la publicación para incluir los cuatro commits posteriores de dashboard, planeamiento, navegación móvil y movimiento (`a0d0de1`, `b62999a`, `ba71403`, `b2d9d04`). Se conservan íntegros los siete commits de producto y se agrega la preparación del CI en un commit propio. La validación local anterior corresponde a las entregas originales; GitHub debe validar el conjunto ampliado antes de publicar la imagen.

La ejecución `37048815072` aprobó frontend y los cuatro grupos completos de PostgreSQL. La comprobación Docker detectó que la base local del runner no ofrece TLS, mientras la configuración por omisión lo exige a hosts no locales. Solo el contenedor de prueba recibe `DB_SSLMODE=disable`; la imagen y Azure conservan sus valores seguros. Para evitar repetir las suites por esta corrección de infraestructura, un despacho manual puede reutilizar la ejecución anterior únicamente si GitHub acredita los cinco jobs aprobados y Git verifica que no cambió ningún archivo de aplicación, pruebas, dependencias ni Dockerfile. Docker se construye y se prueba nuevamente antes de publicar; la imagen registra ambas ejecuciones. Los push ordinarios continúan ejecutando todas las suites.

## Correcciones encontradas durante esta revisión

- **Login en móvil y pantallas bajas:** el aviso fijo podía tapar el logo o el saludo. En móvil dispone de una franja reservada dentro del flujo; las pantallas muy bajas pueden desplazarse. En 1366 × 657 el formulario conserva su altura sin scroll.
- **Tiempo máximo de una solicitud:** se cancelaba el temporizador al recibir las cabeceras, aunque el JSON siguiera descargándose. Ahora cubre también la lectura del cuerpo. Una prueba nueva reprodujo el fallo antes del arreglo y pasa después.
- **Navegación lateral:** los grupos cuyo texto se oculta conservan su nombre accesible mediante aria-label.
- **Dependencias:** pypdf pasa de 6.18.1 a 6.19.0; oauthlib, de 3.3.1 a 4.0.0. La auditoría de CI revisa constraints.txt, incluidas las dependencias transitivas exactas, en lugar de resolver versiones nuevas que no necesariamente se instalarían en la imagen.
- **Asistencia, a pedido del dueño:** Jornada, Revisión, Planilla y Configuración no llevan íconos. La barra tiene fondo de superficie, borde fino y cuatro opciones ajustadas al contenido; el activo usa relleno azul y texto inverso. Los íconos permanecen en las vistas secundarias.

Fuentes oficiales de las actualizaciones: [pypdf 6.19.0](https://github.com/py-pdf/pypdf/releases/tag/6.19.0), [aviso de seguridad de pypdf](https://github.com/py-pdf/pypdf/security/advisories/GHSA-w23x-9jrw-r45c), [oauthlib 4.0.0](https://github.com/oauthlib/oauthlib/releases/tag/v4.0.0) y [aviso de seguridad de oauthlib](https://github.com/oauthlib/oauthlib/security/advisories/GHSA-xpv3-w29h-x7cv). OAuthlib 4.0.0 incluye cambios en el servidor OAuth; la aplicación usa credenciales de servicio para Drive, y las integraciones y la resolución de dependencias fueron comprobadas localmente. No se hizo una operación real contra Google.

## Revisión en navegador

- Landing: recorrido, sección introductoria, cierre y alternativas con movimiento reducido.
- Login: escritorio 1366 × 657, móvil 375 px y escritorio de poca altura; avisos visibles sin superponer campos ni saludo.
- Aplicación: acceso con una cuenta sintética, dashboard, preferencias de navegación y grupos accesibles.
- Asistencia: cuatro áreas y sus vistas, estado vacío honesto de una base sin personal/terminales. La barra final se comprobó en 1366 y 375 px, sin desbordamiento horizontal; cero SVG en las áreas y dos en Hoy/Calendario.

La vista en `127.0.0.1:5174` utiliza un backend local y una base desechable, con datos sintéticos. Sus ceros y su estado vacío no representan la operación real.

Las capturas, resultados XML, informes de auditoría, registros y bibliotecas temporales se guardan fuera de los commits, en visualizations y output/qa. Los archivos de muestras aprobadas y la documentación del diseño sí acompañan sus entregas.

## Límites antes de publicar

- Los workflows nuevos todavía deben pasar en GitHub para este commit. La publicación de la imagen depende de esos resultados.
- No se pudo construir ni ejecutar el contenedor Linux localmente: Docker no está disponible en este equipo. El inicio con Gunicorn y el trabajador de fotos deben comprobarse con la imagen resultante antes de actualizar Azure.
- Falta probar la imagen por digest en el entorno de destino, verificar health, tareo, búsqueda de requerimientos y cola de fotos, y conservar el digest anterior para rollback, siguiendo docs/operations/IMAGE_RELEASES.md.
- Las migraciones 0083/0084 solo se aplicaron en bases desechables. Su ejecución sobre la base del entorno de destino forma parte del despliegue pendiente.
- El simulacro de restauración con costo de Azure, las decisiones de retención/producto y la cobertura automatizada completa de navegador permanecen pendientes según la auditoría previa.

Resultado local: validación aprobada y tres entregas preparadas. La aprobación de CI y la verificación del contenedor siguen siendo necesarias antes del despliegue.
