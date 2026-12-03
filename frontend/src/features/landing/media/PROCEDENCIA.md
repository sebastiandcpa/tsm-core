# Procedencia de los medios de la landing

Las fotografías son de [Unsplash](https://unsplash.com) y se usan bajo la
[licencia de Unsplash](https://unsplash.com/license): uso comercial libre, sin
obligación de atribución. Se eligieron sólo fotos marcadas como gratuitas
(filtro `license=free`), no las de Unsplash+. La página no muestra créditos
visibles; este archivo deja el registro.

No son fotografías de una planta, una OT, un cliente ni un trabajador reales
de TSM Core. Las ventanas de la aplicación que acompañan a las fotos son
HTML/CSS del proyecto y llevan el rótulo «Datos de ejemplo».

Cada archivo es un recorte y reducción del original de Unsplash (descargado a
1200 px de ancho, o 900 px en los dos marcados), comprimido como WebP con
`ffmpeg` (libwebp, calidad 52–72) y sin metadatos. La foto de la portada va
bajo una capa azul casi opaca, por eso admite la calidad más baja.

| Archivo | Uso | Foto de Unsplash |
|---|---|---|
| `portada-soldadura-1200.webp`, `-720.webp` | Fondo de la portada | `photo-1455165814004-1126a7199f9b` |
| `revisa-avance-128.webp` | «Saber cuánto le falta a cada OT» | `photo-1709803857195-dbd9eb6dc4bf` |
| `tablet-planta-128.webp` | «Dejar el Excel de avance» | `photo-1669101602104-bfa264a17cce` |
| `operario-planta-128.webp` | «Controlar asistencia y horas» | `photo-1598299803204-b73796f43289` |
| `oficina-informe-128.webp` | «Entregar el informe sin armarlo a mano» | `photo-1741707039100-f18c73b78f83` |
| `esmerilado-viga-860.webp`, `-520.webp` | Por qué · Hecho para metalmecánica | `photo-1598302936625-6075fbd98dd7` |
| `torre-celosia-860.webp`, `-520.webp` | Por qué · La OT como raíz | `photo-1655596479414-db3f787b31c4` |
| `pernos-acero-860.webp`, `-520.webp` | Por qué · Trazabilidad completa | `photo-1564226591723-659ff3852b2a` |
| `modulo-ordenes-480.webp`, `mini-soldadura-160.webp` | Módulo Órdenes y producción; miniatura del comparador | `photo-1504328345606-18bbc8c9d7d1` |
| `modulo-planeamiento-480.webp` | Módulo Planeamiento (900 px) | `photo-1633526543814-9718c8922b7a` |
| `modulo-almacen-480.webp`, `mini-barras-160.webp` | Módulo Requerimientos y almacén; miniatura | `photo-1763926062529-1edf8664c366` |
| `modulo-personal-480.webp` | Módulo Personal y tareo | `photo-1622612063021-116cc3407145` |
| `modulo-fotografias-480.webp`, `mini-chispas-160.webp` | Módulo Fotografías de planta; miniatura | `photo-1564182998523-6923112e7d6b` |
| `modulo-informes-480.webp` | Módulo Informes y trazabilidad (900 px) | `photo-1785140629289-907350b7e3bb` |

La dirección de cada foto es `https://unsplash.com/photos/<id sin «photo-»>`
o, para el archivo, `https://images.unsplash.com/<id>`.

`emblema-104.webp` es el emblema de la marca (`src/assets/tsm-core-logo-dark.png`)
reducido a 104 px con transparencia para la cabecera, el pie y las ventanas
de ejemplo: el PNG original pesa 147 KB y aquí se muestra a 52 px como máximo.

Las imágenes de la versión anterior que siguen en `frontend/public/assets/`
(`hero-acero-chispas-ai-*.webp`, `og-tsm-core.jpg`) no se cargan en esta
landing; `og-tsm-core.jpg` sigue siendo la vista previa para redes sociales.
