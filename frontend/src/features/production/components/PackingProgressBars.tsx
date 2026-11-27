import { stateLabels, type PieceState, type ProgressSummary } from '../packingProgress'

export const formatProgressNumber = (value: number | string | null, decimals = 4) => value == null
  ? 'S/D' : Number(value).toLocaleString('es-PE', { maximumFractionDigits: decimals })

function percent(value: number | null) {
  return value == null ? 'S/D' : `${value.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`
}

const reportLabels = { pending: 'Pendiente', fabrication: 'Fabricación', ready: 'Listo', galvanized: 'Galvanizado', complete: 'Completo' }

export function PackingProgressBars({ summary, report = false }: { summary: ProgressSummary; report?: boolean }) {
  const states = report
    ? Object.entries(reportLabels).filter(([key]) => summary.groups[key]).map(([key, label]) => ({ key, label, value: summary.groups[key] }))
    : (Object.keys(stateLabels) as PieceState[]).map(key => ({ key, label: stateLabels[key], value: summary.states[key] }))
  return <>
    <div className="packing-progress__bars">
      {(['quantity', 'weight'] as const).map(metric => <section key={metric} aria-label={metric === 'quantity' ? 'Distribución por cantidad' : 'Distribución por peso'}>
        <div className="packing-progress__metric-heading">
          <h3>{metric === 'quantity' ? (report ? 'Por cantidad de piezas' : 'Por cantidad') : (report ? 'Por peso del alcance' : 'Por peso')}</h3>
          {report && <strong>{formatProgressNumber(summary[metric], metric === 'quantity' ? 0 : 2)} {metric === 'quantity' ? 'und.' : 'kg'}</strong>}
        </div>
        {metric === 'weight' && !(Number(summary.weight) > 0) ? <p>Sin datos de peso</p> : <>
          <div className="packing-progress__bar" aria-hidden="true">
            {states.map(({ key, value }) => <span key={key} className={`packing-progress__${key}`} style={{ width: `${value[`${metric}_percent`] ?? 0}%` }}
              data-label={report && (value[`${metric}_percent`] ?? 0) >= 12 ? percent(value[`${metric}_percent`]) : undefined} />)}
          </div>
          <div className="packing-progress__keys">
            {states.map(({ key, value, label }) => <span key={key}>
              <i className={`packing-progress__${key}`} aria-hidden="true" />{label} <b>{percent(value[`${metric}_percent`])}</b>
              <small>{formatProgressNumber(value[metric], 2)}{metric === 'weight' ? ' kg' : ' piezas'}</small>
            </span>)}
          </div>
        </>}
      </section>)}
    </div>
    {!summary.coverage_complete && <p className="packing-progress__coverage">
      Cobertura de peso incompleta. Peso S/D en {summary.missing_weight_codes} {summary.missing_weight_codes === 1 ? 'código' : 'códigos'}
      {summary.missing_weight_quantity !== undefined && ` (${summary.missing_weight_quantity} de ${summary.quantity} piezas)`}. El porcentaje por peso cubre los códigos con peso registrado.
    </p>}
  </>
}
