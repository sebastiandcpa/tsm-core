# Despacho manual de OT

Decisión del propietario, 14 de octubre de 2026: Producción Oficina y el
administrador del sistema registran el día real de despacho. Calidad,
planeamiento y almacén son bases futuras y no autorizan ni bloquean este acto.

## Lectura

`GET /api/v1/orders/{id}/dispatch` exige `ot.view` y devuelve:

```json
{
  "data": {
    "version": 3,
    "dispatch": {
      "fecha_despacho": "2026-10-01",
      "modo_registro": "SIN_PACKING_LIST",
      "registrado_por": "Nombre del responsable"
    },
    "ready_to_dispatch": true,
    "blocking_reason": null,
    "packing_lists": 0,
    "pending_components": 0,
    "modo_registro": "SIN_PACKING_LIST",
    "can_record": true
  }
}
```

`dispatch` es null mientras nadie registre el día manualmente. La preparación
se calcula contra el alcance activo actual; no convierte una declaración
histórica en prueba de fabricación. La fecha del listado y detalle de OT
conserva el contrato `fechas.fecha_despacho_real`: el día manual tiene prioridad;
sin declaración se mantiene la fuente anterior de procesos de despacho completos.

## Registro y corrección

`PUT /api/v1/orders/{id}/dispatch` exige `ot.dispatch`:

```json
{
  "expected_version": 3,
  "fecha_despacho": "2026-10-01",
  "motivo": "Fecha contrastada con la guía de salida"
}
```

El permiso se asigna únicamente a `produccion_oficina` y
`administrador_sistema`, usando el catálogo y la migración 0095. No se concede
por tener un rol de logística, calidad, planeamiento o almacén.

- Fecha real ISO `YYYY-MM-DD`, hasta el día actual de planta. Las fechas futuras
  corresponden a `ot_planificacion.plan_despacho`, no a un hecho ocurrido.
- Si hay PL activos, cada componente de fabricación debe completar todos sus
  procesos físicos aplicables. Un porcentaje redondeado a 100 no alcanza, ni
  se ignoran componentes sin kg o PL secundarios. Un PL vacío requiere completar
  su alcance antes del despacho.
- Liberación/calidad, despacho, almacén y planeamiento no se utilizan como
  condiciones adicionales de fabricación. No se exige cambiar antes el estado
  de la OT a COMPLETADA.
- Sin PL activos, el modo `SIN_PACKING_LIST` admite el dato histórico declarado
  sin crear avances, sesiones ni fechas de fabricación.
- Si hay un término real de fabricación registrado, el despacho no puede
  precederlo. Una fecha desconocida permanece desconocida.
- OT archivada, inexistente o cancelada: se rechaza. Una OT histórica ya cerrada
  puede completar este dato si cumple las reglas anteriores.
- La primera declaración aumenta la versión de la OT y escribe auditoría en
  la misma transacción. Repetir el mismo día devuelve `replayed: true`, sin
  duplicar historia. Dos días distintos desde la misma versión compiten: uno
  gana y el otro recibe 409.
- Corregir un día registrado exige versión vigente y motivo. La auditoría
  conserva fecha anterior, nueva, actor, instante y motivo.

Una respuesta 200 contiene `data.version`, `data.replayed` y `data.dispatch`.
Los errores conservan `{error: {code, message}}`: 400 entrada inválida/fecha,
401 sesión, 403 permiso, 404 OT, 409 versión o fabricación incompleta, 503 esquema,
500 fallo de escritura con rollback completo. El registro no cierra la OT,
no actualiza cantidades y no constituye un embarque parcial ni un Kardex.

## Esquema y activación

`20261014_0095_manual_order_dispatch.py` crea el satélite `ot_despacho`, su índice
por día y el permiso. No rellena fechas, modifica OT ni deduce historia. La
sonda de listo exige 0095. El downgrade se niega a descartar declaraciones
existentes. La migración sobre datos reales requiere revisión y aprobación.

Las fechas se muestran mediante los consumidores existentes de listado y
detalle. Este trabajo entrega el comando de backend y su contrato; no añade un
formulario nuevo al frontend que está trabajando por separado.
