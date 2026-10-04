# Muestrario de Control de asistencia

Fecha: 2 de octubre de 2026. Artefacto: [cuatro propuestas interactivas](../../../docs/muestrario-asistencia-propuestas.html).
El muestrario permite elegir una composición o combinar áreas antes de implementar el módulo.
Las propuestas siguen pendientes de elección; este registro no constituye aprobación de un diseño definitivo.

## Propuestas

| Propuesta | Enfoque |
|---|---|
| A · Mesa de turno | Jornada de un vistazo, con personal y movimientos en paralelo. |
| B · Registro y detalle | Lista y ficha contextual para consultar una persona sin perder el registro. |
| C · Prioridades | Atención a incidencias primero y equipo agrupado por situación después. |
| D · Hoja operativa | Superficie compacta para comparar personas, horas y periodos. |

Las cuatro conservan la identidad actual de TSM Core como MES: Figtree real incrustada, íconos IBM Carbon del catálogo existente, acento grafito y densidad operativa.
El marco vigente sigue siendo [PRODUCT.md](../../../PRODUCT.md) y [DESIGN.md](../../../DESIGN.md).

## Recorrido y controles

La navegación contiene nueve vistas en cuatro áreas:
- Jornada: Hoy y Calendario.
- Revisión: Incidencias e Histórico.
- Planilla: Tareo y Reportes.
- Configuración: Personal, Horarios y Terminales.

**Probar** cambia tema, rol, estado de la vista y movimiento; permite guardar una preferencia en el navegador.
**Combinar** permite seleccionar A, B, C o D por área, aplicar la combinación y guardar la preferencia local.
Los datos son ficticios y las interacciones operan localmente. No existe integración con API, base de datos ni terminales reales; los permisos simulados no prueban el RBAC de producción.

## Revisión y evidencias

QA reportado: formularios, roles RR. HH./Solo consulta/Administrador y cinco estados: información disponible, carga, sin registros, asistencia sin conectar y error de consulta.
El flujo de periodo pendiente (Borrador/DRAFT) → En revisión/REVIEW → Aprobado/APPROVED → Cerrado/CLOSED se verificó en la demostración.
La aprobación queda bloqueada por incidencias pendientes del periodo del tareo (16–30 de septiembre); incidencias de otra fecha no bloquean ese periodo.

El revisor confirmó resueltas seis correcciones: composición móvil, texto mínimo de 11 px, primera columna fija al desplazar tablas, pendientes correspondientes al periodo, prioridad móvil de C y texto explicativo de esa prioridad.

Hay 16 capturas finales en esta carpeta: `final-desktop-{light,dark}-{a,b,c,d}.png` a 1440 px y `final-mobile-{light,dark}-{a,b,c,d}.png` a 390 px.
[measurements.json](measurements.json) registra ambas anchuras y temas para las cuatro propuestas: sin recorte de las áreas ni desbordamiento horizontal del documento; las tablas conservan su propio desplazamiento.
En C móvil, la primera agrupación es «Sin registro»; en escritorio, «En planta».

Esta documentación solo añade este README. No modifica el HTML, fuentes de la app, DESIGN.md aprobado ni su sidecar.
