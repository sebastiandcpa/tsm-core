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

const TAREO = [
  ['Soldador 1', 'Soldadura', 'Montante M-01', '07:02', '16:05', '8.0'],
  ['Soldador 2', 'Soldadura', 'Montante M-01', '07:05', '16:00', '8.0'],
  ['Armador 1', 'Armado', 'Diagonal D-07', '07:10', '15:40', '7.5'],
  ['Cortador 1', 'Corte', 'Placa base PB-01', '06:58', '16:01', '8.0'],
]

function StaffAndTimesheet() {
  return (
    <AppWindow url="mes.tsmcore.com/tareo" active="Tareo" crumb="Tareo › 02/12" title="Personal y tareo del día" badge={<Chip tone="ok">Marcador biométrico</Chip>}>
      <div className="lp-tbl lp-rise lp-d1">
        <table>
          <thead><tr><th>Persona</th><th>Proceso</th><th>Componente</th><th>Entrada</th><th>Salida</th><th>Horas</th></tr></thead>
          <tbody>
            {TAREO.map(([person, process, part, start, end, hours]) => (
              <tr key={person}><td>{person}</td><td>{process}</td><td>{part}</td><td>{start}</td><td>{end}</td><td><strong>{hours}</strong></td></tr>
            ))}
          </tbody>
        </table>
        <div className="lp-tbl__sum"><span>Horas cargadas a la OT</span><strong>31.5 h</strong></div>
      </div>
      <p className="lp-win__hint lp-rise lp-d4">Dos personas en el mismo proceso comparten una sola fila de avance.</p>
    </AppWindow>
  )
}

function Report() {
  return (
    <AppWindow url="mes.tsmcore.com/reportes/avance" active="Reportes" crumb="Reportes › Avance por OT" title="Informe de avance · OT de ejemplo" badge={<span className="lp-mini-btn lp-mini-btn--solid">Exportar informe</span>}>
      <div className="lp-kpis">
        {[['Avance general', '64%'], ['Componentes listos', '12 de 30'], ['Fotos de planta', '24']].map(([label, value], i) => (
          <div key={label} className={`lp-kpi lp-rise lp-d${i + 1}`}><span>{label}</span><strong>{value}</strong></div>
        ))}
      </div>
      <div className="lp-tbl lp-rise lp-d3">
        <table>
          <thead><tr><th>Proceso</th><th>Avance</th><th>Última actualización</th></tr></thead>
          <tbody>
            <tr><td>Corte</td><td><Meter value={96} color="#16a36a" /></td><td>Hoy 09:15</td></tr>
            <tr><td>Soldadura</td><td><Meter value={64} color="#1e4fa3" /></td><td>Hoy 10:42</td></tr>
            <tr><td>Galvanizado</td><td><Meter value={31} color="#3aa8f0" /></td><td>Ayer 17:30</td></tr>
          </tbody>
        </table>
      </div>
      <div className="lp-win__foot lp-rise lp-d5"><span>Generado con los datos registrados en planta.</span><span className="lp-mini-btn">Página de seguimiento</span></div>
    </AppWindow>
  )
}

export const STEP_WINDOWS = [CreateOrder, ImportPacking, RecordProgress, StaffAndTimesheet, Report]

export { Meter }
