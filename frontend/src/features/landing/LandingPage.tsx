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
 * alcance general de la disciplina, sin publicar el inventario de módulos,
 * sus estados de implementación ni las integraciones de este sistema.
 * Las funciones del modelo MESA se explican como referencia de un MES,
 * sin atribuir su implementación a TSM Core.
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

type Capability = { name: string; text: string }

/** Las once funciones del modelo funcional MESA para un MES. */
const MESA_FUNCTIONS: Capability[] = [
  {
    name: 'Asignación y estado de recursos',
    text: 'Consultar la disponibilidad de personas, equipos y herramientas, y asignarlos a las operaciones de producción.',
  },
  {
    name: 'Programación detallada',
    text: 'Organizar la secuencia de operaciones según prioridades, capacidad disponible y tiempos de preparación.',
  },
  {
    name: 'Despacho de unidades de producción',
    text: 'Distribuir las órdenes y operaciones que debe ejecutar el equipo de planta.',
  },
  {
    name: 'Control de documentos',
    text: 'Mantener disponibles los planos, instrucciones y documentos vigentes que necesita cada operación.',
  },
  {
    name: 'Recolección de datos',
    text: 'Registrar inicios, avances, pausas y otros eventos durante la ejecución del trabajo.',
  },
  {
    name: 'Gestión de mano de obra',
    text: 'Relacionar el personal, sus actividades y el tiempo de trabajo con las operaciones de producción.',
  },
  {
    name: 'Gestión de calidad',
    text: 'Gestionar inspecciones, no conformidades, reprocesos y aprobaciones por pieza o lote.',
  },
  {
    name: 'Gestión de procesos',
    text: 'Definir las etapas de fabricación y controlar la ejecución de cada componente en su ruta de procesos.',
  },
  {
    name: 'Gestión de mantenimiento',
    text: 'Programar y registrar el mantenimiento de equipos para gestionar su disponibilidad en planta.',
  },
  {
    name: 'Trazabilidad y genealogía',
    text: 'Relacionar materiales, procesos, responsables y fechas para consultar el historial de fabricación de una pieza.',
  },
  {
    name: 'Análisis de desempeño',
    text: 'Evaluar el avance, los tiempos y la eficiencia a partir de los datos de producción registrados.',
  },
]

/** Funciones de frontera: el MES las toca, pero las comparte con ERP y WMS. */
const ADJACENT_FUNCTIONS: Capability[] = [
  {
    name: 'Almacén e inventario',
    text: 'Controlar existencias, ubicaciones, reservas y consumo de materiales por orden.',
  },
  {
    name: 'Requerimientos operativos',
    text: 'Gestionar las solicitudes de materiales y servicios necesarios para ejecutar el trabajo.',
  },
  {
    name: 'Logística y despacho',
    text: 'Coordinar la preparación, el embalaje y la salida de productos hacia el cliente o la siguiente planta.',
  },
  {
    name: 'Planeamiento de producción',
    text: 'Definir el plan de producción y la carga de trabajo por periodo para orientar la ejecución en planta.',
  },
  {
    name: 'Integración con ERP',
    text: 'Intercambiar órdenes, materiales y resultados de producción con el sistema de gestión empresarial.',
  },
  {
    name: 'Captura directa de máquina',
    text: 'Recibir automáticamente datos de equipos, como cantidades producidas, estados y paradas.',
  },
]

/* El año del aviso de derechos se toma del reloj del visitante. Es lo
   correcto para un aviso que no debe envejecer solo, y no hay nada que
   proteger en exponerlo. */
const YEAR = new Date().getFullYear()

const SECTIONS = [
  { id: 'flujo', label: 'Cómo funciona' },
  { id: 'beneficios', label: 'Beneficios' },
  { id: 'capacidades', label: 'Gestión de producción' },
  { id: 'alcance', label: 'Mapa MES' },
] as const

const ROUTE = ['Orden', 'Componentes', 'Procesos', 'Registros'] as const

const FLOW_STEPS = [
  { title: 'Orden de trabajo', text: 'Registra el trabajo a realizar, el cliente y las fechas de la orden.' },
  { title: 'Packing List', text: 'Organiza la lista de componentes y cantidades que se deben fabricar.' },
  { title: 'Ruta de procesos', text: 'Define las etapas de fabricación y asigna personal a cada proceso.' },
  { title: 'Seguimiento', text: 'Registra cantidades producidas e incidencias, y consulta el avance por componente.' },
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
  { name: 'Organización del trabajo', text: 'Una visión compartida del trabajo ayuda a coordinar las prioridades y las etapas de fabricación.' },
  { name: 'Continuidad de la operación', text: 'El seguimiento de la ejecución permite reconocer avances y atender situaciones que requieren coordinación.' },
  { name: 'Coordinación del equipo', text: 'La comunicación entre oficina y planta facilita el trabajo conjunto durante la producción.' },
  { name: 'Visibilidad de la producción', text: 'La información de producción ayuda a comprender el progreso del trabajo y orientar las siguientes acciones.' },
  { name: 'Necesidades de abastecimiento', text: 'La coordinación de materiales y suministros acompaña la preparación y la ejecución del trabajo.' },
  { name: 'Información para decidir', text: 'Los registros de fabricación aportan contexto para revisar lo ocurrido y tomar decisiones sobre la operación.' },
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
                <span className="landing__headline-line"><span>Gestión y control</span></span>
                <span className="landing__headline-line"><span><em>de producción.</em></span></span>
              </h1>
              <div className="landing__route" aria-label="El recorrido de una orden en TSM Core">
                {ROUTE.map((label, index) => <span key={label} style={order({ i: index })}>{label}</span>)}
              </div>
              <p className="landing__lede">
                TSM Core es un MES que centraliza órdenes de trabajo, procesos, personal y suministros.
                Supervisa el avance de fabricación por componente y reúne los registros de tu operación en un mismo sistema.
              </p>
              <div className="landing__hero-actions">
                <a className="landing__action landing__action--primary landing__action--lg" href="#flujo">
                  Ver cómo funciona <span className="landing__arrow" aria-hidden="true">→</span>
                </a>
                <a className="landing__action landing__action--ghost landing__action--lg" href="#capacidades">
                  Explorar la gestión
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
              <h2 className="landing__section-title" id="landing-que-es" data-reveal="up">Un MES para gestionar la ejecución en planta.</h2>
              <div className="landing__prose-stack">
                <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>Un sistema de ejecución de manufactura (MES, por sus siglas en inglés) coordina y registra las actividades de producción. Permite conocer qué se fabrica, en qué etapa se encuentra y qué recursos participan.</p>
                <p className="landing__prose" data-reveal="right" style={order({ d: 2 })}>TSM Core aplica este enfoque a la fabricación metalmecánica: organiza cada orden de trabajo, relaciona sus componentes con los procesos y permite consultar avances, responsables e incidencias.</p>
              </div>
            </div>
            <div className="landing__bridge" aria-label="Relación entre planificación y ejecución">
              <div className="landing__bridge-side" data-reveal="left">
                <span className="landing__bridge-label">Planificación</span>
                <h3>Define qué fabricar</h3>
                <p>Orden de trabajo, componentes y procesos previstos.</p>
                <span className="landing__bridge-wire" aria-hidden="true"><i /></span>
              </div>
              <div className="landing__bridge-core" data-reveal="zoom" style={order({ d: 3 })}>
                <strong>MES</strong>
                <span>Gestiona la ejecución</span>
              </div>
              <div className="landing__bridge-side" data-reveal="right" style={order({ d: 1 })}>
                <span className="landing__bridge-label">Planta</span>
                <h3>Supervisa la fabricación</h3>
                <p>Avances, responsables e incidencias registrados.</p>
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
                <h2 className="landing__section-title" id="landing-flujo">Así gestionas una orden de trabajo.</h2>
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
                <figcaption>Ejemplo ilustrativo de una orden de trabajo (OT).</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="landing__section landing__section--benefits" id="beneficios" aria-labelledby="landing-beneficios">
          <div className="landing__shell">
            <div className="landing__heading-row">
              <h2 className="landing__section-title" id="landing-beneficios" data-reveal="up">Visibilidad para coordinar la producción.</h2>
              <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>Consulta qué componentes avanzaron, qué procesos quedan pendientes y cómo están los suministros de cada orden. Producción, oficina y almacén trabajan con la misma información.</p>
            </div>
            <div className="landing__benefit-row">
              <div className="landing__benefit-image" data-scrub>
                <LandingPhoto src={planchaCuerpo} srcSet={`${planchaCuerpo640} 640w, ${planchaCuerpo960} 960w, ${planchaCuerpo} 1672w`} sizes="(max-width: 740px) calc(100vw - 32px), (max-width: 1280px) 55vw, 700px" alt="Planchas estructurales, pieza plegada y cuerpo poligonal de monopolo en un taller metalmecánico; referencia conceptual." loading="lazy" decoding="async" width="1672" height="941" />
              </div>
              <div className="landing__benefit-copy" data-reveal="right" style={order({ d: 3 })}>
                <h3>Conoce el avance de cada componente.</h3>
                <p>Consulta las cantidades registradas y el estado de cada proceso, desde corte y armado hasta soldadura. Identifica el trabajo pendiente dentro de la orden.</p>
                <span>Visibilidad por componente</span>
              </div>
            </div>
            <div className="landing__benefit-row landing__benefit-row--reverse">
              <div className="landing__benefit-copy" data-reveal="left">
                <h3>Da seguimiento a los suministros.</h3>
                <p>Consulta y actualiza el estado de los suministros asociados a cada orden. El equipo puede revisar las necesidades de abastecimiento y coordinar su atención.</p>
                <span>Seguimiento de abastecimiento</span>
              </div>
              <div className="landing__materials" aria-label="Familias de suministros de una torre ventada">
                <span>Requerimiento de una OT</span>
                {MATERIALS.map((material, index) => (
                  <strong key={material} data-reveal="right" style={order({ d: index + 1 })}>{material}</strong>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="landing__section landing__section--capabilities" id="capacidades" aria-labelledby="landing-capacidades">
          <div className="landing__shell">
            <div className="landing__heading-row">
              <h2 className="landing__section-title" id="landing-capacidades" data-reveal="up">Una visión conectada de la producción.</h2>
              <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>La gestión de producción conecta el trabajo, las personas y la información para facilitar la coordinación entre oficina y planta.</p>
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
              <h2 className="landing__section-title" id="landing-alcance" data-reveal="up">El papel de un MES en la producción.</h2>
              <p className="landing__prose" data-reveal="right" style={order({ d: 1 })}>Un sistema de ejecución de manufactura puede conectar procesos, recursos e información de planta. Este mapa presenta las funciones generales de la disciplina MES y su relación con otras áreas de la empresa.</p>
            </div>
            <details className="landing__scope-details">
              <summary>Explorar las funciones de un MES <span aria-hidden="true">↗</span></summary>
              <div className="landing__matrix" role="table" aria-label="Funciones generales de un MES">
                <div className="landing__matrix-head" role="row">
                  <span role="columnheader">Función</span>
                  <span role="columnheader">Qué resuelve</span>
                </div>
                <div className="landing__matrix-group" role="rowgroup" aria-label="Modelo funcional MESA">
                  <span className="landing__matrix-group-title">Modelo funcional MESA</span>
                  {MESA_FUNCTIONS.map((capability, index) => <CapabilityRow capability={capability} index={index} key={capability.name} />)}
                </div>
                <div className="landing__matrix-group" role="rowgroup" aria-label="Funciones complementarias e integraciones">
                  <span className="landing__matrix-group-title">Funciones complementarias e integraciones</span>
                  {ADJACENT_FUNCTIONS.map((capability, index) => <CapabilityRow capability={capability} index={index} key={capability.name} />)}
                </div>
              </div>
            </details>
          </div>
        </section>

        <section className="landing__closing" aria-labelledby="landing-cierre">
          <div className="landing__shell landing__closing-inner">
            <h2 id="landing-cierre">
              <span data-reveal="right">Decide con datos</span>
              <span data-reveal="right" style={order({ d: 2 })}>de producción.</span>
            </h2>
            <div className="landing__closing-copy" data-reveal="up" style={order({ d: 3 })}>
              <p>Consulta el avance, revisa las incidencias y coordina el trabajo pendiente con información registrada por tu equipo en TSM Core.</p>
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
            <strong>Gestión de producción para la industria metalmecánica.</strong>
          </div>
          <nav className="landing__footer-nav" aria-label="Navegación del pie">
            <span>Explorar</span>
            {SECTIONS.map((section) => (
              <a href={`#${section.id}`} key={section.id}>{section.label}</a>
            ))}
          </nav>
          <div className="landing__footer-access">
            <span>Aplicación</span>
            <p>Acceso al sistema para el equipo de tu empresa.</p>
            <a href={loginHref()}>Ingresar a TSM Core <span aria-hidden="true">↗</span></a>
          </div>
        </div>
        <div className="landing__shell landing__footer-bottom">
          <span>© {YEAR} TSM Core</span>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
