/* Tipografía propia de la superficie pública, autohospedada como el resto del
   proyecto. Vive en este módulo y no en main.tsx a propósito: la landing viaja
   en su propio chunk, así que quien entra al MES no descarga ni un byte. */
import '@fontsource/manrope/latin-400.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/latin-600.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/barlow-condensed/latin-700.css'
import { useRef, type CSSProperties } from 'react'
import torreVentada from './media/torre-ventada-ai.webp'
import torreVentada480 from './media/torre-ventada-ai-480.webp'
import torreVentada768 from './media/torre-ventada-ai-768.webp'
import planchaCuerpo from './media/plancha-cuerpo-proceso-ai.webp'
import planchaCuerpo640 from './media/plancha-cuerpo-proceso-ai-640.webp'
import planchaCuerpo960 from './media/plancha-cuerpo-proceso-ai-960.webp'
import appLogoLight from '../../assets/tsm-core-logo-light.png'
import appLogoDark from '../../assets/tsm-core-logo-dark.png'
import { loginHref } from '../../shared/hosts'
import { useLandingMotion } from './useLandingMotion'
import { LandingPhoto } from './LandingPhoto'
import './landing.css'

/**
 * Entrada pública de tsmcore.com.
 *
 * Tiene dos lectores a la vez: una empresa que evalúa si necesita un MES, y el
 * propio equipo que necesita entender qué es. Por eso la página enseña el
 * alcance completo de la disciplina y no sólo los módulos de este sistema.
 *
 * De ahí sale la regla que gobierna todo lo de abajo: **el alcance de un MES y
 * la cobertura de TSM Core son dos columnas distintas y nunca se mezclan.**
 * Enseñar las once funciones del modelo MESA es educar; presentarlas como si
 * este sistema ya las tuviera todas sería prometer módulos que no existen.
 *
 * No hay ninguna cifra en esta página. Ni una. No existe ningún número que se
 * pueda mostrar aquí sin inventarlo, y una métrica inventada en la puerta de
 * entrada envenena todo lo que el producto afirme después. Eso incluye las
 * formas que *parecen* no ser cifras: una fila de diez siluetas con ocho
 * encendidas es un conteo y una tasa de asistencia, aunque no lleve dígitos.
 *
 * Las fotografías y visuales son creaciones para esta landing. Su procedencia
 * y límites de representación están en `media/PROCEDENCIA.md`.
 *
 * La página se recorre como el trabajo que describe: al bajar, «Cómo funciona»
 * queda fija mientras una OT de ejemplo se arma por etapas (componentes,
 * procesos, registros). Esa OT es un esquema y lo dice en pantalla; sus filas
 * son tipos de pieza de una torre ventada, no datos de una orden real. El
 * movimiento vive en `useLandingMotion.ts` y corre siempre.
 */

/**
 * Cobertura declarada de cada función.
 *
 * `full` = el sistema lo opera hoy. `partial` = existe pero no cubre la
 * función completa. `none` = no está construido. Esta columna es lo único de
 * la página que afirma algo sobre el producto, así que se mantiene conservadora
 * a propósito: ante la duda, baja el estado en vez de subirlo.
 *
 * Los estados de abajo se contrastaron contra `backend/models/` y
 * `backend/controllers/`. Almacén sí tiene `MovimientoAlmacen`, pero la
 * cobertura visible no acredita la función completa de inventario y reservas;
 * calidad no tiene modelo propio. Ambos quedan conservadoramente en `none`.
 */
type Coverage = 'full' | 'partial' | 'none'

const COVERAGE_LABEL: Record<Coverage, string> = {
  full: 'Operativo',
  partial: 'Parcial',
  none: 'No incluido',
}

type Capability = { name: string; text: string; coverage: Coverage }

/** Las once funciones del modelo funcional MESA para un MES. */
const MESA_FUNCTIONS: Capability[] = [
  {
    name: 'Asignación y estado de recursos',
    text: 'Qué personas, puestos y herramientas están disponibles, a qué trabajo están asignados y en qué estado se encuentran.',
    coverage: 'partial',
  },
  {
    name: 'Programación detallada',
    text: 'Ordenar y secuenciar el trabajo a nivel de operación, respetando capacidad real, prioridades y tiempos de preparación.',
    coverage: 'partial',
  },
  {
    name: 'Despacho de unidades de producción',
    text: 'Liberar el trabajo a planta y reasignarlo cuando algo cambia: la orden, el componente o el turno.',
    coverage: 'full',
  },
  {
    name: 'Control de documentos',
    text: 'Planos, instrucciones, certificados y registros vigentes junto a la orden que los necesita, en su versión correcta.',
    coverage: 'partial',
  },
  {
    name: 'Recolección de datos',
    text: 'Capturar lo que ocurre —inicios, avances, paradas, marcaciones— en el momento en que ocurre y no al cierre.',
    coverage: 'full',
  },
  {
    name: 'Gestión de mano de obra',
    text: 'Quién participó, en qué proceso y durante cuánto tiempo, con los registros vinculados a la orden.',
    coverage: 'partial',
  },
  {
    name: 'Gestión de calidad',
    text: 'Inspecciones, no conformidades, reprocesos y liberaciones atadas a la pieza concreta que las originó.',
    coverage: 'none',
  },
  {
    name: 'Gestión de procesos',
    text: 'La ruta que sigue cada componente, sus etapas y las reglas que deciden cuándo puede avanzar a la siguiente.',
    coverage: 'full',
  },
  {
    name: 'Gestión de mantenimiento',
    text: 'Mantenimiento preventivo y correctivo de equipos, con su historial y su efecto sobre la disponibilidad de planta.',
    coverage: 'none',
  },
  {
    name: 'Trazabilidad y genealogía',
    text: 'La historia completa de una pieza: de qué material salió, por qué procesos pasó, quién la tocó y cuándo.',
    coverage: 'partial',
  },
  {
    name: 'Análisis de desempeño',
    text: 'Comparar lo planificado con lo ejecutado —tiempos, avance, eficiencia— sobre datos registrados, no estimados.',
    coverage: 'partial',
  },
]

/** Funciones de frontera: el MES las toca, pero las comparte con ERP y WMS. */
const ADJACENT_FUNCTIONS: Capability[] = [
  {
    name: 'Almacén e inventario',
    text: 'Existencias, ubicaciones, reservas para una orden y consumo real de material contra lo previsto.',
    coverage: 'none',
  },
  {
    name: 'Requerimientos operativos',
    text: 'Qué hace falta para ejecutar la orden, quién lo pidió, en qué estado va y qué bloquea la producción.',
    coverage: 'partial',
  },
  {
    name: 'Logística y despacho',
    text: 'Preparación, embalaje, packing list y salida de la mercancía hacia el cliente o la siguiente planta.',
    coverage: 'partial',
  },
  {
    name: 'Planeamiento de producción',
    text: 'El plan maestro y la carga por periodo. Nace en el ERP y baja al MES convertido en trabajo ejecutable.',
    coverage: 'partial',
  },
  {
    name: 'Integración con ERP',
    text: 'Intercambio de órdenes, materiales y resultados con el sistema administrativo, sin recapturar nada a mano.',
    coverage: 'none',
  },
  {
    name: 'Captura directa de máquina',
    text: 'Leer contadores, estados y paradas desde el equipo mismo en lugar de depender de que alguien los registre.',
    coverage: 'none',
  },
]

/* El año del aviso de derechos se toma del reloj del visitante. Es lo
   correcto para un aviso que no debe envejecer solo, y no hay nada que
   proteger en exponerlo. */
const YEAR = new Date().getFullYear()

const SECTIONS = [
  { id: 'flujo', label: 'Cómo funciona' },
  { id: 'beneficios', label: 'Beneficios' },
  { id: 'capacidades', label: 'Qué opera hoy' },
  { id: 'alcance', label: 'Mapa MES' },
] as const

const ROUTE = ['Orden', 'Componentes', 'Procesos', 'Registros'] as const

const FLOW_STEPS = [
  { title: 'Orden de trabajo', text: 'Identifica el trabajo y concentra su estado.' },
  { title: 'Packing List', text: 'Desglosa los componentes que forman parte de la orden.' },
  { title: 'Ruta de procesos', text: 'Relaciona cada componente con las etapas de fabricación.' },
  { title: 'Seguimiento', text: 'Consulta avance, registros e incidencias en su contexto.' },
] as const

/**
 * Filas de la OT de ejemplo. Son tipos de pieza de una torre ventada con una
 * ruta plausible; `done` sólo decide qué proceso se pinta como registrado en
 * el último paso. No hay cantidades, fechas ni porcentajes: el esquema enseña
 * la estructura, no un avance.
 */
const OT_SKETCH: { name: string; processes: { name: string; done: boolean }[] }[] = [
  { name: 'Ángulos y barras', processes: [{ name: 'Corte', done: true }, { name: 'Armado', done: true }, { name: 'Soldadura', done: false }] },
  { name: 'Placa base', processes: [{ name: 'Corte', done: true }, { name: 'Soldadura', done: true }] },
  { name: 'Arriostres', processes: [{ name: 'Corte', done: true }, { name: 'Armado', done: false }] },
  { name: 'Módulo de celosía', processes: [{ name: 'Armado', done: false }, { name: 'Soldadura', done: false }, { name: 'Verificación', done: false }] },
]

type IconName = 'record' | 'check' | 'warning' | 'camera'

const OT_RECORDS: { icon: IconName; text: string }[] = [
  { icon: 'check', text: 'Avance registrado en el proceso' },
  { icon: 'warning', text: 'Incidencia vinculada al componente' },
  { icon: 'camera', text: 'Evidencia fotográfica en la OT' },
]

const CAPABILITIES = [
  { name: 'Orden y Packing List', text: 'Catálogo, vista por OT y estructura de componentes y procesos para consultar el trabajo en su contexto.' },
  { name: 'Ejecución por proceso', text: 'Asignaciones, sesiones, avance e incidencias según permisos y flujos disponibles.' },
  { name: 'Seguimiento operativo', text: 'Vistas de producción, panel de supervisión y alertas a partir de registros existentes.' },
  { name: 'Abastecimiento por OT', text: 'Consulta y actualización del estado de suministros operativos, sin sustituir un sistema de inventario.' },
  { name: 'Evidencia fotográfica', text: 'Consulta y generación de reportes por OT cuando la integración de archivos está configurada.' },
] as const

const MATERIALS = ['Planchas estructurales', 'Ángulos y barras', 'Pernería y arandelas', 'Cables y herrajes'] as const

const ICON_PATHS: Record<IconName, string> = {
  record: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  check: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM8 12.5l2.5 2.5L16 9.5',
  warning: 'M12 3l9 16H3zM12 10v4M12 17v.5',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z',
}

function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

/** Variables CSS en línea: el orden de entrada de cada elemento. */
function order(vars: Record<string, number>): CSSProperties {
  const style: Record<string, number> = {}
  for (const [key, value] of Object.entries(vars)) style[`--${key}`] = value
  return style as CSSProperties
}

function CapabilityRow({ capability, index }: { capability: Capability; index: number }) {
  return (
    <div className="landing__matrix-row" role="row" data-reveal="right" style={order({ d: index % 6 })}>
      <div className="landing__matrix-name" role="rowheader">{capability.name}</div>
      <p className="landing__matrix-text" role="cell">{capability.text}</p>
      <span className="landing__coverage" data-state={capability.coverage} role="cell">
        <span className="landing__coverage-prefix">En TSM Core: </span>
        {COVERAGE_LABEL[capability.coverage]}
      </span>
    </div>
  )
}

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null)
  useLandingMotion(rootRef)

  return (
    <div className="landing" ref={rootRef}>
      <a className="landing__skip" href="#inicio">Saltar al contenido</a>
      <header className="landing__masthead">
        <div className="landing__shell landing__masthead-inner">
          <a className="landing__brand" href="#inicio" aria-label="TSM Core · Volver al inicio">
            <img src={appLogoLight} alt="" width="88" height="78" />
          </a>
          <nav className="landing__masthead-nav" aria-label="Secciones" data-spy-nav>
            {SECTIONS.map((section) => (
              <a href={`#${section.id}`} key={section.id}>
                {section.label}
              </a>
            ))}
            <span className="landing__nav-ink" data-spy-ink aria-hidden="true" />
          </nav>
          <a className="landing__action landing__action--primary" href={loginHref()}>
            Ingresar
          </a>
        </div>
        <span className="landing__progress" aria-hidden="true" />
      </header>

      <nav className="landing__shell landing__anchors" aria-label="Secciones" data-spy-nav>
        {SECTIONS.map((section) => (
          <a href={`#${section.id}`} key={section.id}>
            {section.label}
          </a>
        ))}
      </nav>

      <main id="inicio" tabIndex={-1}>
        <section className="landing__hero" aria-labelledby="landing-headline">
          <div className="landing__shell landing__hero-grid">
            <div className="landing__hero-copy">
              <p className="landing__eyebrow">MES para fabricación metalmecánica</p>
              <h1 className="landing__headline" id="landing-headline">
                <span className="landing__headline-line"><span>La planta avanza.</span></span>
                <span className="landing__headline-line"><span><em>La orden debe contarlo.</em></span></span>
              </h1>
              <div className="landing__route" aria-label="El recorrido de una orden en TSM Core">
                {ROUTE.map((label, index) => <span key={label} style={order({ i: index })}>{label}</span>)}
              </div>
              <p className="landing__lede">
                TSM Core une la orden de trabajo, el Packing List y los procesos de fabricación.
                Así, el avance puede consultarse con el componente y el registro que lo explican.
              </p>
              <div className="landing__hero-actions">
                <a className="landing__action landing__action--primary landing__action--lg" href="#flujo">
                  Ver cómo funciona <span className="landing__arrow" aria-hidden="true">→</span>
                </a>
                <a className="landing__action landing__action--ghost landing__action--lg" href="#capacidades">
                  Qué opera hoy
                </a>
              </div>
            </div>
            <figure className="landing__hero-visual" data-scrub>
              <LandingPhoto
                src={torreVentada}
                srcSet={`${torreVentada480} 480w, ${torreVentada768} 768w, ${torreVentada} 1024w`}
                sizes="(max-width: 740px) calc(100vw - 32px), (max-width: 860px) calc(100vw - 64px), (max-width: 1280px) 43vw, 548px"
                alt="Referencia visual de una torre ventada de celosía con cables de viento anclados."
                loading="eager"
                decoding="async"
                fetchPriority="high"
                width="1024"
                height="1536"
              />
              <span className="landing__pin landing__pin--top" data-reveal="right" style={order({ d: 9 })} aria-hidden="true">
                <small>Componente</small>Módulo de celosía
              </span>
              <span className="landing__pin landing__pin--mid" data-reveal="right" style={order({ d: 12 })} aria-hidden="true">
                <small>Proceso</small>Soldadura
              </span>
              <figcaption>Torre ventada · visual conceptual</figcaption>
            </figure>
          </div>
        </section>

        <section className="landing__section landing__section--intro" id="que-es" aria-labelledby="landing-que-es">
          <div className="landing__shell">
            <div className="landing__heading-row">
              <h2 className="landing__section-title" id="landing-que-es" data-reveal="up">El plan dice qué fabricar. La planta necesita saber qué pasó.</h2>
              <div className="landing__prose-stack">
                <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>Un MES conecta la planificación con la ejecución. Conserva la relación entre orden, componente, proceso y registro para que el seguimiento parta del trabajo documentado.</p>
                <p className="landing__prose" data-reveal="right" style={order({ d: 2 })}>TSM Core ocupa esa capa para operaciones metalmecánicas. La orden sigue siendo la referencia común cuando el trabajo cambia de puesto, proceso o responsable.</p>
              </div>
            </div>
            <div className="landing__bridge" aria-label="Relación entre planificación y ejecución">
              <div className="landing__bridge-side" data-reveal="left">
                <span className="landing__bridge-label">Planificación</span>
                <h3>El trabajo previsto</h3>
                <p>Orden, componentes y ruta de procesos.</p>
                <span className="landing__bridge-wire" aria-hidden="true"><i /></span>
              </div>
              <div className="landing__bridge-core" data-reveal="zoom" style={order({ d: 3 })}>
                <strong>MES</strong>
                <span>Conecta el plan con el registro</span>
              </div>
              <div className="landing__bridge-side" data-reveal="right" style={order({ d: 1 })}>
                <span className="landing__bridge-label">Planta</span>
                <h3>El trabajo registrado</h3>
                <p>Avance, incidencias y evidencia en contexto.</p>
                <span className="landing__bridge-wire" aria-hidden="true"><i /></span>
              </div>
            </div>
          </div>
        </section>

        <section className="landing__story" id="flujo" aria-labelledby="landing-flujo" data-scrub="pin" data-story>
          <div className="landing__story-stick">
            <div className="landing__shell landing__story-grid">
              <div className="landing__story-copy">
                <p className="landing__eyebrow">Cómo funciona</p>
                <h2 className="landing__section-title" id="landing-flujo">De la OT al registro de ejecución.</h2>
                <ol className="landing__steps">
                  {FLOW_STEPS.map((step) => (
                    <li key={step.title} data-step>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                    </li>
                  ))}
                </ol>
                <div className="landing__step-dots" aria-hidden="true">
                  {FLOW_STEPS.map((step) => <i key={step.title} data-step-dot />)}
                </div>
              </div>
              <figure className="landing__ot">
                <div className="landing__ot-card" role="img" aria-label="Esquema conceptual de una orden de trabajo: componentes del Packing List, sus procesos y los registros vinculados.">
                  <div className="landing__ot-top">
                    <span className="landing__ot-badge">OT</span>
                    <span className="landing__ot-lines"><i className="landing__skeleton" /><i className="landing__skeleton" /></span>
                    <span className="landing__ot-state">Estado de la orden</span>
                  </div>
                  <div className="landing__ot-fields">
                    {['Cliente', 'Descripción', 'Sede'].map((label) => (
                      <div key={label}><span>{label}</span><i className="landing__skeleton" /></div>
                    ))}
                  </div>
                  <div className="landing__ot-list">
                    <span className="landing__ot-label">Packing List</span>
                    {OT_SKETCH.map((row, i) => (
                      <div className="landing__ot-row" key={row.name} style={order({ i })}>
                        <b>{row.name}</b>
                        <span className="landing__ot-chips">
                          {row.processes.map((process, j) => (
                            <span className={process.done ? 'landing__ot-chip landing__ot-chip--done' : 'landing__ot-chip'} key={process.name} style={order({ i, j })}>{process.name}</span>
                          ))}
                        </span>
                        <Icon name="record" className="landing__ot-record" />
                      </div>
                    ))}
                  </div>
                  <div className="landing__ot-log">
                    {OT_RECORDS.map((record, i) => (
                      <div key={record.text} style={order({ i })}><Icon name={record.icon} />{record.text}</div>
                    ))}
                  </div>
                </div>
                <figcaption>Esquema conceptual. No representa una OT real.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="landing__section landing__section--benefits" id="beneficios" aria-labelledby="landing-beneficios">
          <div className="landing__shell">
            <div className="landing__heading-row">
              <h2 className="landing__section-title" id="landing-beneficios" data-reveal="up">Una estructura se fabrica por partes. Su seguimiento también.</h2>
              <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>Un cuerpo plegado y una torre ventada exigen materiales, piezas y procesos distintos. Las imágenes muestran esos trabajos como referencia; el beneficio del MES es mantener su avance vinculado a la OT.</p>
            </div>
            <div className="landing__benefit-row">
              <div className="landing__benefit-image" data-scrub>
                <LandingPhoto src={planchaCuerpo} srcSet={`${planchaCuerpo640} 640w, ${planchaCuerpo960} 960w, ${planchaCuerpo} 1672w`} sizes="(max-width: 740px) calc(100vw - 32px), (max-width: 1280px) 55vw, 700px" alt="Planchas estructurales, pieza plegada y cuerpo poligonal de monopolo en un taller metalmecánico; referencia conceptual." loading="lazy" decoding="async" width="1672" height="941" />
              </div>
              <div className="landing__benefit-copy" data-reveal="right" style={order({ d: 3 })}>
                <h3>Del plano al cuerpo plegado, cada etapa importa.</h3>
                <p>Una OT deja de ser solo un estado general. El seguimiento por componente y proceso permite situar el avance de piezas como las de un monopolo sin perder la relación con el trabajo completo.</p>
                <span>Visibilidad por componente</span>
              </div>
            </div>
            <div className="landing__benefit-row landing__benefit-row--reverse">
              <div className="landing__benefit-copy" data-reveal="left">
                <h3>El suministro también pertenece a una orden.</h3>
                <p>Pernería y herrajes pueden condicionar el trabajo de una torre ventada. TSM Core permite consultar el estado operativo de suministros vinculados a la OT, sin presentarlo como inventario formal.</p>
                <span>Abastecimiento con contexto</span>
              </div>
              <div className="landing__materials" aria-label="Familias de suministros de una torre ventada">
                <span>Requerimiento de una OT</span>
                {MATERIALS.map((material, index) => (
                  <strong key={material} data-reveal="right" style={order({ d: index + 1 })}>{material}</strong>
                ))}
              </div>
            </div>
            <p className="landing__visual-note">Las fotos representan componentes metalmecánicos de forma conceptual; no muestran una OT específica ni una conexión certificada.</p>
          </div>
        </section>

        <section className="landing__section landing__section--capabilities" id="capacidades" aria-labelledby="landing-capacidades">
          <div className="landing__shell">
            <div className="landing__heading-row">
              <h2 className="landing__section-title" id="landing-capacidades" data-reveal="up">Lo que TSM Core opera hoy.</h2>
              <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>La cobertura actual se concentra en la orden y su ejecución. Estas funciones son el punto de partida real del producto.</p>
            </div>
            <div className="landing__capability-list">
              {CAPABILITIES.map((capability, index) => (
                <article key={capability.name} data-reveal="right" style={order({ d: index })}>
                  <h3>{capability.name}</h3>
                  <p>{capability.text}</p>
                  <span className="landing__arrow" aria-hidden="true">→</span>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing__section landing__section--scope" id="alcance" aria-labelledby="landing-alcance">
          <div className="landing__shell">
            <div className="landing__heading-row">
              <h2 className="landing__section-title" id="landing-alcance" data-reveal="up">El mapa completo del MES. Y nuestra cobertura real.</h2>
              <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>La disciplina abarca más que la ejecución por OT. Este mapa separa lo que resuelve cada función de lo que TSM Core incluye hoy.</p>
            </div>
            <div className="landing__scope-key" aria-label="Estados de cobertura"><span data-state="full">Operativo</span><span data-state="partial">Parcial</span><span data-state="none">No incluido</span></div>
            <details className="landing__scope-details">
              <summary>Explorar las funciones del MES y la cobertura de TSM Core <span aria-hidden="true">↗</span></summary>
              <div className="landing__matrix" role="table" aria-label="Funciones de un MES y cobertura de TSM Core">
                <div className="landing__matrix-head" role="row">
                  <span role="columnheader">Función</span>
                  <span role="columnheader">Qué resuelve</span>
                  <span role="columnheader">En TSM Core</span>
                </div>
                <div className="landing__matrix-group" role="rowgroup" aria-label="Modelo funcional MESA">
                  <span className="landing__matrix-group-title">Modelo funcional MESA</span>
                  {MESA_FUNCTIONS.map((capability, index) => <CapabilityRow capability={capability} index={index} key={capability.name} />)}
                </div>
                <div className="landing__matrix-group" role="rowgroup" aria-label="Frontera con ERP, almacén y máquina">
                  <span className="landing__matrix-group-title">Frontera con ERP, almacén y máquina</span>
                  {ADJACENT_FUNCTIONS.map((capability, index) => <CapabilityRow capability={capability} index={index} key={capability.name} />)}
                </div>
              </div>
            </details>
          </div>
        </section>

        <section className="landing__closing" aria-labelledby="landing-cierre">
          <div className="landing__shell landing__closing-inner">
            <h2 id="landing-cierre">
              <span data-reveal="right">Menos reconstruir el pasado.</span>
              <span data-reveal="right" style={order({ d: 2 })}>Más claridad para la siguiente decisión.</span>
            </h2>
            <div className="landing__closing-copy" data-reveal="up" style={order({ d: 3 })}>
              <p>El registro útil es el que conserva su relación con la orden, el componente y el proceso. Ese es el trabajo que TSM Core ayuda a seguir.</p>
              <a className="landing__action landing__action--light landing__action--lg" href="#flujo">Recorrer el flujo <span className="landing__arrow" aria-hidden="true">→</span></a>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing__footer">
        <div className="landing__shell landing__footer-main">
          <div className="landing__footer-identity">
            <a className="landing__footer-logo" href="#inicio" aria-label="TSM Core · Volver al inicio">
              <img src={appLogoDark} alt="" width="100" height="89" />
            </a>
            <p>Technology for Smart Manufacturing.</p>
            <strong>Fabricación conectada a su orden de trabajo.</strong>
          </div>
          <nav className="landing__footer-nav" aria-label="Navegación del pie">
            <span>Explorar</span>
            {SECTIONS.map((section) => (
              <a href={`#${section.id}`} key={section.id}>{section.label}</a>
            ))}
          </nav>
          <div className="landing__footer-access">
            <span>Aplicación</span>
            <p>Acceso para el personal autorizado de la operación.</p>
            <a href={loginHref()}>Ingresar a TSM Core <span aria-hidden="true">↗</span></a>
          </div>
        </div>
        <div className="landing__shell landing__footer-bottom">
          <span>© {YEAR} TSM Core.</span>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
