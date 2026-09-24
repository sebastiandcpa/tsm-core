# Por qué no hay `mobile.png`

Chrome headless en esta máquina **no respeta `--window-size=375`**: compone la
página a un ancho mayor y recorta la captura a 375 px. El resultado parece un
desbordamiento del titular que en el dispositivo real no existe.

Una revisión anterior reportó exactamente ese falso positivo a partir de una
captura así. La evidencia válida de móvil es la medición en navegador con
emulación de dispositivo por CDP, a 375x812:

- `document.scrollWidth > clientWidth` → false
- elementos con `scrollWidth > clientWidth` (glifos recortados dentro de su
  caja) → ninguno
- elementos cuyo borde derecho pasa del ancho del viewport → ninguno
- contraste mínimo medido → 7.48:1
- el documento desplaza en `html`, no dentro de `body`

No repongas este archivo con una captura headless sin verificar antes que el
ancho de composición sea de verdad 375 px.

# Las fotos salen en negro en las capturas headless

`desktop.png`, `user-1302.png` y `motion-after.png` muestran los contenedores
de fotografía vacíos. No es un defecto de la página: el tiempo virtual de
Chrome headless no espera a que las imágenes terminen de decodificar, y las
diferidas ni siquiera se disparan.

Comprobado en navegador real: las cuatro imágenes devuelven `complete: true`
con su `naturalWidth` correcto (1500, 900, 1200 y 900 px), y se ven en las
capturas del panel. Juzga la fotografía en el navegador, no en estos PNG.
