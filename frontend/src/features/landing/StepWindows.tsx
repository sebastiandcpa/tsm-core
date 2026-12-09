import type { ReactNode } from 'react'
import { CheckBox } from './landingIcons'
import emblem from './media/emblema-104.webp'

const SIDE = ['Dashboard', 'Órdenes', 'Producción', 'Planeamiento', 'Tareo', 'Reportes']

type Tone = 'ok' | 'run' | 'mute' | 'warn'

function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`lp-chip lp-chip--${tone}`}>{children}</span>
}

function Field({ label, value, wide, delay }: { label: string; value: string; wide?: boolean; delay: number }) {
  return (
    <div className={`lp-field lp-rise lp-d${delay}${wide ? ' lp-field--wide' : ''}`}>
      <span>{label}</span>
      <span className="lp-field__box">{value}</span>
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

function AppWindow({ url, active, crumb, title, badge, children }: { url: string; active: string; crumb: string; title: string; badge: ReactNode; children: ReactNode }) {
  return (
    <div className="lp-win lp-fade">
      <div className="lp-win__bar"><i /><i /><i /><span className="lp-win__url">{url}</span><span className="lp-win__note">Datos de ejemplo</span></div>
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
    <AppWindow url="mes.tsmcore.com/ordenes/nueva" active="Órdenes" crumb="Órdenes › Nueva" title="Nueva orden de trabajo" badge={<Chip tone="mute">Borrador</Chip>}>
      <div className="lp-form">
        <Field label="N.º de OT" value="OT de ejemplo" delay={1} />
        <Field label="Cliente" value="Cliente de ejemplo" delay={1} />
        <Field label="Sede" value="Planta principal" delay={2} />
        <Field label="Descripción" value="Torre ventada de 30 m · fabricación y galvanizado" wide delay={2} />
        <Field label="Inicio" value="02/12" delay={3} />
        <Field label="Entrega" value="20/12" delay={3} />
        <Field label="Responsable" value="Jefe de producción" delay={4} />
      </div>
      <div className="lp-win__foot lp-rise lp-d5">
        <span>Packing list, avance, personal y fotos se registrarán dentro de esta OT.</span>
        <span className="lp-win__actions"><span className="lp-mini-btn">Cancelar</span><span className="lp-mini-btn lp-mini-btn--solid">Crear OT</span></span>
      </div>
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
    <AppWindow url="mes.tsmcore.com/ordenes/ot-ejemplo/packing-list" active="Órdenes" crumb="Órdenes › OT de ejemplo › Packing list" title="Importar packing list" badge={<Chip tone="run">Revisión 1</Chip>}>
      <div className="lp-upload lp-rise lp-d1">
        <span className="lp-upload__type">XLS</span>
        <span className="lp-upload__info">
          <span><strong>packing-list-torre.xlsx</strong><span>4 hojas · 1 válida</span></span>
          <span className="lp-track lp-track--wide"><span className="lp-bar" style={{ width: '100%' }} /></span>
        </span>
      </div>
      <div className="lp-tbl lp-rise lp-d2">
        <table>
          <thead><tr><th>Marca</th><th>Descripción</th><th>Cant.</th><th>Peso kg</th><th>Tipo</th></tr></thead>
          <tbody>
            {PACKING.map(([mark, text, qty, kg, kind]) => (
              <tr key={mark}><td>{mark}</td><td>{text}</td><td>{qty}</td><td>{kg}</td><td><Chip tone={kind === 'Pernería' ? 'warn' : 'run'}>{kind}</Chip></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lp-oks lp-rise lp-d4">
        {['Columnas reconocidas', 'Piezas validadas', 'Componentes clasificados'].map((text) => <span key={text}><CheckBox size={15} icon={9} className="lp-checkbox--ok" />{text}</span>)}
      </div>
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
      <div className="lp-tbl lp-rise lp-d1">
        <table>
          <thead><tr><th>Componente</th><th>Corte</th><th>Perforado</th><th>Soldadura</th><th>Galv.</th></tr></thead>
          <tbody>
            <tr className="is-picked">
              <td>Montante M-01</td><td><Chip tone="ok">100%</Chip></td><td><Chip tone="ok">100%</Chip></td>
              <td><span className="lp-flash lp-flash--slow"><Chip tone="run">60% → 80%</Chip></span></td><td><Chip tone="mute">—</Chip></td>
            </tr>
            {PROGRESS.map(([name, cells]) => (
              <tr key={name}><td>{name}</td>{cells.map(([value, tone], i) => <td key={i}><Chip tone={tone}>{value}</Chip></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lp-entry lp-rise lp-d3">
        <Field label="Componente" value="Montante M-01" delay={3} />
        <Field label="Proceso" value="Soldadura" delay={3} />
        <Field label="Cantidad" value="6 und" delay={3} />
        <span className="lp-mini-btn lp-mini-btn--solid lp-rise lp-d4">Registrar</span>
      </div>
      <div className="lp-saved lp-rise lp-d5"><CheckBox size={15} icon={9} className="lp-checkbox--ok" />Avance guardado · registrado por Soldador 1 · 10:42</div>
    </AppWindow>
  )
}

const ERP_MODULES = ['Ventas', 'Compras', 'Tesorería', 'Inventario', 'Maestros']

/** Ventana del ERP: como en la aplicación, los módulos van en una barra superior. */
function ErpWindow({ url, active, crumb, title, badge, children }: { url: string; active: string; crumb: string; title: string; badge: ReactNode; children: ReactNode }) {
  return (
    <div className="lp-win lp-win--erp lp-fade">
      <div className="lp-win__bar"><i /><i /><i /><span className="lp-win__url">{url}</span><span className="lp-win__note">Datos de ejemplo</span></div>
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
    <ErpWindow url="erp.tsmcore.com/compras" active="Compras" crumb="Compras › Factura de proveedor" title="F002-00004581" badge={<Chip tone="ok">Registrada</Chip>}>
      <div className="lp-erp__facts lp-rise lp-d1">
        <span><em>Proveedor</em>Proveedor de ejemplo</span>
        <span><em>Almacén</em>Almacén principal</span>
        <span><em>Vence</em>30 días</span>
      </div>
      <div className="lp-tbl lp-rise lp-d2">
        <table>
          <thead><tr><th>Producto</th><th>Cant.</th><th>Valor unit.</th><th>Valor</th></tr></thead>
          <tbody>
            {PURCHASE.map(([name, qty, unit, total]) => <tr key={name}><td>{name}</td><td>{qty}</td><td>{unit}</td><td>{total}</td></tr>)}
          </tbody>
        </table>
        <div className="lp-tbl__sum"><span>Total con IGV</span><strong>S/ 15,894.60</strong></div>
      </div>
      <div className="lp-oks lp-rise lp-d4">
        {['Ingresó al kardex', 'Cuenta por pagar creada', 'Detracción aparte'].map((text) => <span key={text}><CheckBox size={15} icon={9} className="lp-checkbox--ok" />{text}</span>)}
      </div>
    </ErpWindow>
  )
}

function InvoiceAndCollect() {
  return (
    <ErpWindow url="erp.tsmcore.com/ventas" active="Ventas" crumb="Ventas › Comprobantes" title="F001-00000002" badge={<span className="lp-erp__chips"><Chip tone="ok">Emitida</Chip><Chip tone="warn">SUNAT: pendiente de envío</Chip></span>}>
      <div className="lp-erp__facts lp-rise lp-d1">
        <span><em>Cliente</em>Cliente de ejemplo</span>
        <span><em>Orden de trabajo</em>OT de ejemplo</span>
        <span><em>Forma de pago</em>Crédito · 30 días</span>
      </div>
      <div className="lp-erp__doc lp-rise lp-d2">
        <div className="lp-erp__line"><span>Fabricación de torre ventada de 30 m</span><strong>48,000.00</strong></div>
        <div className="lp-erp__totals">
          <span>IGV 18%</span><strong>8,640.00</strong>
          <span>Importe total</span><strong className="is-total">S/ 56,640.00</strong>
          <span>Detracción 12%</span><strong>6,796.80</strong>
        </div>
      </div>
      <div className="lp-saved lp-rise lp-d4"><CheckBox size={15} icon={9} className="lp-checkbox--ok" />Cobro en banco S/ 49,843.20 · pendiente S/ 0.00 · registrado por Tesorería</div>
    </ErpWindow>
  )
}

export const STEP_WINDOWS = [CreateOrder, ImportPacking, RecordProgress, PurchaseAndPay, InvoiceAndCollect]

export { Meter }
