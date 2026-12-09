import type { CSSProperties, ReactNode } from 'react'
import { CheckBox } from './landingIcons'
import emblem from './media/emblema-104.webp'

/**
 * Ventanas de «Cómo funciona». Cada una se reproduce como alguien usándola:
 * los campos se escriben, un cursor pulsa el botón, las filas entran y el
 * estado cambia. Todo es CSS con retrasos (`--at`), así que el texto final
 * está en el documento desde el inicio (lectores de pantalla y pruebas) y la
 * ventana queda en su estado final si la persona se detiene en el paso.
 */

const SIDE = ['Dashboard', 'Órdenes', 'Producción', 'Planeamiento', 'Tareo', 'Reportes']

type Tone = 'ok' | 'run' | 'mute' | 'warn'

/** Momento, en segundos desde que se abre la ventana, en que ocurre algo. */
const at = (seconds: number, extra?: CSSProperties) => ({ '--at': `${seconds}s`, ...extra }) as CSSProperties

function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`lp-chip lp-chip--${tone}`}>{children}</span>
}

/** Un estado que cambia a otro en `when`: el primero se va y entra el segundo. */
function Swap({ when, from, to }: { when: number; from: ReactNode; to: ReactNode }) {
  return (
    <span className="lp-swap" style={at(when)}>
      <span className="lp-swap__from" aria-hidden="true">{from}</span>
      <span className="lp-swap__to">{to}</span>
    </span>
  )
}

/** Campo que se escribe letra por letra a partir de `when`. */
function Field({ label, value, wide, when }: { label: string; value: string; wide?: boolean; when: number }) {
  const dur = Math.min(0.9, 0.18 + value.length * 0.025)
  return (
    <div className={`lp-field${wide ? ' lp-field--wide' : ''}`}>
      <span>{label}</span>
      <span className="lp-field__box" style={at(when, { '--dur': `${dur}s` } as CSSProperties)}>
        <span className="lp-typed" style={{ '--steps': value.length } as CSSProperties}>{value}</span>
      </span>
    </div>
  )
}

/** Botón que el cursor pulsa en `when` (el cursor llega un poco antes). */
function Press({ when, solid, children }: { when: number; solid?: boolean; children: ReactNode }) {
  return (
    <span className={`lp-mini-btn lp-press${solid ? ' lp-mini-btn--solid' : ''}`} style={at(when)}>
      {children}
      <svg className="lp-cursor" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.9L4 20z" /></svg>
    </span>
  )
}

function Toast({ when, children }: { when: number; children: ReactNode }) {
  return <div className="lp-toast" style={at(when)}><CheckBox size={15} icon={9} className="lp-checkbox--ok" />{children}</div>
}

function Checks({ from, items }: { from: number; items: string[] }) {
  return (
    <div className="lp-oks">
      {items.map((text, i) => <span key={text} className="lp-tick" style={at(from + i * 0.3)}><CheckBox size={15} icon={9} className="lp-checkbox--ok" />{text}</span>)}
    </div>
  )
}

function Meter({ value, color }: { value: number; color: string }) {
  return (
    <span className="lp-meter">
      <span className="lp-track lp-track--sm"><span className="lp-bar" style={{ width: `${value}%`, background: color }} /></span>
      <strong>{value}%</strong>
    </span>
  )
}

function Chrome({ url }: { url: string }) {
  return (
    <div className="lp-win__bar">
      <i /><i /><i />
      <span className="lp-win__url">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" /></svg>
        {url}
      </span>
      <span className="lp-win__note">Datos de ejemplo</span>
    </div>
  )
}

function AppWindow({ url, active, crumb, title, badge, children }: { url: string; active: string; crumb: string; title: string; badge: ReactNode; children: ReactNode }) {
  return (
    <div className="lp-win lp-fade">
      <Chrome url={url} />
      <div className="lp-win__grid">
        <div className="lp-win__side">
          <img src={emblem} alt="" width="26" height="26" loading="lazy" decoding="async" />
          {SIDE.map((item) => <span key={item} className={item === active ? 'is-on' : undefined}>{item}</span>)}
        </div>
        <div className="lp-win__main">
          <span className="lp-win__crumb">{crumb}</span>
          <div className="lp-win__title"><strong>{title}</strong>{badge}</div>
          {children}
        </div>
      </div>
    </div>
  )
}

function CreateOrder() {
  return (
    <AppWindow url="mes.tsmcore.com/ordenes/nueva" active="Órdenes" crumb="Órdenes › Nueva" title="Nueva orden de trabajo" badge={<Swap when={3.3} from={<Chip tone="mute">Borrador</Chip>} to={<Chip tone="ok">Creada</Chip>} />}>
      <div className="lp-form">
        <Field label="N.º de OT" value="OT de ejemplo" when={0.3} />
        <Field label="Cliente" value="Cliente de ejemplo" when={0.6} />
        <Field label="Sede" value="Planta principal" when={0.95} />
        <Field label="Descripción" value="Torre ventada de 30 m · fabricación y galvanizado" wide when={1.3} />
        <Field label="Inicio" value="02/12" when={2.05} />
        <Field label="Entrega" value="20/12" when={2.25} />
        <Field label="Responsable" value="Jefe de producción" when={2.45} />
      </div>
      <div className="lp-win__foot">
        <span>Packing list, avance, personal y fotos se registrarán dentro de esta OT.</span>
        <span className="lp-win__actions"><span className="lp-mini-btn">Cancelar</span><Press when={3.15} solid>Crear OT</Press></span>
      </div>
      <Toast when={3.5}>OT creada · lista para recibir su packing list</Toast>
    </AppWindow>
  )
}

const PACKING = [
  ['M-01', 'Montante L75×6', '4', '182.4', 'Estructura'],
  ['D-07', 'Diagonal L50×5', '12', '96.0', 'Estructura'],
  ['PB-01', 'Placa base 300×300×12', '4', '33.9', 'Estructura'],
  ['PER-16', 'Perno 5/8" × 2"', '64', '12.8', 'Pernería'],
]

function ImportPacking() {
  return (
    <AppWindow url="mes.tsmcore.com/ordenes/ot-ejemplo/packing-list" active="Órdenes" crumb="Órdenes › OT de ejemplo › Packing list" title="Importar packing list" badge={<Swap when={2.9} from={<Chip tone="mute">Validando…</Chip>} to={<Chip tone="run">Revisión 1</Chip>} />}>
      <div className="lp-upload lp-drop" style={at(0.2)}>
        <span className="lp-upload__type">XLS</span>
        <span className="lp-upload__info">
          <span><strong>packing-list-torre.xlsx</strong><Swap when={1.5} from={<span>Leyendo hojas…</span>} to={<span>4 hojas · 1 válida</span>} /></span>
          <span className="lp-track lp-track--wide"><span className="lp-bar lp-grow" style={at(0.45, { width: '100%' })} /></span>
        </span>
      </div>
      <div className="lp-tbl">
        <table>
          <thead><tr><th>Marca</th><th>Descripción</th><th>Cant.</th><th>Peso kg</th><th>Tipo</th></tr></thead>
          <tbody>
            {PACKING.map(([mark, text, qty, kg, kind], i) => (
              <tr key={mark} className="lp-row-in" style={at(1.6 + i * 0.22)}><td>{mark}</td><td>{text}</td><td>{qty}</td><td>{kg}</td><td><Chip tone={kind === 'Pernería' ? 'warn' : 'run'}>{kind}</Chip></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <Checks from={2.7} items={['Columnas reconocidas', 'Piezas validadas', 'Componentes clasificados']} />
    </AppWindow>
  )
}

const PROGRESS: [string, [string, Tone][]][] = [
  ['Diagonal D-07', [['100%', 'ok'], ['75%', 'run'], ['—', 'mute'], ['—', 'mute']]],
  ['Placa base PB-01', [['100%', 'ok'], ['100%', 'ok'], ['100%', 'ok'], ['50%', 'run']]],
]

function RecordProgress() {
  return (
    <AppWindow url="mes.tsmcore.com/produccion/ot-ejemplo" active="Producción" crumb="Producción › OT de ejemplo" title="Avance por componente" badge={<Chip tone="run">En producción</Chip>}>
      <div className="lp-tbl">
        <table>
          <thead><tr><th>Componente</th><th>Corte</th><th>Perforado</th><th>Soldadura</th><th>Galv.</th></tr></thead>
          <tbody>
            <tr className="is-picked">
              <td>Montante M-01</td><td><Chip tone="ok">100%</Chip></td><td><Chip tone="ok">100%</Chip></td>
              <td><span className="lp-pulse" style={at(2.35)}><Swap when={2.3} from={<Chip tone="run">60%</Chip>} to={<Chip tone="run">80%</Chip>} /></span></td><td><Chip tone="mute">—</Chip></td>
            </tr>
            {PROGRESS.map(([name, cells]) => (
              <tr key={name}><td>{name}</td>{cells.map(([value, tone], i) => <td key={i}><Chip tone={tone}>{value}</Chip></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lp-entry">
        <Field label="Componente" value="Montante M-01" when={0.4} />
        <Field label="Proceso" value="Soldadura" when={0.85} />
        <Field label="Cantidad" value="6 und" when={1.25} />
        <Press when={2.05} solid>Registrar</Press>
      </div>
      <Toast when={2.5}>Avance guardado · registrado por Soldador 1 · 10:42</Toast>
    </AppWindow>
  )
}

const ERP_MODULES = ['Ventas', 'Compras', 'Tesorería', 'Inventario', 'Maestros']

/** Ventana del ERP: como en la aplicación, los módulos van en una barra superior. */
function ErpWindow({ url, active, crumb, title, badge, children }: { url: string; active: string; crumb: string; title: string; badge: ReactNode; children: ReactNode }) {
  return (
    <div className="lp-win lp-win--erp lp-fade">
      <Chrome url={url} />
      <div className="lp-erp__top">
        <span className="lp-erp__brand">TSM Core <b>ERP</b></span>
        <span className="lp-erp__user">Asistente de {active === 'Ventas' ? 'ventas' : 'compras'}</span>
      </div>
      <div className="lp-erp__mods">
        {ERP_MODULES.map((item) => <span key={item} className={item === active ? 'is-on' : undefined}>{item}</span>)}
      </div>
      <div className="lp-win__main lp-erp__main">
        <span className="lp-win__crumb">{crumb}</span>
        <div className="lp-win__title"><strong>{title}</strong>{badge}</div>
        {children}
      </div>
    </div>
  )
}

const PURCHASE = [
  ['Ángulo L75×6 · barra 6 m', '40', '182.00', '7,280.00'],
  ['Plancha 12 mm · 1.2 × 2.4 m', '6', '940.00', '5,640.00'],
  ['Perno 5/8" × 2" galvanizado', '500', '1.10', '550.00'],
]

function PurchaseAndPay() {
  return (
    <ErpWindow url="erp.tsmcore.com/compras" active="Compras" crumb="Compras › Factura de proveedor" title="F002-00004581" badge={<Swap when={2.75} from={<Chip tone="mute">Borrador</Chip>} to={<Chip tone="ok">Registrada</Chip>} />}>
      <div className="lp-erp__facts">
        <span><em>Proveedor</em><span className="lp-typed lp-typed--solo" style={at(0.25, { '--steps': 20, '--dur': '.45s' } as CSSProperties)}>Proveedor de ejemplo</span></span>
        <span><em>Almacén</em><span className="lp-typed lp-typed--solo" style={at(0.55, { '--steps': 17, '--dur': '.4s' } as CSSProperties)}>Almacén principal</span></span>
        <span><em>Vence</em><span className="lp-typed lp-typed--solo" style={at(0.85, { '--steps': 7, '--dur': '.25s' } as CSSProperties)}>30 días</span></span>
      </div>
      <div className="lp-tbl">
        <table>
          <thead><tr><th>Producto</th><th>Cant.</th><th>Valor unit.</th><th>Valor</th></tr></thead>
          <tbody>
            {PURCHASE.map(([name, qty, unit, total], i) => <tr key={name} className="lp-row-in" style={at(1.1 + i * 0.25)}><td>{name}</td><td>{qty}</td><td>{unit}</td><td>{total}</td></tr>)}
          </tbody>
        </table>
        <div className="lp-tbl__sum"><span>Total con IGV</span><strong className="lp-pop" style={at(1.9)}>S/ 15,894.60</strong></div>
      </div>
      <div className="lp-win__foot lp-win__foot--end"><Press when={2.6} solid>Registrar factura</Press></div>
      <Checks from={3} items={['Ingresó al kardex', 'Cuenta por pagar creada', 'Detracción aparte']} />
    </ErpWindow>
  )
}

function InvoiceAndCollect() {
  return (
    <ErpWindow url="erp.tsmcore.com/ventas" active="Ventas" crumb="Ventas › Comprobantes" title="F001-00000002" badge={<span className="lp-erp__chips"><Chip tone="ok">Emitida</Chip><Chip tone="warn">SUNAT: pendiente de envío</Chip></span>}>
      <div className="lp-erp__facts">
        <span><em>Cliente</em>Cliente de ejemplo</span>
        <span><em>Orden de trabajo</em>OT de ejemplo</span>
        <span><em>Forma de pago</em>Crédito · 30 días</span>
      </div>
      <div className="lp-erp__doc">
        <div className="lp-erp__line lp-row-in" style={at(0.3)}><span>Fabricación de torre ventada de 30 m</span><strong>48,000.00</strong></div>
        <div className="lp-erp__totals">
          <span className="lp-row-in" style={at(0.7)}>IGV 18%</span><strong className="lp-row-in" style={at(0.7)}>8,640.00</strong>
          <span className="lp-row-in" style={at(0.95)}>Importe total</span><strong className="is-total lp-row-in" style={at(0.95)}>S/ 56,640.00</strong>
          <span className="lp-row-in" style={at(1.2)}>Detracción 12%</span><strong className="lp-row-in" style={at(1.2)}>6,796.80</strong>
        </div>
      </div>
      <div className="lp-erp__collect">
        <div className="lp-erp__due">
          <span>Saldo por cobrar</span>
          <Swap when={2.55} from={<strong>S/ 49,843.20</strong>} to={<strong>S/ 0.00</strong>} />
          <span className="lp-track lp-track--wide"><span className="lp-bar lp-drain" style={at(2.5, { width: '100%' })} /></span>
        </div>
        <Press when={2.2} solid>Registrar cobro</Press>
      </div>
      <Toast when={2.75}>Cobro en banco S/ 49,843.20 · registrado por Tesorería</Toast>
    </ErpWindow>
  )
}

export const STEP_WINDOWS = [CreateOrder, ImportPacking, RecordProgress, PurchaseAndPay, InvoiceAndCollect]

export { Meter }
