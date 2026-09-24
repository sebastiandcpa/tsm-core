---
version: 1
slug: "frontend-src-features-landing-landingpage-tsx"
primary_target: "frontend/src/features/landing/LandingPage.tsx"
related_targets: ["frontend/src/app/App.tsx","frontend/src/features/landing/landing.css","frontend/src/features/landing/media/PROCEDENCIA.md"]
---

Superficie pública de tsmcore.com, modo Persuade. Doble audiencia: empresas metalmecánicas que evalúan un MES, y el propio equipo que necesita entender qué es y qué abarca. El único acceso al sistema vive en la barra superior; la página no repite el botón más abajo.

Contenido permitido: definición de MES, el modelo funcional MESA de once funciones, las funciones de frontera con ERP, almacén y máquina, fotografías originales generadas para la página sin marcas de terceros y visuales abstractos generados con IA. Prohibido: clientes, métricas, cifras de cualquier tipo, testimonios, capturas con datos reales, y toda mención a Top Solution Metal. TSM significa Technology for Smart Manufacturing; el sistema no lleva nombre de empresa.

La landing usa un símbolo vectorial propio en verde y blanco junto al nombre TSM Core. El mismo símbolo identifica el login, la barra de la aplicación y el favicon; sobre superficies claras se apoya en una placa oscura para conservar el trazo blanco.

Regla estructural que no se negocia: **el alcance de la disciplina y la cobertura de este producto son dos columnas separadas.** La matriz enseña las diecisiete funciones completas y declara por cada una si TSM Core la opera, la cubre parcialmente o no la incluye. Ante la duda, el estado baja: almacén y calidad figuran como "No incluido" porque no existe modelo ni controlador propio en `backend/`, aunque haya vista en el frontend. Esa columna es lo único de la página que afirma algo sobre el producto y el dueño debe validarla.

Cero cifras, incluidas las que no llevan dígitos: una fila de siluetas encendidas y apagadas es un conteo y una tasa. Se eliminó por eso.

El pie cierra de forma concisa con el aviso de derechos: software propietario, acceso restringido y titularidad de la información operativa. Si existe una razón social registrada, debe sustituir a «TSM Core» como titular del copyright.

La procedencia de las imágenes creadas para la página se registra en `media/PROCEDENCIA.md`. Reemplazarlas por material del taller propio cuando exista.

## Direction contract

THESIS: El lenguaje material del taller a un lado y el mapa completo de la disciplina al otro. Rechaza la página de producto hecha de secciones con capturas de pantalla y testimonios.

OWN-WORLD: Negro, verde y blanco, fijado por el cliente. Campo #0A0C0B con placas #141816; blanco #FFFFFF lleva lo importante y es el fondo de la acción primaria; verde de cancha #00A651 en marcas y #12C462 cuando es texto. Archivo sostiene la lectura y los titulares; el wordmark usa Barlow Condensed para distinguir la identidad. Radios de 2 px, píldora en botones. Fotografía industrial original en hero y banda, sin marcas; dos visuales abstractos de IA usan metal oscuro y una ruta verde sin fingir capturas ni datos.

STORY: El visitante entiende qué abarca un MES, ve declarado qué cubre TSM Core hoy y qué no, y entra al sistema desde la barra superior.

FIRST VIEWPORT: Mitad izquierda, titular en versalitas a dos líneas con la segunda en lima, lede y dos acciones que llevan a las secciones. Mitad derecha, foto de esmerilado a sangre hasta el borde de la ventana, con velo hacia el fondo en su borde izquierdo.

FORM: Sala de control, índice 7 de mi lista de 7, seed 784b36a2.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
