# Nombres de asistencia · actualización 0087

Esta entrega muestra Oficina SAC, Oficina GROUP, Producción Telecom y
Producción Grating. Conserva los códigos de grupo existentes. La migración
cambia **solo** la empresa `TSMG SAC` a `TSM GROUP` en `attendance_people`;
no cambia nombres de personas, grupos asignados, contratos, marcaciones,
horas ni los snapshots de tareos aprobados.

## Windows, desde la raíz del repositorio actualizado

Con las dependencias del repositorio instaladas en `.venv` y la conexión
correcta configurada en `.env.local`, previsualiza el destino y número de filas:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Actualizar-Nombres-Asistencia.ps1
```

Para ejecutar:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Actualizar-Nombres-Asistencia.ps1 -Aplicar
```

También puedes abrir `Actualizar-Nombres-Asistencia.cmd`, que ejecuta la
actualización y deja el resultado visible. Los dos archivos deben permanecer
en la raíz del repositorio, junto a `backend` y `.venv`.

## Terminal Linux o contenedor ya configurado

Desde `backend` (en la imagen Docker la carpeta es `/app/backend`):

```sh
python scripts/update_attendance_company_names.py
python scripts/update_attendance_company_names.py --apply
```

El comando usa `DATABASE_URL` y, si existe, `MIGRATIONS_DATABASE_URL`.
Comprueba que ambas apuntan a la misma base, muestra el destino sin credenciales,
exige revisión 0086 o 0087 y ejecuta Alembic exclusivamente hasta
`20261004_0087`. Si ya está aplicada, no la repite. Revisa que el destino
mostrado corresponda a la base que quieres actualizar; disponer de este
archivo no significa que la migración ya se haya ejecutado en Azure.

La aplicación acepta ambos nombres durante la transición, por lo que se
puede publicar el código antes de que el dueño ejecute la migración.
En ese intervalo `/health` puede indicar `schema: behind` con estado `ok`.
