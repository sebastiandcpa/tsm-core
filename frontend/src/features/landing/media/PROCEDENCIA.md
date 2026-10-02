# Procedencia de los medios de la landing

La landing muestra tres fotografías conceptuales generadas con la herramienta
integrada de imágenes de Codex el 2026-09-24. No son fotografías de una planta
real, una OT concreta ni piezas certificadas. Los PNG originales se conservaron
en el directorio de imágenes generadas de Codex; los WebP de esta carpeta son
los archivos publicados. Los gráficos de planificación, cronograma y suministros
son HTML/CSS del proyecto para que sus textos sigan siendo legibles y accesibles.

| Archivo | Uso | Origen |
|---|---|---|
| `torre-ventada-ai.webp` | Portada, torre ventada conceptual | Imagen generada `exec-6aae0ac0-0418-49f7-a506-4fdd881a35e9.png` |
| `componentes-torre-ruta-ai.webp` | Sin uso desde el rediseño «Recorrido»; se conserva para reutilizarla | Imagen generada `exec-278bbf08-c14f-4669-a91d-a1aaae748da1.png` |
| `plancha-cuerpo-proceso-ai.webp` | Beneficio de seguimiento por componente | Imagen generada `exec-2149a58e-69ea-4057-a09f-bc4737f21dc9.png` |

Las variantes `torre-ventada-ai-480.webp`, `torre-ventada-ai-768.webp`,
`plancha-cuerpo-proceso-ai-640.webp` y `plancha-cuerpo-proceso-ai-960.webp`
son reducciones de esos mismos originales, sin alterar su composición,
comprimidas como WebP con calidad 82. El navegador elige según ancho y densidad
de pantalla; los originales siguen disponibles para escritorio de alta densidad.

La marca de la cabecera y del pie utiliza los PNG originales de la aplicación
(`frontend/src/assets/tsm-core-logo-light.png` y `tsm-core-logo-dark.png`).
Sólo cambia su color mediante CSS para integrarla con la paleta cobre de la
landing; no se altera su geometría. La pestaña del navegador usa el mismo
ícono que la aplicación en tsmcore.com.

## Prompts finales

**Torre ventada.** Fotografía editorial conceptual de una torre ventada de
celosía en un entorno industrial, con cables de viento y anclajes visibles,
proporciones plausibles y luz natural. Sin personas, marcas, texto, medidas ni
pretensión de representar la torre de 18 m de una OT específica.

**Componentes y ruta.** Fotografía editorial horizontal de una ruta de
fabricación de torre ventada en taller: ángulos de acero galvanizado, barras,
placa base, arriostres triangulares y módulos de celosía. Progresión visual
desde piezas hasta módulo, acero físicamente creíble, profundidad y luz lateral
natural. Sin personas, pantallas, números, marcas, señales ni cotas técnicas.

**Plancha y cuerpo plegado.** Fotografía editorial horizontal de planchas
estructurales A-36, una pieza plegada y un cuerpo poligonal de monopolo sobre
soportes de taller. Geometría de fabricación plausible, textura real del acero,
luz rasante cálida y composición diagonal. Sin operarios, texto, logos, pantallas,
medidas ni afirmaciones de certificación.

Las imágenes anteriores de chispas y componentes aún presentes en
`frontend/public/assets/` pertenecen a la versión anterior y no se cargan en
el cuerpo de la landing actual. La vista previa social sigue usando
`og-tsm-core.jpg` hasta su próxima actualización.
