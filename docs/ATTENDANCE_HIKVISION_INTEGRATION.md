# Control de asistencia — conexión con el terminal Hikvision DS-K1T342

**Estado: CURRENT.** Describe lo que existe en el código a partir de la
revisión de base de datos `20260922_0055`.

El módulo es **independiente del MES**. Una persona aquí sólo marca ingreso y
salida: no se relaciona con OT, procesos, asignaciones ni tareo. Tiene su
propio padrón porque marca asistencia gente de oficina que nunca imputa horas
a una orden de trabajo.

**No se guarda biometría.** La huella y el rostro se quedan en el terminal.
A TSM Core viaja sólo la marcación: quién, cuándo, en qué equipo y en qué
sentido.

---

## 1. Qué hay que hacer, en orden

0. Opcional pero recomendado: montar el laboratorio local (sección 2) y
   probar todo ahí antes de tocar producción.
1. Aplicar la migración `20260922_0055`.
2. Dar de alta el terminal y guardar el token que devuelve **una sola vez**.
3. Cargar el padrón: emparejar cada persona con su `employeeNo` del equipo.
4. Elegir una de las dos rutas de entrega (agente local o notificación HTTP).
5. Confirmar en la pantalla que el terminal aparece **Conectado**.

La sección **6** cubre la parte física: cableado, IP y en qué PC corre el
agente.

---

## 2. Laboratorio local

Para probar contra el terminal real sin tocar la base de producción. Levanta
un PostgreSQL desechable en Docker y corre TSM Core contra él.

**Qué lo aísla:** el archivo `.env.local` de la raíz del repositorio. `app.py`
lo carga con `override=True`, así que mientras exista, toda ejecución local
habla con el contenedor y **no puede alcanzar la base de producción**. Está
ignorado por git. Para volver a lo que dice `.env`, se renombra o se borra.

```
docker run -d --name tsm-core-lab ^
  -e POSTGRES_PASSWORD=tsmlab -e POSTGRES_USER=tsm -e POSTGRES_DB=tsm_core ^
  -p 5433:5432 postgres:16

cd backend
..\.venv\Scripts\python.exe -m flask db upgrade
..\.venv\Scripts\python.exe app.py
```

La aplicación queda en `http://127.0.0.1:5000`. El contenedor sobrevive a un
reinicio con `docker start tsm-core-lab`; para empezar de cero,
`docker rm -f tsm-core-lab` y repetir.

Verificado en este laboratorio: la cadena completa de migraciones corre sobre
PostgreSQL 16 y termina en `20260922_0055`, con las tres tablas, la llave
`uq_attendance_events_device_serial` y los dos permisos concedidos al
administrador del sistema.

---

## 3. Migración

```
cd backend
..\.venv\Scripts\python.exe -m flask db upgrade
```

Crea `attendance_devices`, `attendance_people` y `attendance_events`, y
reparte los permisos del módulo entre los cuatro roles que lo tocan:

| Rol | Ve | Padrón, turnos y feriados | Justifica jornadas | Terminales |
|---|---|---|---|---|
| Administrador del sistema | sí | sí | sí | sí |
| Recursos Humanos | sí | sí | sí | no |
| Administración | sí | no | no | no |
| Gerencia | sí | no | no | no |

Administración es la jefatura de RR. HH.: revisa el registro de horas, así que
no lo escribe. Los terminales quedan fuera de RR. HH. porque rotar mal el token
del agente deja marcaciones sin entregar, y eso es soporte, no personal.

Hasta que se aplique, la API responde `409 SCHEMA_REQUIRED` y la pantalla lo
dice con todas sus letras en vez de fallar.

---

## 4. Dar de alta el terminal

```
POST /api/v1/attendance/devices          (sesión con attendance.devices.manage)
{
  "name": "Puerta principal",
  "model": "DS-K1T342",
  "location": "Ingreso principal",
  "serial_number": "DS-K1T342-0001",
  "ip_address": "10.0.0.50"
}
```

Respuesta:

```json
{
  "data": { "id": 1, "name": "Puerta principal", "paired": true, "...": "..." },
  "ingest_token": "<token>"
}
```

En la puesta en marcha todavía no hay pantalla de administración, y pedir la
contraseña de una persona para una tarea de instalación es peor que abrir el
contexto de la aplicación. Para eso está el script equivalente, que no
necesita sesión:

```
cd backend
..\.venv\Scripts\python.exe scripts/register_attendance_device.py ^
    --name "Puerta principal" --model DS-K1T342EX-PE --ip 192.168.1.90

..\.venv\Scripts\python.exe scripts/register_attendance_device.py --list
..\.venv\Scripts\python.exe scripts/register_attendance_device.py --rotate 1
```

Imprime a qué base va a escribir y pide confirmación antes de tocar nada:
dar de alta un terminal en la base equivocada se descubre tarde y mal.

`ingest_token` **se muestra una sola vez**: la base guarda su hash, no el
token. Si se pierde, se reemite con
`POST /api/v1/attendance/devices/<id>/token`, lo que invalida el anterior.

---

## 5. Cargar el padrón

`hikvision_person_id` es el `employeeNo` del terminal — el número con el que
el equipo identifica a la persona en cada evento. **Sin él la marcación no se
puede atribuir a nadie**, y por eso una marcación de un empleado desconocido
se rechaza en vez de crear una persona inventada.

Alta individual:

```
POST /api/v1/attendance/people           (attendance.manage)
{
  "hikvision_person_id": "1001",
  "name": "APELLIDOS, Nombres",
  "document": "12345678",
  "attendance_group": "PRODUCTION",
  "position": "Operario soldador",
  "active": true
}
```

Carga o conciliación masiva (idempotente por `hikvision_person_id`):

```
POST /api/v1/attendance/people/sync      (attendance.manage o token del agente)
{ "people": [ { … }, { … } ] }
→ { "data": { "created": 12, "updated": 40, "total": 52 } }
```

`attendance_group` acepta `OFFICE_SAC`, `OFFICE_GROUP`, `PRODUCTION` o
`GRATING`. Es una agrupación de lectura del tablero: no es un rol del sistema
ni un centro de costo.

Nadie se borra nunca: una persona que deja la empresa se marca `active:false`
y conserva su historial de marcaciones.

### Desde el propio terminal, clasificando por descarte (lo más directo)

No hace falta ir a ninguna PC ni exportar nada. El equipo ya tiene la lista de
usuarios —número de empleado y nombre—, y el área ya está en TSM Core: el
directorio de **Personal de Producción** sabe quién es de GRATING y quién de
TELECOM. Quien no esté en ese directorio es de oficina, por descarte.

```
python attendance_hikvision_agent.py --sync-roster
python attendance_hikvision_agent.py --sync-roster --office-group OFFICE_GROUP
```

El agente lee `/ISAPI/AccessControl/UserInfo/Search` y entrega la lista; el
servidor deduce el área. Informa de dónde salió cada clasificación:

```
Padrón: 48 nueva(s), 0 actualizada(s).
  clasificadas por producción: 41
  a OFFICE_SAC por descarte: 7
```

El emparejamiento usa la misma normalización que `personal_produccion`
(`nombre_clave`: sin tildes, sin mayúsculas) y además **ignora el orden**, así
que «ARANA VEGA, Carlos» del terminal encuentra a «Carlos Arana Vega» del
directorio.

Las dos oficinas —SAC y GROUP— no se distinguen solas: el descarte manda todo
a la que indique `--office-group`, y las pocas que queden mal se corrigen con
un `PATCH /attendance/people/<id>`. Un grupo declarado explícitamente en la
carga siempre gana sobre la deducción.

> **Dónde queda la frontera.** Esto es una ayuda de importación, no una
> relación operativa: el directorio de producción se lee **una vez**, al
> cargar, y el área resultante se guarda en `attendance_people`. El tablero
> del día no consulta producción nunca. El módulo sigue siendo independiente
> del MES.

### Asignar el área desde la planilla

Cuando el directorio de producción no cubre a todo el mundo —administrativos,
despacho, vigilancia—, la distribución real está en la planilla.
`classify_attendance_roster.py` la aplica emparejando por nombre.

El archivo es un CSV de tres columnas, `grupo,area,nombre`; hay plantilla en
`roster_groups.example.csv`. El real (`roster_groups.csv`) queda fuera de git
porque lleva nombres de personas.

```
python classify_attendance_roster.py roster_groups.csv --dry-run
python classify_attendance_roster.py roster_groups.csv
```

Con `--direct` escribe en la base sin pasar por la API ni pedir usuario, que es
lo que hace falta durante la instalación:

```
python classify_attendance_roster.py roster_groups.csv --direct --dry-run
python classify_attendance_roster.py roster_groups.csv --direct
```

El emparejamiento tolera lo que la realidad trae: la planilla escribe
«APELLIDOS NOMBRES» y el terminal «Nombres Apellidos», la planilla recorta
(«CRISTOPHER GUI») y a veces sobra un segundo nombre que el terminal no
registró. La regla es que **todas** las palabras del nombre más corto aparezcan
en el más largo, que es lo que separa a dos hermanos con los mismos apellidos.
Si un nombre encaja con dos personas, se informa y no se toca a ninguna.

### Dar de baja a quien ya no trabaja

El terminal acumula usuarios: nadie los borra cuando alguien se va, y esa gente
queda en el tablero como «sin registro hoy» para siempre, tapando el caso que
sí importa —quien debía venir hoy y no vino.

```
python review_attendance_roster.py --roster roster_groups.csv
python review_attendance_roster.py --roster roster_groups.csv --apply
python review_attendance_roster.py --reactivate
```

Dos reglas gobiernan la propuesta:

- **Semanas sin marcar** (21 días por defecto, `--days`) es la señal de que
  alguien ya no está.
- **Estar en la planilla vigente manda sobre esa señal.** Quien trabaja pero no
  marca es un problema de cumplimiento, no una baja: darlo de baja lo borraría
  del tablero justo cuando hay que perseguirlo. `--roster` protege a quien
  figure ahí.

Sin `--apply` no escribe nada. La baja es `active = false`: conserva todo el
historial y sólo retira a la persona del día. Si vuelve, `--reactivate` la
revive.

### Desde iVMS-4200 (cuando el área no se pueda deducir)

El emparejamiento entre número de empleado y nombre **ya existe en iVMS-4200**,
que además agrupa a la gente en organizaciones. El puente es
`backend/scripts/load_attendance_roster.py`.

1. En iVMS-4200: **Persona → seleccionar la organización → Exportar →
   Información de persona**. Deja un Excel con `Person ID` y `Person Name`.
2. Ver qué entiende del archivo, sin escribir nada:

```
python load_attendance_roster.py padron.xlsx --dry-run
```

3. Cargarlo, traduciendo cada organización de iVMS a un grupo de TSM Core:

```
python load_attendance_roster.py padron.xlsx ^
    --map "Produccion=PRODUCTION" --map "Grating=GRATING" ^
    --map "Oficina SAC=OFFICE_SAC" --map "Oficina Group=OFFICE_GROUP"
```

Si exportas una organización por separado y el archivo no trae la columna, se
asigna el grupo a todo el archivo con `--default-group PRODUCTION`.

Reconoce los encabezados de iVMS en inglés y en español, se salta la fila de
título que el programa antepone, y toma `ID Number` como documento si está.
**A quien no pueda clasificar no lo toca**: lo informa con su número y su fila
para que decidas tú, en vez de meterlo en un grupo inventado.

Volver a correrlo es seguro: concilia por número de empleado.

---

## 6. Puesta en marcha en planta (red y cableado)

La duda habitual: «¿el marcador tiene que llegar al servidor?». **No.**

```
Terminal DS-K1T342  ──LAN──▶  PC de planta (agente)  ──▶  TSM Core
        (sin internet)              (el puente)          (local o Azure)
```

El terminal sólo tiene que ser alcanzable desde la PC que corre el agente.
Esa PC es la única que necesita llegar a TSM Core. Por eso el equipo no
necesita internet, ni IP pública, ni que nadie abra un puerto hacia afuera.

### Paso 1 · Dar red al terminal

Cable o Wi-Fi da igual para el agente: lo único que importa es que el equipo
tenga una IP de la red de la planta.

- **Cable (recomendado).** RJ45 del terminal al mismo switch o router que la
  PC. Es lo estable: una marcación perdida por Wi-Fi caído es una marcación
  perdida.
- **Wi-Fi.** Sólo si el modelo lo trae. Mira la etiqueta trasera: si el modelo
  completo lleva una **W** (`DS-K1T342DWX`, `DS-K1T342MFWX`…), tiene Wi-Fi; si
  no la lleva, es sólo cable. Se configura en el propio equipo, en
  **Configuración → Red → Wi-Fi**. Debe entrar a la **misma red** que la PC —
  si el router tiene «aislamiento de clientes» / *AP isolation* activo, la PC
  no lo verá aunque ambos estén en la misma Wi-Fi.

### Paso 2 · Averiguar la IP del terminal

> **Por qué «Online Device» de iVMS no lo encuentra desde WiFi.** Esa búsqueda
> —y SADP— usan **multicast**, que normalmente no cruza del segmento cableado
> al inalámbrico, o lo bloquea el router. El tráfico normal (`ping`, ISAPI, el
> agente) es **unicast** y sí cruza. Es decir: que el descubrimiento falle por
> WiFi **no** significa que el equipo sea inalcanzable. Sólo hay que averiguar
> la IP una vez por otro medio.

Cuatro caminos, del más cómodo al último recurso:

1. **El barrido de este repositorio**, que no usa multicast y por eso funciona
   desde WiFi:

   ```
   python find_attendance_terminal.py
   python find_attendance_terminal.py --user admin --password MiClave
   ```

   Deduce la subred de la PC, recorre las 254 direcciones abriendo conexiones
   normales y pregunta por ISAPI quién es cada quien. Sin credenciales ya
   reconoce al equipo por su respuesta `401`; con ellas informa además modelo y
   número de serie. Sólo lee: no cambia nada en ningún equipo.

2. **SADP o «Online Device» de iVMS-4200**, con la PC **conectada por cable**
   a la misma red. Es lo que usa todo el mundo, y falla justo por WiFi.

3. **En el propio equipo:** menú → **Configuración → Red → Cableada / Wi-Fi**.
   Requiere autenticarse como administrador en el terminal.

4. **En el router:** la lista de dispositivos conectados. El terminal aparece
   con su MAC; los prefijos de Hikvision son fáciles de reconocer.

Conviene **fijarle la IP** (estática en el equipo, o reserva por MAC en el
router). Si el DHCP se la cambia un lunes, el agente deja de encontrarlo.

> **Cuidado con los dos puertos.** El listado de iVMS muestra dos columnas:
> `Port` (8000) es el del **SDK**, el que usa iVMS-4200 para administrar el
> equipo. `HTTP Port` (80) es el de **ISAPI**, por el que habla el agente de
> TSM Core. Son cosas distintas: poner 8000 en `HIK_HOST` no funciona.
> Si el HTTP del equipo no fuera 80, se indica junto a la IP:
> `HIK_HOST=192.168.1.90:8081`.

### Paso 3 · Comprobar que la PC alcanza el terminal

Desde la PC de planta, en una consola:

```
ping 10.0.0.50
```

Si no responde, nada de lo demás va a funcionar: están en redes distintas, o
el router aísla clientes, o el cable no está.

Después, comprobar que ISAPI responde —es la interfaz por la que el agente
pregunta las marcaciones—:

```
curl -u admin:<clave> --digest http://10.0.0.50/ISAPI/System/deviceInfo
```

Debe devolver un XML con el modelo y el número de serie. Si responde `401`, la
clave está mal. Si no responde nada, revisa el paso anterior.

### Paso 4 · Cuenta del terminal para el agente

El agente entra con un usuario del equipo. Sirve `admin`, pero es preferible
crear uno **sólo de lectura** en **Configuración → Usuario** del terminal, o
desde iVMS-4200. El agente nunca escribe en el equipo: sólo consulta eventos.

### Paso 5 · Dónde corre el agente

Cualquier PC con Windows que esté encendida en horario de planta y que:

1. alcance al terminal (paso 3), y
2. alcance a TSM Core (`ping` o `curl` a la URL del servidor).

Si TSM Core corre en esa misma PC, `TSM_API_BASE=http://localhost:5000`.

Para que sobreviva a un reinicio: **Programador de tareas** de Windows →
tarea nueva → disparador «Al iniciar el equipo» → acción
`python attendance_hikvision_agent.py`, con «Ejecutar aunque el usuario no
haya iniciado sesión».

### Paso 5 bis · Si TSM Core corre en la nube

El agente **no puede correr en la nube**: el marcador vive dentro de la red de
la planta y ningún servidor externo entra ahí. Tiene que haber algo en planta
que haga de puente.

```
Marcador (LAN planta) ──▶ Agente (PC planta) ──▶ TSM Core (nube)
   no puede moverse          no puede moverse      24/7 aquí
```

Lo que **no** hace falta es que ese PC esté encendido todo el tiempo. El
terminal guarda las marcaciones internamente, así que un PC apagado de noche
no pierde nada: al arrancar, el agente recupera lo pendiente desde su cursor.
Lo que sí conviene es no dejarlo apagado días, y revisar la memoria de eventos
del modelo concreto antes de confiar en un hueco largo.

Si no hay ningún PC que pueda quedarse encendido, queda la **Ruta B** de la
sección 7: el propio terminal empuja a la URL pública. Pierde la recuperación
—un envío perdido se pierde— y exige que el equipo tenga salida a internet.

Las dos rutas pueden convivir: la ingesta es idempotente, así que el terminal
puede empujar en vivo y el agente pasar después a rellenar huecos sin duplicar
nada.

### Paso 6 · Orden de encendido

```
python attendance_hikvision_agent.py --check   # ¿me reconoce TSM Core?
python attendance_hikvision_agent.py --once    # ¿trae marcaciones?
python attendance_hikvision_agent.py           # dejarlo corriendo
```

Si `--once` trae eventos pero los rechaza con `PERSON_NOT_REGISTERED`, falta
cargar el padrón (sección 4). Registra a esa gente y vuelve a correr con
`--since`, que es seguro: la API deduplica.

---

## 7. Entrega de marcaciones

### Ruta A — agente local (recomendada)

`backend/scripts/attendance_hikvision_agent.py`. Corre en un PC de la planta
que alcanza al terminal y al servidor. Consulta ISAPI, mantiene un cursor y
entrega a la API.

Es la ruta preferible porque **recupera**: si el servidor estuvo caído una
hora, la siguiente pasada recupera esa hora. Una notificación perdida se
pierde para siempre.

```
set TSM_API_BASE=http://10.0.0.20:5000
set TSM_ATTENDANCE_TOKEN=<token del terminal>
set HIK_HOST=10.0.0.50
set HIK_USER=admin
set HIK_PASSWORD=<clave del terminal>

python attendance_hikvision_agent.py --check   # valida token y conexión
python attendance_hikvision_agent.py           # entrega cada 30 s
```

**Histórico.** El terminal guarda semanas de eventos. La primera vez hay que
traerlos: sin ellos el detalle de cada persona no tiene jornadas anteriores y
el padrón no se puede depurar, porque todo el mundo parece recién llegado.

```
python attendance_hikvision_agent.py --once --since 2026-08-22
```

Reenviar un rango ya traído es seguro: la API deduplica.

Sólo biblioteca estándar: se instala copiando el archivo, sin `pip`.
Para que sobreviva a un reinicio, regístralo como tarea programada de Windows
con el disparador «al iniciar el equipo».

### Ruta B — notificación HTTP del propio equipo

El terminal entrega solo, sin ningún PC de por medio. Sirve cuando el servidor
es alcanzable desde la red de la planta —o cuando está en internet y el equipo
tiene salida—. En la configuración del terminal: **Red → Servicio de red →
HTTP Listening** (según firmware, *Event Linkage* / *Notificación HTTP*).

El endpoint acepta el sobre JSON del equipo tal cual; no hace falta
transformarlo.

**Cómo viaja el token.** Esa pantalla del terminal no deja añadir cabeceras, y
por eso hay tres formas admitidas, de mejor a peor:

| Forma | Cuándo | Cómo |
|---|---|---|
| Cabecera propia | Si el firmware permite cabeceras | `X-TSM-Attendance-Token: <token>` |
| Basic | Si la pantalla pide usuario y contraseña | Usuario cualquiera, contraseña `<token>` (también sirve al revés) |
| Token en la URL | Si sólo pide dirección, puerto y ruta | `POST https://<servidor>/api/v1/attendance/events/hook/<token>` |

La tercera es el último recurso: **esa URL es el secreto**. Úsala sólo sobre
HTTPS —en claro queda escrita en los logs de cualquier proxy del camino— y
cámbiala reemitiendo el token del terminal.

**Lo que se pierde frente al agente:** la recuperación. Un envío que el equipo
no logre entregar —servidor caído, internet cortado— se pierde y nadie se
entera. El agente, en cambio, vuelve a pedir el rango.

### Las dos rutas a la vez

Es la combinación recomendada cuando no hay un PC que pueda quedarse
encendido: el terminal empuja en vivo por la Ruta B, y el agente corre cuando
haya un PC disponible y rellena lo que se haya perdido.

No duplica nada: la ingesta concilia por `UNIQUE(device_id, serialNo)`, así que
un evento que llegó por las dos vías se registra una sola vez y la segunda
entrega vuelve contada en `duplicated`.

### Formato aceptado

Las tres formas se admiten en el mismo endpoint:

```jsonc
// 1. Lote del agente
{ "events": [ … ] }

// 2. Evento ISAPI completo (notificación del terminal)
{
  "dateTime": "2026-09-22T07:12:03-05:00",
  "AccessControllerEvent": {
    "majorEventType": 5, "subEventType": 75,
    "employeeNoString": "1001", "serialNo": 5231,
    "attendanceStatus": "checkIn"
  }
}

// 3. Marcación ya normalizada
{
  "hikvision_person_id": "1001",
  "occurred_at": "2026-09-22T07:12:03-05:00",
  "hikvision_event_id": 5231,
  "event_type": "IN"
}
```

Respuesta:

```json
{ "data": { "accepted": 1, "duplicated": 0, "rejected": [], "events": [ … ] } }
```

Un cuerpo `{"events": []}` es un **latido**: confirma que el agente sigue
vivo aunque nadie haya marcado. Sin él, el tablero no podría distinguir un
equipo caído de una jornada tranquila.

---

## 8. Reglas que aplica el servidor

**Idempotencia.** `UNIQUE(device_id, hikvision_event_id)` es la llave natural
del terminal. Reenviar un rango ya entregado nunca duplica: los repetidos
vuelven contados en `duplicated`.

**Qué es una marcación.** Sólo entra al histórico un evento con
`majorEventType = 5` y un `subEventType` de autenticación concedida
(`1, 21, 38, 75, 76, 977` por defecto). Un rostro no reconocido o una tarjeta
ilegal no son asistencia. La lista se amplía sin tocar código con
`ATTENDANCE_GRANTED_SUBEVENTS=1,21,38,75,76,977`.

**Sentido de la marcación.** Si el equipo está en modo asistencia manda su
`attendanceStatus` (`checkIn`/`breakIn` → IN, `checkOut`/`breakOut` → OUT).
Si no lo está, el sentido se deduce por alternancia dentro de la jornada de la
persona: sin marcación previa es un ingreso; tras un ingreso, una salida. La
guarda `direction_inferred`: las deducidas se vuelven a leer por jornada al
consultarlas, las declaradas nunca se cambian. Es la misma regla con la que la
pantalla lee el estado de cada persona, así que tablero y terminal no pueden
discrepar.

**Hora.** El terminal marca en hora local. La API guarda UTC. Un evento con
desfase explícito se convierte; uno sin desfase se interpreta en hora de
planta (`PLANT_UTC_OFFSET_HOURS`, −5 por defecto).

**Jornada.** No corta a medianoche: la decide el horario de la persona
(`services/attendance_schedules.py`). La salida de madrugada de un turno que
cruza la medianoche —19:00 a 04:00— cierra la jornada del día en que entró, y
quien trabajó de corrido pasada la medianoche cierra la suya antes de su
siguiente ingreso programado.

**Persona desconocida.** Se rechaza con `PERSON_NOT_REGISTERED` y su
`employeeNo`. No se crea a nadie automáticamente: un padrón que se inventa
solo deja de ser un padrón. Registra a la persona y reenvía el rango —la
deduplicación hace que reenviar sea seguro:

```
python attendance_hikvision_agent.py --since 2026-09-22 --once
```

---

## 9. Jornal y horas suplementarias

La pantalla no muestra sólo permanencia: reparte el tiempo del turno entre
**jornal** y **horas suplementarias**. El cálculo vive en
`frontend/src/features/attendance/workday.ts`, con pruebas en
`workday.test.ts`.

Es **lectura de la puerta, no planilla**. El registro autoritativo de horas
sigue siendo el tareo, que dice qué hizo cada persona y contra qué OT. Aquí no
hay costo ni valorización por diseño.

### Horarios

| Grupo | Días | Horario | Refrigerio | Jornal |
|---|---|---|---|---|
| `PRODUCTION`, `GRATING` | Lun a sáb | 7:00 – 16:00 | 12:00 – 13:00 | 8 h |
| `OFFICE_SAC`, `OFFICE_GROUP` | Lun a vie | 8:30 – 18:30 | 12:00 – 13:00 | 9 h |

### Reglas

- El refrigerio no cuenta como trabajado, y se descuenta **sólo lo que caiga
  dentro de un tramo efectivamente presente**: si la persona marcó salida a
  las 12:00 y reingreso a las 13:00, el hueco ya está fuera y no se descuenta
  dos veces.
- Las horas suplementarias empiezan a la **hora de salida del horario** —16:00
  en planta, 18:30 en oficina—. Entrar tarde no genera H.S. antes de esa hora,
  sólo menos jornal.
- Un día sin horario programado —domingo, o sábado para oficina— no tiene
  jornal: todo lo trabajado es suplementario.
- Llegar antes de hora no infla el jornal: el exceso sobre el tope pasa a
  suplementario. Siempre se cumple `jornal + H.S. = tiempo trabajado`.
- Se marca **tardanza** a partir de `LATE_TOLERANCE_MINUTES` (5 min) sobre la
  hora de ingreso del horario.

### Ejemplos

| Grupo | Marcaciones | Jornal | H. S. |
|---|---|---|---|
| Planta | 7:00 → 16:00 | 8 h | — |
| Planta | 7:00 → 18:00 | 8 h | 2 h |
| Planta | 9:00 → 19:00 | 6 h | 3 h |
| Planta | domingo 7:00 → 12:00 | — | 5 h |
| Oficina | 8:30 → 18:30 | 9 h | — |
| Oficina | 8:30 → 20:00 | 9 h | 1 h 30 |

Cambiar un horario es cambiar `SCHEDULES` en `workday.ts`. Si mañana el
horario deja de ser el mismo para toda la planta y pasa a depender de la
persona, ese diccionario es lo que se muda a la base de datos.

---

## 10. Endpoints

| Método | Ruta | Quién |
|---|---|---|
| GET | `/api/v1/attendance/today` | `attendance.view` |
| GET | `/api/v1/attendance/people` | `attendance.view` |
| GET | `/api/v1/attendance/people/<id>/history?days=N` | `attendance.view` |
| GET | `/api/v1/attendance/report/holidays` | `attendance.view` |
| POST | `/api/v1/attendance/report/holidays` | `attendance.manage` |
| POST | `/api/v1/attendance/people` | `attendance.manage` |
| PATCH | `/api/v1/attendance/people/<id>` | `attendance.manage` |
| POST | `/api/v1/attendance/people/sync` | `attendance.manage` o token |
| PUT | `/api/v1/attendance/people/<id>/justifications/<día>` | `attendance.justify` |
| GET | `/api/v1/attendance/devices` | `attendance.devices.manage` |
| POST | `/api/v1/attendance/devices` | `attendance.devices.manage` |
| POST | `/api/v1/attendance/devices/<id>/token` | `attendance.devices.manage` |
| GET | `/api/v1/attendance/agent/session` | token del terminal |
| POST | `/api/v1/attendance/events` | token del terminal |
| POST | `/api/v1/attendance/events/hook/<token>` | el token va en la URL |

El token viaja en `X-TSM-Attendance-Token`, en `Authorization: Bearer` o en
`Authorization: Basic`. La ruta `/hook/<token>` lo lleva en la URL y existe
sólo para el terminal que no puede mandar cabeceras de ninguna forma: una URL
queda escrita en logs, en el historial y en los proxies del camino, así que
exige HTTPS y se descarta en cuanto el firmware permita una cabecera.

---

## 11. Diagnóstico

| Síntoma | Causa probable |
|---|---|
| `409 SCHEMA_REQUIRED` | Falta aplicar `20260922_0055`. |
| `401 DEVICE_TOKEN_INVALID` | Token equivocado, reemitido, o terminal inactivo. |
| Terminal aparece **Sin conexión** | El agente no reporta hace más de 3 min. |
| «Online Device» no lo encuentra por WiFi | Es el multicast de SADP, no la red. Usa `find_attendance_terminal.py`. |
| El agente no conecta al terminal | ¿Pusiste el puerto 8000 (SDK) en vez del 80 (ISAPI)? |
| El importador no reconoce una columna | Renombra el encabezado a `Person ID` / `Person Name` y reintenta con `--dry-run`. |
| «la organización X no está mapeada» | Falta un `--map "X=GRUPO"`, o usa `--default-group`. |
| `rejected: PERSON_NOT_REGISTERED` | Falta esa persona en el padrón. |
| Marcaciones con hora corrida | Reloj del terminal desajustado o `PLANT_UTC_OFFSET_HOURS` mal puesto. |
| Ingresos que deberían ser salidas | El equipo no está en modo asistencia y alguien marcó dos veces seguidas. Corrígelo en el equipo: la alternancia sólo puede seguir lo que el terminal entrega. |

---

## 12. Puesta en producción

Lo verificado en el laboratorio, y lo que hay que repetir contra la base real.

### Antes de tocar nada

- [ ] **Borrar o renombrar `.env.local`** en el servidor. Ese archivo apunta al
      PostgreSQL del contenedor y tiene prioridad sobre `.env`: si viaja al
      despliegue, la aplicación hablaría con una base que no existe.
- [ ] Confirmar a qué base apunta `DATABASE_URL` y tener **copia de seguridad
      verificada** antes de migrar.
- [ ] `frontend/dist` construido (`npm run build`).

### La migración

```
cd backend
..\.venv\Scripts\python.exe -m flask db upgrade
```

Comprobado en PostgreSQL 16: la cadena completa corre y termina en
`20260922_0055`. **Es reversible** —`flask db downgrade 20260920_0054` retira
las tres tablas y el permiso, y volver a subir deja el esquema idéntico—, así
que hay salida si algo sale mal. La bajada borra las marcaciones: es una
reversión de despliegue, no una operación de rutina.

### Puesta en marcha, en orden

```
1. POST /api/v1/attendance/devices     -> guardar el token (se muestra una vez)
2. agente --check                      -> confirma equipo, API y reloj
3. agente --sync-roster                -> trae el padrón del terminal
4. classify_attendance_roster.py       -> asigna las áreas desde la planilla
5. agente --once --since AAAA-MM-DD    -> trae el histórico
6. review_attendance_roster.py --roster ... --apply  -> depura el padrón
7. agente                              -> queda entregando cada 30 s
```

### Qué mirar el primer día

| Señal | Qué significa |
|---|---|
| Terminal **Conectado** en el tablero | El agente reporta; si pasa a «Sin conexión», dejó de correr |
| `[hora] ... se resta de cada marcacion` | El adelanto del reloj se está corrigiendo |
| `rejected: PERSON_NOT_REGISTERED` | Alguien marca y no está en el padrón: correr `--sync-roster` |
| `inactive_marked` con contenido | Alguien dado de baja volvió: `review --reactivate` |
| Horas de ingreso imposibles | Revisar el reloj del terminal antes que el código |

### Lo que este módulo nunca hace

No escribe en el terminal, no borra personas, no toca OT, procesos ni tareo, y
no calcula costo. Lee la puerta y publica lo que leyó.

---

## 13. Lo que todavía no existe

- Horarios por persona: hoy el horario se deduce del grupo de asistencia.
- Feriados y permisos: un feriado se ve hoy como un día trabajado en su
  totalidad como suplementario si alguien marca.
- Corrección administrativa de una marcación (`source = 'MANUAL'` ya está en
  el modelo; falta la pantalla).
- Descansos como tipo propio: `breakIn`/`breakOut` se pliegan hoy a IN/OUT.
- Exportación y reportes de asistencia.
- Pantalla de administración del padrón y de los terminales: hoy se hace por
  API con `attendance.manage`.
