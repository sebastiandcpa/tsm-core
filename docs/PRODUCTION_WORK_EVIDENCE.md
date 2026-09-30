# Fechas de fabricación y sugerencias de personal

Implementación local del 30/09/2026. No desplegada en producción.

## Contrato

Producción conserva las fechas reales de fabricación por elemento y proceso.
El tareo conserva las horas efectivas trabajadas por persona, OT y proceso.
Un inicio de hace dos días no genera 48 horas, sesiones ni cantidades.

En el detalle de ejecución aparecen Inicio real y Término real opcional.
Pueden registrarse fechas anteriores al día de planta, pero no futuras. El
término debe ser posterior o igual al inicio y la cantidad del proceso debe
estar completa antes de declarar término. Guardar fechas no completa esa
cantidad ni cambia el estado de ejecución. Corregir fechas ya guardadas exige
motivo, versión vigente del PL y una clave de reintento. El evento conserva
valores anteriores/nuevos, autor y momento real del registro; no inventa un
evento PROCESS_STARTED histórico. Se usan fecha_inicio, fecha_fin y
origen_fecha=DECLARADA ya existentes, sin nueva migración.

## Sugerencias dentro del elemento

Consultar personas usa la OT y proceso del elemento elegido y un periodo
explícito. Se agrupa el tareo oficial activo de personal activo. Los tramos
que explican ese tareo no se vuelven a sumar. Una misma persona puede aparecer
en dos PL de la OT; los resultados se etiquetan como evidencia de la OT y no
como horas atribuidas al PL. No se infiere la Sub-OT o estructura trabajada.

La consulta comienza con las fechas guardadas, o el día de planta si no
existen. El usuario puede ampliarla para contrastar otros días. Si hay tareo
fuera del periodo de fabricación declarado, se informa para revisar el lote;
no se redistribuye trabajo ni se bloquea una sugerencia por ese indicio.

Las fotos se buscan por persona, OT, proceso y captura en el periodo local
de Lima. Se muestran fotos almacenadas con destino listo o publicadas,
reconciliadas y sin revisión pendiente. El día de carpeta no sustituye la
captura. Una persona con tareo y sin fotos también puede recomendarse.

Elegir una persona prepara el formulario de asignación vigente; no asigna.
El usuario confirma RESPONSABLE o APOYO y pulsa Asignar para vincularla al
elemento/proceso. Quienes ya tienen asignación activa aparecen identificados
y no pueden elegirse nuevamente desde la sugerencia. No se crea sesión,
avance, hora ni costo por recomendar o asignar.

## Permisos y límites

Consultar recomendaciones requiere production.personnel.assign; no abre el
módulo de tareo. El total de horas solo se devuelve con production.labor.view.
Producción Oficina recibe nombres/días y fotos autorizadas, sin horas. Las
fotos requieren photos.view y se sirven por una ruta que comprueba otra vez
la pertenencia a la OT/proceso, estado, almacenamiento y revisión pendiente.
Comercial no recibe recomendaciones ni permiso de tareo. No se muestran
costos, jornales o datos personales adicionales.

Se comprueba esquema de ejecución y tareo antes de consultar. Un esquema sin
la bandeja local 0079 aún permite sugerencias de tareo, sin fotos de bandeja.
La consulta admite hasta 367 días, 200 personas, 500 fotos y 12 miniaturas por
persona; el resultado informa truncamiento. Cambiar el periodo cancela una
consulta anterior y elimina resultados obsoletos.

## Validación y demo

46 pruebas backend pasaron: seis del nuevo contrato, captura retrospectiva y
ejecución existente. Nueve pruebas frontend pasaron y la compilación fue
correcta. Se verificó registro anterior sin horas/cantidades/sesiones nuevas,
reintento/conflicto de clave, versiones, correcciones, fechas inválidas,
evidencia compartida por dos PL sin doble tareo, permisos y foto ajena a
proceso rechazada. La compilación conserva la advertencia previa de bundles
grandes.

La demo en /production/local-demo usa SQLite desechable y Drive simulado.
Tiene dos PL de DEMO-0001 y permite cambiar el elemento. El recorrido real
guardó 28/09/2026, consultó Ana/Bruno, eligió Ana y confirmó su asignación; al
cambiar a PL Pasarela este permaneció sin fechas ni asignaciones. El recorrido
no inició una sesión ni alteró el 0/4. Tras el reinicio final queda el primer
elemento con inicio 28/09 y sugerencias disponibles, sin asignaciones todavía,
para repetir el flujo. El endpoint de datos de demo y su ruta HTML solo se
registran en el servidor de preview, nunca en app.py.

No se conectó Drive real, ni se habilitó la distribución de horas entre PL o
estructuras, ni la carga automática de cantidades del packing list.
