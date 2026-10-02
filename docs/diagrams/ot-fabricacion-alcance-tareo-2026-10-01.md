# Flujo de OT, Alcance y tareo independiente del Packing List

Actualización acordada el 1 de octubre de 2026. Implementada en la rama local; requiere migraciones hasta 0082 en la base destino. Las flechas punteadas aportan contexto y evidencia, no requisitos obligatorios para registrar fabricación.

```mermaid
flowchart TD
  I([Inicio]) --> C[Crear OT: manual o PDF revisado]
  C --> V{¿Datos válidos?}
  V -- No --> C
  V -- Sí --> G[Guardar OT: inicio de fabricación opcional]
  G --> A[Definir y confirmar Alcance: cantidades, estructuras, tipos y sites]
  G --> T[Cargar tareo: persona, OT/proceso y horas u horario]
  A -. estructuras opcionales; no requiere PL .-> T
  G --> P[Crear PL del lote: avance independiente]
  A -. contexto para vincular; no obligatorio .-> E
  P --> L{¿Vincular Alcance?}
  L -- Sí --> E[Elegir estructuras: mostrar Sub-OT, tipo y site]
  L -- No --> R
  E --> R[Preparar PL y ruta: filas, cantidades y kg/área; ruta OT al 100%]
  R --> Q{¿PL y ruta correctos?}
  Q -- No --> R
  Q -- Sí --> K[Confirmar PL; repetir por lote]
  T --> TV{¿Tareo válido?}
  TV -- No --> T
  TV -- Sí --> TG[Guardar horas una sola vez; tramo con estructuras y PL opcionales]
  TG -. personas y contexto del trabajo .-> F
  K --> F[Registrar avance por lote y proceso: cantidades del día]
  F --> FV{¿Cantidad y precedencia correctas?}
  FV -- No --> F
  FV -- Sí --> FG[Guardar avance una vez; no repetir por trabajador]
  PH[Tomar o subir fotos: captura y personas] --> PM{¿Tramos únicos y misma OT/proceso?}
  TG -. cruce por horario; estructuras/PL si conocidos .-> PM
  PM -- No --> PR[Pendiente o revisar; corregir solo datos equivocados]
  PR --> PM
  PM -- Sí --> PD[Destino identificado; estructura común incluso sin PL]
  PD --> PE[Revisar y enviar/publicar fotos]
  PE -. evidencia; no suma cantidades .-> F
  FG --> FIN{¿100% OT y cada componente; avance calculable; sin sesiones abiertas/pausadas?}
  FIN -- No --> COR[Completar/corregir trabajo y cerrar sesiones]
  COR --> F
  FIN -- Sí --> MAN[Acción autorizada: terminar fabricación]
  MAN --> DONE([Fabricación terminada: OT abierta; fabricación/tareo bloqueados])
  DONE --> CLOSE[Acción autorizada posterior: cerrar OT]
  CLOSE --> END([OT cerrada])
```

Reglas que acompañan el flujo:

- Tareo sin PL ni ruta: OT/proceso sigue siendo un destino válido. Una estructura elegida muestra Sub-OT, tipo y site; el site no se elige como sustituto de la identidad física.
- Alcance y PL son opcionales en el tareo. Los vínculos físicos se declaran con horarios; las horas agregadas sin horarios no identifican el proceso a la hora de una foto.
- Trabajo conjunto: un tramo de 3 horas en dos estructuras conserva 3 horas totales. Un reparto posterior no duplica horas ni inventa el reparto de costos.
- Fotos antes o después del tareo; una coincidencia propone el destino y la revisión/envío siguen separados. No se requiere volver a cargar la foto al completar el tareo.
- Las fotos pueden identificar un conjunto de estructuras solo si todos los participantes declaran ese mismo conjunto. Sin identificación común se conserva el destino general OT/proceso.
- PL sin vínculo continúa a preparación. Seleccionar un PL junto a estructuras requiere que cubra todas las seleccionadas. Añadir cobertura a un PL después no lo asigna automáticamente al tareo histórico.
- Ruta manual por OT y avance por lote: un mástil puede estar en pintado mientras el otro está en galvanizado. Rutas independientes por lote no forman parte de este cambio.
- Antes de terminar fabricación se corrigen trabajos, se cierran sesiones y se revisa el tareo. No se añadieron fotos ni tareo como nuevas compuertas obligatorias de cierre.
