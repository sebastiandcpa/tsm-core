## Información general de la empresa

Top Solution Metal S.A.C. es una empresa peruana constituida como sociedad anónima cerrada. Según los datos facilitados para este trabajo, su RUC es 20608985167 y comenzó actividades el 19 de enero de 2022. Su dirección legal se encuentra en la urbanización San Remo, segunda etapa, San Martín de Porres, Lima. Entre sus actividades declaradas figuran la fabricación de productos metálicos para uso estructural y la venta minorista de artículos de ferretería.

En el documento de la empresa se observa que un pedido pasa por varias áreas antes de convertirse en un producto terminado. Comercial prepara la cotización y, cuando el cliente la aprueba, crea la orden de trabajo (OT). Después intervienen Ingeniería, Logística, Producción y otras áreas. Este trabajo se concentra en la primera parte: la coordinación de Comercial con el cliente, desde la solicitud de una cotización hasta la aceptación que permite iniciar una OT.

La elección de este proceso responde a una razón económica. Si una solicitud se atiende a tiempo, se cotiza con costos claros y se sigue hasta obtener una respuesta, hay más posibilidades de concretar una venta rentable. La propuesta no supone que la empresa ya tenga el sistema planteado ni que sus ventas hayan aumentado; explica cómo podría comprobarse ese resultado.

## 1. Lista de procesos

Para entender dónde se ubica Comercial, se organizaron las actividades mostradas en el material entregado de la siguiente manera:

- **Procesos de dirección:** decisiones de Gerencia General y aprobación de órdenes o requerimientos que requieren su conformidad.
- **Procesos principales:** atención comercial y cotización; aprobación del cliente y creación de la OT; elaboración de planos y requerimiento de materiales; abastecimiento; fabricación; y entrega del producto.
- **Procesos de apoyo:** elaboración y revisión de presupuestos, compras y servicios, control de almacén, administración y finanzas.

El proceso elegido es **atención comercial y cierre de la venta**. Comercial necesita conocer qué solicita el cliente, preparar una propuesta con su presupuesto, enviarla, coordinar la respuesta y registrar la aceptación. La fuente entregada describe expresamente la cotización, la aprobación y la generación de la OT. El registro de la solicitud y el seguimiento posterior se incorporan en esta propuesta porque son importantes para no perder oportunidades; no se afirma que hoy no se realicen.

## 2. Mapa de procesos

[DIAGRAMA MAPA]

El mapa ubica al cliente al inicio y al final. Su necesidad ingresa por Comercial. Si acepta la propuesta, se genera una OT que pasa a Ingeniería y continúa hacia abastecimiento, fabricación y entrega. Costos, Logística, Almacén y Administración apoyan ese recorrido. Gerencia interviene en las decisiones que requieren aprobación. Así se aprecia que Comercial no funciona de manera aislada: consigue el pedido y las demás áreas hacen posible cumplir lo ofrecido.

## 3. Flujograma As-Is

El flujo actual presentado por la empresa empieza con el envío de cotizaciones. Cada cotización se sustenta en un presupuesto que considera materiales, mano de obra y servicios. Si el cliente aprueba, Comercial genera la OT mediante una macro y consigna los alcances de fabricación. El modelo de OT del anexo incluye, entre otros datos, cliente, número de presupuesto, cantidad, descripción del suministro, fechas y subórdenes.

Con la OT creada, Ingeniería elabora los planos y la relación de materiales. Logística tramita las compras; Producción solicita los servicios que necesita para fabricar. Estas últimas actividades se muestran solo para indicar a dónde llega la información comercial, pues la mejora estudiada se centra en Comercial.

[DIAGRAMA ASIS]

El PDF no describe cómo se recibe la primera solicitud del cliente, dónde se guardan las distintas versiones de una cotización o cómo se registra un contacto cuando el cliente demora en responder. Por ese motivo, el flujograma representa únicamente el tramo documentado y deja la respuesta distinta a la aprobación como un punto sin detalle en la fuente.

## 4. Realidad problemática

El punto débil que se analiza es la **trazabilidad de una oportunidad comercial**. Los documentos permiten seguir el pedido desde la cotización aprobada hacia la OT, pero no muestran un registro único de la solicitud, de los cambios negociados ni de los contactos pendientes con el cliente. Esto no demuestra que Comercial deje de hacer seguimiento; muestra que esa parte no queda visible en el flujo proporcionado.

Para una empresa que fabrica a pedido, esa falta de visibilidad puede tener consecuencias concretas. Si una cotización queda pendiente y nadie tiene una fecha clara para volver a contactar al cliente, la respuesta puede demorarse. Si se modifica el alcance y se consulta una versión anterior, podría prepararse una OT con datos distintos a los aceptados. Y si Comercial desconoce un avance confirmado por planta, le será más difícil responder consultas del comprador. En los tres casos se afecta la posibilidad de vender, conservar el margen o lograr una compra posterior.

Antes de afirmar que el sistema aumentó los ingresos, la empresa tendría que medir su situación inicial. Bastaría registrar durante un periodo comparable cuántas solicitudes recibe, cuántas cotizaciones envía, cuántas son aceptadas, cuánto tarda en responder y cuántas quedan sin próximo contacto. También conviene separar el valor de las ventas adjudicadas del dinero efectivamente facturado o cobrado.

## 5. Solución propuesta

Se propone un **sistema de apoyo para el área Comercial** que reúna en una misma vista las oportunidades, cotizaciones y respuestas de los clientes. Este sistema sería independiente de TSM Core, que se utiliza para información operativa de las órdenes de trabajo. Ambos podrían relacionarse mediante el número de OT y el estado de producción, sin duplicar el control de fabricación.

El sistema empezaría con una ficha por solicitud: cliente, contacto, producto o trabajo requerido, cantidad, fecha solicitada y responsable comercial. Al preparar la cotización se registrarían los costos estimados de materiales, mano de obra y servicios, junto con el precio ofrecido. Si el cliente pide un cambio, se crea una nueva versión y se conserva la anterior. Después del envío, Comercial anota la fecha del siguiente contacto. Cuando el cliente acepta, se guarda la evidencia de su respuesta y se vincula exactamente con la versión aprobada antes de generar o registrar la OT.

La pantalla principal mostraría qué cotizaciones esperan respuesta y cuáles requieren atención ese día. También permitiría consultar los hitos de la OT confirmados por el área operativa para informar al cliente sin suponer avances. Se plantea que el responsable comercial pueda ver sus resultados por periodo: cotizaciones emitidas, aceptadas y valor de pedidos ganados.

La relación con las ventas es directa: responder antes permite participar en más oportunidades; dar seguimiento ayuda a recuperar propuestas pendientes; conservar las versiones evita errores al cerrar el pedido; y revisar el costo antes de enviar la oferta ayuda a proteger el margen. El indicador principal sería la **tasa de aceptación**, calculada como cotizaciones aceptadas entre cotizaciones enviadas. Junto a ella deben revisarse el importe adjudicado, el tiempo para cotizar y el margen estimado. Una mejora real se demostraría comparando estos datos antes y después de usar el sistema, en periodos equivalentes.

## 6. Flujograma To-Be

El proceso propuesto empieza cuando Comercial registra el requerimiento del cliente. Si faltan datos para presupuestar, solicita la información necesaria. Luego prepara la cotización con apoyo de Costos y revisa que el precio cubra el margen definido por la empresa. La propuesta se envía con una fecha de seguimiento.

Si el cliente pide cambios, se elabora una nueva versión. Si no responde, el sistema recuerda el siguiente contacto. Si rechaza la oferta, se registra el motivo para analizarlo después. Si acepta, Comercial conserva la evidencia, identifica la versión aprobada y genera o relaciona la OT. Ingeniería y Producción reciben el alcance correcto. Durante la ejecución, Comercial consulta los avances que esas áreas hayan confirmado y comunica al cliente lo que corresponda.

[DIAGRAMA TOBE]

La mejora principal del nuevo recorrido es que cada oportunidad tiene un responsable y una siguiente acción. Además, la aceptación queda unida a la cotización concreta que dio origen a la OT.

## 7. Prototipos

Los siguientes prototipos representan pantallas que podrían diseñarse para el sistema comercial. Son propuestas de interfaz, no capturas de un programa existente.

### Tablero de oportunidades

[PROTOTIPO TABLERO]

En la parte superior se verían las solicitudes nuevas, cotizaciones pendientes y ventas aceptadas del periodo. Debajo aparecería la lista de clientes que requieren una llamada o respuesta, ordenada por fecha de seguimiento. Cada fila mostraría el responsable, el monto cotizado y la próxima acción. Su utilidad es ayudar a Comercial a decidir a quién atender primero.

### Cotización

[PROTOTIPO COTIZACION]

La pantalla reuniría los datos del cliente, el trabajo solicitado, las partidas del presupuesto, el precio ofrecido y la vigencia de la propuesta. También mostraría el número de versión y un espacio para registrar observaciones. Así, al negociar un cambio, no se reemplaza la oferta ya enviada y se puede identificar qué precio aceptó el cliente.

### Seguimiento y orden de trabajo

[PROTOTIPO SEGUIMIENTO]

Esta vista mostraría los contactos realizados, la próxima comunicación y la respuesta del cliente. Cuando exista una aceptación, permitiría abrir la evidencia y ver la OT relacionada. Más adelante mostraría solo los hitos de producción confirmados por el área responsable. Esto facilita responder consultas y mantener la relación con el cliente después de cerrar la venta.

## 8. Historias de usuario

Las historias expresan las necesidades principales de quienes usarían la propuesta:

1. **Como responsable comercial, quiero registrar cada solicitud con sus datos básicos y un encargado para poder atenderla sin que se pierda entre mensajes o archivos.** La solicitud debe quedar identificada por cliente, trabajo requerido y fecha de registro.
2. **Como responsable comercial, quiero ver mis cotizaciones pendientes y la fecha del siguiente contacto para saber a qué cliente debo llamar.** Las tareas vencidas deben aparecer primero.
3. **Como encargado de presupuestos, quiero desglosar materiales, mano de obra y servicios para calcular el costo estimado de la oferta.** El total debe actualizarse cuando se modifique una partida.
4. **Como responsable comercial, quiero guardar una nueva versión cuando el cliente solicite cambios para conservar lo que se le ofreció anteriormente.** Cada versión debe tener número, fecha y precio.
5. **Como responsable comercial, quiero registrar qué versión aceptó el cliente y adjuntar su confirmación para crear la OT con el alcance correcto.** No se debe activar la OT si la aceptación no está vinculada a una versión.
6. **Como responsable de Ingeniería, quiero consultar el alcance aprobado en la OT para empezar el trabajo con la información acordada.** La OT debe indicar la cotización de origen.
7. **Como responsable comercial, quiero consultar los avances confirmados de la OT para responder al cliente con información actualizada.** La pantalla debe indicar la fecha del último avance recibido.
8. **Como gerente, quiero revisar cuántas ofertas se aceptan y qué valor representan para evaluar si el proceso comercial está generando más ventas.** El reporte debe distinguir pedidos ganados de facturación o cobro.

## 9. Modelo de base de datos

La base de datos propuesta registra la información comercial hasta la aceptación del cliente y conserva una referencia a la OT. El detalle de fabricación corresponde al sistema operativo, por lo que aquí solo se consulta el número de orden y algunos hitos confirmados.

[DIAGRAMA ER]

Las entidades principales son las siguientes:

- **Cliente:** RUC, razón social y datos de contacto generales.
- **Contacto:** nombre, teléfono y correo de la persona con la que se coordina; pertenece a un cliente.
- **Usuario:** personal que registra solicitudes, cotiza o hace seguimiento.
- **Oportunidad:** necesidad del cliente, cantidad, fecha requerida, etapa y responsable. Un cliente puede tener varias oportunidades.
- **Seguimiento:** llamadas, correos o reuniones relacionados con una oportunidad, con fecha, resultado y próximo contacto.
- **Cotización:** versión de la oferta, fecha, vigencia, precio total, costo estimado y estado. Una oportunidad puede tener varias versiones.
- **Detalle de cotización:** partidas de materiales, mano de obra y servicios con cantidad y valores unitarios.
- **Aceptación:** fecha, medio y referencia al documento o mensaje con el que el cliente confirma una versión de la cotización.
- **Referencia de OT:** número de la orden que nace de una aceptación. Permite relacionar el proceso comercial con el operativo sin guardar dos órdenes independientes.
- **Hito de OT:** avance confirmado por el área operativa, con su fecha y origen, que Comercial puede consultar para informar al cliente.

Cada registro tendría un identificador propio. La cotización conservaría todas sus versiones y la aceptación señalaría una sola versión concreta. Una aceptación no debería generar dos OTs. Estas reglas son importantes porque el sistema debe proteger la información que dio origen a la venta, además de ayudar a conseguirla.

## Conclusión

La mejora se centra en el trabajo de Comercial porque allí una consulta del cliente puede convertirse en una venta. El material de la empresa muestra cómo una cotización aprobada pasa a una OT, pero deja poco detalle sobre la gestión previa de la oportunidad y su seguimiento. El sistema propuesto organiza esas actividades y conecta la oferta aceptada con el inicio de fabricación. Su aporte económico se tendría que comprobar con datos de cotizaciones, aceptaciones, importes adjudicados y márgenes, sin presentar como resultado real una mejora que todavía no ha sido medida.

## Fuentes utilizadas

- Top Solution Metal & Top Solution Metal Group. *Proceso de creación de la OT e inicio de trabajos en planta*, documento y anexos facilitados para este trabajo.
- Flujograma de procesos para la generación de OTs y requisiciones de compras y servicios de Top Solution Metal S.A.C., imagen facilitada para este trabajo.
- Datos generales de Top Solution Metal S.A.C. facilitados en la consigna.
