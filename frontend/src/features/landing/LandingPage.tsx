/* Tipografía propia de la superficie pública, autohospedada como el resto del
   proyecto. Vive en este módulo y no en main.tsx a propósito: la landing viaja
   en su propio chunk, así que quien entra al MES no descarga ni un byte. */
import '@fontsource/archivo/latin-400.css'
import '@fontsource/archivo/latin-500.css'
import '@fontsource/archivo/latin-700.css'
import '@fontsource/archivo/latin-800.css'
import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-700.css'
import flujoFabricacion from './media/flujo-fabricacion-ai.webp'
import trazabilidad from './media/trazabilidad-ai.webp'
import componentes from './media/componentes-acero-ai.webp'
import landingMark from './media/tsm-core-landing-mark.svg'
import { loginHref } from '../../shared/hosts'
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
    text: 'Quién trabajó, en qué proceso, cuánto tiempo, y qué costó realmente esa hora sobre la orden.',
    coverage: 'full',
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
  { id: 'que-es', label: 'Qué es un MES' },
  { id: 'alcance', label: 'Alcance' },
  { id: 'sin-mes', label: 'Sin MES' },
] as const

function CapabilityRow({ capability }: { capability: Capability }) {
  return (
    <div className="landing__matrix-row" role="row">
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
  return (
    <div className="landing">
      <a className="landing__skip" href="#inicio">Saltar al contenido</a>
      <header className="landing__masthead">
        <div className="landing__shell landing__masthead-inner">
          <a className="landing__brand" href="#inicio">
            <img src={landingMark} alt="" width="36" height="36" />
            <span className="landing__wordmark">TSM<span>Core</span></span>
          </a>
          <nav className="landing__masthead-nav" aria-label="Secciones">
            {SECTIONS.map((section) => (
              <a href={`#${section.id}`} key={section.id}>
                {section.label}
              </a>
            ))}
          </nav>
          {/* Salto de dominio: el acceso vive en `app.tsmcore.com`, así que no
              puede ser una navegación del router. En local se queda en
              `/login` del mismo origen. */}
          <a className="landing__action landing__action--primary" href={loginHref()}>
            Ingresar
          </a>
        </div>
      </header>

      {/* En móvil el menú superior desaparece y esta fila lo sustituye: la
          página mide muchas pantallas de alto y no puede quedarse sin
          referencia de dónde está el visitante. */}
      <nav className="landing__shell landing__anchors" aria-label="Secciones">
        {SECTIONS.map((section) => (
          <a href={`#${section.id}`} key={section.id}>
            {section.label}
          </a>
        ))}
      </nav>

      <main id="inicio" tabIndex={-1}>
        <section className="landing__hero" aria-labelledby="landing-headline">
          <div className="landing__hero-grid">
            <div className="landing__hero-copy">
              <h1 className="landing__headline" id="landing-headline">
                Lo que ocurre en planta,
                {' '}
                <em>registrado mientras ocurre.</em>
              </h1>
              <p className="landing__lede">
                TSM Core es un <strong>MES</strong> —Manufacturing Execution System— para operaciones
                metalmecánicas. Toma la orden de trabajo como raíz y sigue cada componente, cada
                proceso y cada persona hasta el despacho.
              </p>
              <div className="landing__hero-actions">
                <a className="landing__action landing__action--primary landing__action--lg" href="#que-es">
                  Qué es un MES
                </a>
                <a className="landing__action landing__action--ghost landing__action--lg" href="#alcance">
                  Ver el alcance
                </a>
              </div>
            </div>
            <div className="landing__hero-shot landing__shot landing__shot--left-fade">
              <img
                src="/assets/hero-acero-chispas-ai-1200.webp"
                srcSet="/assets/hero-acero-chispas-ai-600.webp 600w, /assets/hero-acero-chispas-ai-1200.webp 1200w"
                sizes="(min-width: 1000px) 50vw, 100vw"
                alt="Chispas de esmerilado sobre una pieza de acero en un taller oscuro."
                loading="eager"
                decoding="async"
                fetchPriority="high"
                width="1200"
                height="800"
              />
            </div>
          </div>
        </section>

        <section className="landing__section" id="que-es" aria-labelledby="landing-que-es">
          <div className="landing__shell">
            <div className="landing__split">
              <div>
                <h2 className="landing__section-title" id="landing-que-es">
                  Entre el plan y la máquina <em>hay un vacío.</em>
                </h2>
                <p className="landing__prose">
                  La planificación decide qué hay que fabricar y para cuándo. La máquina corta,
                  suelda y pinta. Entre esas dos capas está lo que de verdad pasó: qué componente
                  entró a qué proceso, quién lo hizo, cuándo y en qué estado quedó.
                </p>
                <p className="landing__prose">
                  En la mayoría de plantas ese vacío lo llenan un cuaderno, un grupo de mensajes y
                  la memoria de dos o tres personas.{' '}
                  <strong>Un MES es la capa que lo registra</strong>, en el momento en que ocurre.
                </p>
              </div>
              <div className="landing__shot landing__shot--art">
                <img
                  src={flujoFabricacion}
                  alt="Ilustración de un recorrido de fabricación marcado en verde entre estaciones metálicas."
                  loading="lazy"
                  decoding="async"
                  width="1672"
                  height="941"
                />
              </div>
            </div>

            <div className="landing__stack">
              <div className="landing__layer">
                <div className="landing__layer-name">
                  <span className="landing__layer-level">Nivel 4</span>
                  <span className="landing__layer-title">Planificación</span>
                </div>
                <p className="landing__layer-text">
                  ERP. Qué se fabrica, para qué cliente, con qué materiales y para cuándo.
                </p>
              </div>
              <div className="landing__layer landing__layer--focus">
                <div className="landing__layer-name">
                  <span className="landing__layer-level">Nivel 3</span>
                  <span className="landing__layer-title">Ejecución</span>
                </div>
                <p className="landing__layer-text">
                  <strong>El MES. Aquí vive TSM Core.</strong> Qué componente está en qué proceso,
                  quién lo trabaja, cuánto lleva avanzado y qué evidencia lo respalda.
                </p>
              </div>
              <div className="landing__layer">
                <div className="landing__layer-name">
                  <span className="landing__layer-level">Niveles 0–2</span>
                  <span className="landing__layer-title">Planta</span>
                </div>
                <p className="landing__layer-text">
                  Las máquinas, los puestos de trabajo y la gente que ejecuta el turno.
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="landing__shot landing__shot--band landing__band" aria-hidden="true">
          <img src={componentes} alt="" loading="lazy" decoding="async" width="1600" height="534" />
        </div>

        <section className="landing__section landing__section--field" id="alcance" aria-labelledby="landing-alcance">
          <div className="landing__shell">
            <h2 className="landing__section-title" id="landing-alcance">
              Todo lo que <em>abarca un MES.</em>
            </h2>
            <p className="landing__prose">
              El modelo funcional MESA define once funciones para un MES, y en los bordes aparecen
              otras que comparte con el ERP y el almacén. Esta es la disciplina completa.
            </p>
            <p className="landing__prose">
              La tercera columna dice qué opera TSM Core hoy.{' '}
              <strong>Se declara así a propósito:</strong> un sistema que presume de cubrirlo todo
              no es un sistema, es un folleto.
            </p>

            <div className="landing__matrix" role="table" aria-label="Funciones de un MES y cobertura de TSM Core">
              <div className="landing__matrix-head" role="row">
                <span className="landing__tag" role="columnheader">Función</span>
                <span className="landing__tag" role="columnheader">Qué resuelve</span>
                <span className="landing__tag" role="columnheader">En TSM Core</span>
              </div>

              <div className="landing__matrix-group" role="rowgroup" aria-label="Modelo funcional MESA">
                <span className="landing__tag">Modelo funcional MESA · once funciones</span>
                {MESA_FUNCTIONS.map((capability) => (
                  <CapabilityRow capability={capability} key={capability.name} />
                ))}
              </div>

              <div className="landing__matrix-group" role="rowgroup" aria-label="Frontera con ERP, almacén y máquina">
                <span className="landing__tag">Frontera con ERP, almacén y máquina</span>
                {ADJACENT_FUNCTIONS.map((capability) => (
                  <CapabilityRow capability={capability} key={capability.name} />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="landing__section" id="sin-mes" aria-labelledby="landing-sin-mes">
          <div className="landing__shell landing__split">
            <div>
              <h2 className="landing__section-title" id="landing-sin-mes">
                Sin registro, la planta <em>funciona de memoria.</em>
              </h2>
              <ul className="landing__losses">
                <li>
                  Saber en qué proceso está una OT <strong>exige preguntarle a alguien</strong> que
                  estuvo ahí.
                </li>
                <li>
                  El avance se reconstruye al cierre, con los datos ya fríos y{' '}
                  <strong>en disputa</strong>.
                </li>
                <li>
                  Las horas trabajadas se estiman, y <strong>lo que costó realmente una OT</strong>{' '}
                  no se sabe.
                </li>
                <li>
                  La trazabilidad depende de que <strong>una persona concreta recuerde</strong> lo
                  que hizo.
                </li>
              </ul>
            </div>
            <div className="landing__shot landing__shot--art">
              <img
                src={trazabilidad}
                alt="Ilustración de piezas mecanizadas conectadas por una ruta verde de trazabilidad."
                loading="lazy"
                decoding="async"
                width="1672"
                height="941"
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="landing__footer">
        <div className="landing__shell">
          <div className="landing__footer-top">
            <div className="landing__footer-identity">
              <div className="landing__footer-brand">
                <img src={landingMark} alt="" width="42" height="42" />
                <span className="landing__wordmark">TSM<span>Core</span></span>
              </div>
              <p className="landing__footer-tagline">
                Technology for Smart Manufacturing.<br />
                Ejecución metalmecánica con contexto.
              </p>
            </div>
            <a className="landing__footer-back" href="#inicio">
              Volver al inicio
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M3 13 13 3M6 3h7v7" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </a>
          </div>
          <div className="landing__footer-bottom">
            <span>© {YEAR} TSM Core. Todos los derechos reservados.</span>
            <span>Software propietario. Acceso restringido. Los datos operativos pertenecen a la empresa que los registra.</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
