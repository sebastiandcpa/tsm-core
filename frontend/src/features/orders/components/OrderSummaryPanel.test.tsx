// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { OrderSummaryPanel } from './OrderSummaryPanel'
import type { OrderSummary } from '../types'

afterEach(cleanup)

const order = {
  number: '2026-0126',
  client: 'CORFAMET',
  description: 'Monopolo',
  status: 'En Proceso',
  dates: { start: '2026-09-09', end: '2026-09-15' },
  fechas: {
    fecha_creacion: '2026-09-02',
    fecha_creacion_estimada: false,
    fecha_inicio_fabricacion_real: null,
    fecha_fin_fabricacion_real: null,
    fecha_inicio_fabricacion_configurada: '2026-09-09',
    fecha_fin_fabricacion_configurada: null,
    fecha_termino_documental: '2026-09-15',
    fecha_termino_documental_incierta: false,
    fecha_despacho_planificada: null,
    fecha_despacho_real: null,
  },
  origin: { doc_fecha_inicio: '2026-09-02' },
} as OrderSummary

describe('fechas del resumen de la OT', () => {
  it('presenta datos generales antes que fechas y distingue el plazo documental de fabricación', () => {
    render(<OrderSummaryPanel order={order} />)
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Datos generales', 'Fechas clave'])
    const dates = screen.getByRole('heading', { name: 'Fechas clave' }).parentElement as HTMLElement
    const rows = within(dates).getAllByRole('term').map((term) => ({
      label: term.textContent,
      value: term.nextElementSibling?.textContent,
    }))

    expect(rows).toContainEqual({ label: 'Inicio documental', value: '02/09/2026' })
    expect(rows).not.toContainEqual(expect.objectContaining({ label: 'Creación' }))
    expect(rows).toContainEqual({ label: 'Inicio de fabricación', value: '09/09/2026' })
    expect(rows).toContainEqual({ label: 'Término de fabricación', value: 'Por definir' })
    expect(rows).toContainEqual({ label: 'Despacho planificado', value: 'Por definir' })
    expect(rows).toContainEqual({ label: 'Término documental', value: '15/09/2026' })
  })
})
