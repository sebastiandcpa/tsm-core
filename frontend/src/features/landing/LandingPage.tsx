/* Tipografía propia de la superficie pública, autohospedada como el resto del
   proyecto. Vive en este módulo y no en main.tsx a propósito: la landing viaja
   en su propio chunk, así que quien entra al MES no descarga ni un byte. */
import '@fontsource/manrope/latin-400.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/latin-600.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-700.css'
import torreVentada from './media/torre-ventada-ai.webp'
import planchaCuerpo from './media/plancha-cuerpo-proceso-ai.webp'
import componentesTorre from './media/componentes-torre-ruta-ai.webp'
import appLogoLight from '../../assets/tsm-core-logo-light.png'
import appLogoDark from '../../assets/tsm-core-logo-dark.png'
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
          <a className="landing__brand" href="#inicio" aria-label="TSM Core · Volver al inicio">
            <img src={appLogoLight} alt="" width="88" height="78" />
          </a>
          <nav className="landing__masthead-nav" aria-label="Secciones">
            {SECTIONS.map((section) => (
              <a href={`#${section.id}`} key={section.id}>
                {section.label}
              </a>
            ))}
          </nav>
          <a className="landing__action landing__action--primary" href={loginHref()}>
            Ingresar
          </a>
        </div>
      </header>

      <nav className="landing__shell landing__anchors" aria-label="Secciones">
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
              <h1 className="landing__headline" id="landing-headline">
                La planta avanza. <em>La orden debe contarlo.</em>
              </h1>
              <div className="landing__route" aria-label="El recorrido de una orden en TSM Core">
                <span>Orden</span><span>Componentes</span><span>Procesos</span><span>Registros</span>
              </div>
              <p className="landing__lede">
                TSM Core une la orden de trabajo, el Packing List y los procesos de fabricación.
                Así, el avance puede consultarse con el componente y el registro que lo explican.
              </p>
              <div className="landing__hero-actions">
                <a className="landing__action landing__action--primary landing__action--lg" href="#flujo">
                  Ver cómo funciona
                </a>
                <a className="landing__action landing__action--ghost landing__action--lg" href="#capacidades">
                  Qué opera hoy
                </a>
              </div>
              <p className="landing__hero-definition">MES para fabricación metalmecánica · de la OT al seguimiento operativo.</p>
            </div>
            <figure className="landing__hero-visual">
              <img
                src={torreVentada}
                alt="Referencia visual de una torre ventada de celosía con cables de viento anclados."
                loading="eager"
                decoding="async"
                fetchPriority="high"
                width="1024"
                height="1536"
              />
              <figcaption>Torre ventada · visual conceptual</figcaption>
            </figure>
          </div>
        </section>

        <section className="landing__section landing__section--intro" id="que-es" aria-labelledby="landing-que-es">
          <div className="landing__shell">
            <div className="landing__intro-copy">
              <h2 className="landing__section-title" id="landing-que-es">El plan dice qué fabricar. La planta necesita saber qué pasó.</h2>
              <p className="landing__prose">Un MES conecta la planificación con la ejecución. Conserva la relación entre orden, componente, proceso y registro para que el seguimiento parta del trabajo documentado.</p>
              <p className="landing__prose">TSM Core ocupa esa capa para operaciones metalmecánicas. La orden sigue siendo la referencia común cuando el trabajo cambia de puesto, proceso o responsable.</p>
            </div>
            <div className="landing__mes-bridge" aria-label="Relación entre planificación y ejecución">
              <div><span>Planificación</span><h3>El trabajo previsto</h3><p>Orden, componentes y ruta de procesos.</p></div>
              <div className="landing__mes-bridge-center"><strong>MES</strong><span>Conecta el plan con el registro</span></div>
              <div><span>Planta</span><h3>El trabajo registrado</h3><p>Avance, incidencias y evidencia en contexto.</p></div>
            </div>
          </div>
        </section>

        <section className="landing__section landing__section--flow" id="flujo" aria-labelledby="landing-flujo">
          <div className="landing__shell">
            <div className="landing__section-heading">
              <h2 className="landing__section-title" id="landing-flujo">De la OT al registro de ejecución.</h2>
              <p className="landing__prose">Cada dato conserva su lugar en la fabricación. El flujo va de la estructura de la orden al avance consultable, sin separar el proceso de su contexto.</p>
            </div>
            <figure className="landing__photo-panel landing__photo-panel--flow">
              <img src={componentesTorre} alt="Ángulos, barras, placa base y módulos de celosía de una torre ventada dispuestos en un taller; referencia conceptual." loading="lazy" decoding="async" width="1672" height="941" />
              <figcaption><strong>Los componentes forman una estructura.</strong><span>La OT relaciona materiales, ruta de fabricación y avance consultable.</span></figcaption>
            </figure>
            <div className="landing__schedule" aria-label="Secuencia conceptual de procesos, sin fechas ni duraciones reales">
              <div className="landing__schedule-intro"><span>SECUENCIA DE TRABAJO</span><h3>El cronograma necesita datos de planta.</h3><p>El plan indica el orden. Los registros muestran qué proceso avanzó y qué queda por revisar.</p><small>Esquema conceptual, sin fechas ni duraciones reales.</small></div>
              <div className="landing__schedule-bars" aria-hidden="true"><div><span>Corte</span><i /></div><div><span>Armado</span><i /></div><div><span>Soldadura</span><i /></div><div><span>Verificación</span><i /></div></div>
            </div>
            <div className="landing__flow-steps">
              <article><h3>Orden de trabajo</h3><p>Identifica el trabajo y concentra su estado.</p></article>
              <article><h3>Packing List</h3><p>Desglosa los componentes que forman parte de la orden.</p></article>
              <article><h3>Ruta de procesos</h3><p>Relaciona cada componente con las etapas de fabricación.</p></article>
              <article><h3>Seguimiento</h3><p>Consulta avance, registros e incidencias en su contexto.</p></article>
            </div>
          </div>
        </section>

        <section className="landing__section landing__section--benefits" id="beneficios" aria-labelledby="landing-beneficios">
          <div className="landing__shell">
            <div className="landing__section-heading">
              <h2 className="landing__section-title" id="landing-beneficios">Una estructura se fabrica por partes. Su seguimiento también.</h2>
              <p className="landing__prose">Un cuerpo plegado y una torre ventada exigen materiales, piezas y procesos distintos. Las imágenes muestran esos trabajos como referencia; el beneficio del MES es mantener su avance vinculado a la OT.</p>
            </div>
            <div className="landing__benefit-row">
              <div className="landing__benefit-image"><img src={planchaCuerpo} alt="Planchas estructurales, pieza plegada y cuerpo poligonal de monopolo en un taller metalmecánico; referencia conceptual." loading="lazy" decoding="async" width="1672" height="941" /></div>
              <div className="landing__benefit-copy"><h3>Del plano al cuerpo plegado, cada etapa importa.</h3><p>Una OT deja de ser solo un estado general. El seguimiento por componente y proceso permite situar el avance de piezas como las de un monopolo sin perder la relación con el trabajo completo.</p><span>Visibilidad por componente</span></div>
            </div>
            <div className="landing__benefit-row landing__benefit-row--reverse">
              <div className="landing__materials" aria-label="Familias de suministros de una torre ventada"><span>Requerimiento de una OT</span><strong>Planchas estructurales</strong><strong>Ángulos y barras</strong><strong>Pernería y arandelas</strong><strong>Cables y herrajes</strong></div>
              <div className="landing__benefit-copy"><h3>El suministro también pertenece a una orden.</h3><p>Pernería y herrajes pueden condicionar el trabajo de una torre ventada. TSM Core permite consultar el estado operativo de suministros vinculados a la OT, sin presentarlo como inventario formal.</p><span>Abastecimiento con contexto</span></div>
            </div>
            <p className="landing__visual-note">Las fotos representan componentes metalmecánicos de forma conceptual; no muestran una OT específica ni una conexión certificada.</p>
          </div>
        </section>

        <section className="landing__section landing__section--capabilities" id="capacidades" aria-labelledby="landing-capacidades">
          <div className="landing__shell">
            <div className="landing__section-heading">
              <h2 className="landing__section-title" id="landing-capacidades">Lo que TSM Core opera hoy.</h2>
              <p className="landing__prose">La cobertura actual se concentra en la orden y su ejecución. Estas funciones son el punto de partida real del producto.</p>
            </div>
            <div className="landing__capability-list">
              <article><h3>Orden y Packing List</h3><p>Catálogo, vista por OT y estructura de componentes y procesos para consultar el trabajo en su contexto.</p></article>
              <article><h3>Ejecución por proceso</h3><p>Asignaciones, sesiones, avance e incidencias según permisos y flujos disponibles.</p></article>
              <article><h3>Seguimiento operativo</h3><p>Vistas de producción, panel de supervisión y alertas a partir de registros existentes.</p></article>
              <article><h3>Abastecimiento por OT</h3><p>Consulta y actualización del estado de suministros operativos, sin sustituir un sistema de inventario.</p></article>
              <article><h3>Evidencia fotográfica</h3><p>Consulta y generación de reportes por OT cuando la integración de archivos está configurada.</p></article>
            </div>
          </div>
        </section>

        <section className="landing__section landing__section--scope" id="alcance" aria-labelledby="landing-alcance">
          <div className="landing__shell">
            <div className="landing__section-heading">
              <h2 className="landing__section-title" id="landing-alcance">El mapa completo del MES. Y nuestra cobertura real.</h2>
              <p className="landing__prose">La disciplina abarca más que la ejecución por OT. Este mapa separa lo que resuelve cada función de lo que TSM Core incluye hoy.</p>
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
                  {MESA_FUNCTIONS.map((capability) => <CapabilityRow capability={capability} key={capability.name} />)}
                </div>
                <div className="landing__matrix-group" role="rowgroup" aria-label="Frontera con ERP, almacén y máquina">
                  <span className="landing__matrix-group-title">Frontera con ERP, almacén y máquina</span>
                  {ADJACENT_FUNCTIONS.map((capability) => <CapabilityRow capability={capability} key={capability.name} />)}
                </div>
              </div>
            </details>
          </div>
        </section>

        <section className="landing__closing" aria-labelledby="landing-cierre">
          <div className="landing__shell landing__closing-inner">
            <h2 id="landing-cierre">Menos reconstruir el pasado. Más claridad para la siguiente decisión.</h2>
            <div className="landing__closing-copy">
              <p>El registro útil es el que conserva su relación con la orden, el componente y el proceso. Ese es el trabajo que TSM Core ayuda a seguir.</p>
              <a className="landing__action landing__action--light" href="#flujo">Recorrer el flujo</a>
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
          <span>© {YEAR} TSM Core · Software propietario.</span>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
