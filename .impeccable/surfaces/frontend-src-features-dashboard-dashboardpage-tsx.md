---
version: 1
slug: "frontend-src-features-dashboard-dashboardpage-tsx"
primary_target: "frontend/src/features/dashboard/DashboardPage.tsx"
related_targets: ["frontend/src/features/dashboard/DashboardCharts.tsx","frontend/src/features/dashboard/dashboard.css","frontend/src/features/dashboard/api.ts","frontend/src/features/dashboard/period.ts","backend/read_models/dashboard_read_model.py","docs/product/DASHBOARD_INFORMATION_MODEL.md"]
---

# TSM Core — Dashboard Operate surface brief

Superficie de supervisión de estado actual para personal de producción y gestión. Debe permitir escanear primero la verdad resumida de la población seleccionada, reconocer qué se está fabricando, localizar trabajo detenido y abrir una OT prioritaria sin perder trazabilidad.

- **Mode:** Operate.
- **Visual world:** metrología de planta del sistema TSM Core: lienzo mineral, superficies blanco papel, tinta grafito, azul de verificación restringido, semánticos solo cuando llevan datos, radios de 3–6 px, bordes hairline y sombras muy bajas.
- **Typography:** Space Grotesk solo en título, encabezados de panel y cifras KPI; Inter en filtros, leyendas, tablas y referencias, con cifras tabulares para OT, porcentajes, HH y costos.
- **Density and motion:** alta densidad de escritorio y movimiento bajo. No hay coreografía de entrada; feedback de hover/focus es breve y reduced motion elimina transformaciones.
- **Theme:** claro y oscuro heredan los mismos roles semánticos desde los tokens compartidos. El Dashboard solo añade cuatro pasos locales para rangos de avance y no introduce una paleta paralela.

## Composition

1. Cabecera compacta con título, selector de período, actualización y, solo para el período personalizado, fechas Desde/Hasta con validación explícita.
2. Riel de filtros globales de estado OT, cliente y site, con población resultante y restablecimiento.
3. Una sola franja instrumental de seis KPI unidos, situada antes que cualquier rail, gráfico o lista tanto en el DOM como visualmente. La primera celda oscura ancla la población; producción activa usa el acento; ámbar aparece solo ante pendientes reales. `Producción completa` actúa como filtro de exploración cuando hay OTs pendientes de cierre.
4. Rail compacto `OTs en producción ahora`, limitado a seis OTs de la población global y con acceso a cada workspace. Si hay más, su acción aplica el filtro global `En producción` y lleva al resumen completo.
5. Riel de exploración condicional, separado visual y semánticamente de los filtros globales. Expone chips removibles para proceso/estado, rango de avance y pendiente de cierre, el conteo intersectado y una sola acción para limpiar la selección.
6. Fila primaria asimétrica: estado por proceso en barras apiladas al 100% y distribución global en donut; ambas superficies son interactivas y componen sus ejes de exploración.
7. Análisis contextual secundario: avance promedio por proceso con OTs de menor avance; seguimiento compacto con OTs por cliente. Seleccionar un cliente actualiza el filtro global visible y limpia la exploración estrecha.
8. Fila temporal pareada: `Completadas recientemente` desde fin de producción auditable y `Actividad reciente` desde eventos append-only persistidos. No se sintetiza una tendencia con hechos temporales heterogéneos.
9. Mano de obra compacta, tabla operacional de OTs y, con permiso, costo confidencial; los tres respetan el contexto intersectado y los límites declarados.

El panel de proceso tiene prioridad espacial sobre el donut. Los paneles secundarios comparten peso, salvo Seguimiento, que permanece deliberadamente estrecho frente a OTs por cliente. Producción actual, seguimiento y mano de obra se mantienen compactos para que la tabla operacional conserve protagonismo sin competir con los KPI.

## Responsive behavior

- Sobre 1180 px, los KPI forman una franja de seis columnas; a 1180 px o menos pasan a 3 × 2 conservando la envolvente unida.
- A 1024 px o menos, el rail de producción pasa a dos columnas, las parejas analíticas y temporales pasan a una columna y la tabla deja de limitar su altura; ninguna función desaparece.
- A 640 px o menos, cabecera y controles reordenan, el filtro usa dos columnas, el rail de producción pasa a una columna, la ruta de período personalizado mantiene dos fechas y los conteos redundantes de la barra apilada pueden omitirse porque el gráfico conserva nombre accesible y valores.
- A 400 px o menos, controles y filtros se apilan, los KPI forman una retícula 2 × 3 y etiquetas/ayudas envuelven texto. Las visualizaciones compactan sus columnas sin ocultar el contenido operativo.
- La tabla conserva todas las columnas mediante desplazamiento horizontal y un ancho mínimo operacional.

## Information and state contract

- `current` es independiente del período. Cambiar período no filtra KPI, producción actual, gráficos de estado actual ni la población base de la tabla.
- El período afecta finalizaciones recientes, actividad reciente, mano de obra y costo de mano de obra. La opción predeterminada `Estado actual` mantiene una ventana de 14 días para esas lecturas temporales sin acotar el estado actual.
- Los filtros globales definen una población común para los seis KPI y todo el contenido posterior. Los KPI y el rail de producción actual permanecen estables al explorar; gráficos, listas contextuales, bloques temporales, mano de obra, costos y tabla reciben además la intersección de ejes exploratorios.
- Los ejes de exploración son independientes y componibles. Cambiar un filtro global limpia esa exploración estrecha para no mantener un estado oculto o contradictorio.
- Procesos `no aplica` se excluyen de conteos, denominadores y promedios.
- Un avance de 100% no cierra una OT; cierre, finalización de producción y progreso físico permanecen conceptos distintos.
- Seguimiento se muestra por OT. La distribución por proceso permanece explícitamente no disponible hasta que exista una relación persistida; no se infiere ni se simula.
- El rail de producción muestra hasta 6 OTs, finalizaciones recientes hasta 5, actividad reciente hasta 8 de un feed acotado a 100 y la tabla hasta 100 filas. Cada corte relevante se declara sin alterar los agregados ni sugerir exhaustividad falsa.
- Tareo ausente degrada solo las lecturas dependientes de Tareo, como mano de obra y costo, sin afectar la supervisión actual. Fallo de API produce error, nunca analítica en cero. Rutas ausentes, seguimiento ausente y datos confidenciales sin permiso conservan estados honestos.

La definición completa de métricas y procedencia vive en `docs/product/DASHBOARD_INFORMATION_MODEL.md`; este brief no la reemplaza.

## Boundaries

- Preservar endpoints, contratos, autenticación, RBAC, cálculos y persistencia.
- No ocultar funcionalidad operacional en responsive.
- No promover esta secuencia de paneles como plantilla obligatoria para otras superficies; lo reusable es la gramática de metrología, no la composición específica.
- No inventar estados por proceso para seguimiento, relaciones de datos, KPIs o claims que el backend no entregue.
- No usar gradientes decorativos ni marcas de muestra para llenar vacíos; toda forma y color analítico debe corresponder a un dato real o a un estado explícito.
