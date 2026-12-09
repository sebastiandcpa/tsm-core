// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LandingPage from './LandingPage'
import { STEP_AUTO_MS } from './HowItWorks'
import { DEMO_TICK_MS } from './demoTimeline'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const stepButton = (name: string) => screen.getByRole('button', { name: new RegExp(name) })

describe('landing pública', () => {
  it('presenta la familia MES + ERP con su acceso', () => {
    const { container } = render(<LandingPage />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('La planta y la oficina, en un solo sistema.')
    for (const link of screen.getAllByRole('link', { name: /Ingresar al MES/ })) expect(link.getAttribute('href')).toBe('/login')
    // «Ingresar» ofrece las dos entradas de la familia: el MES y el ERP (aún próximo).
    const menu = container.querySelector('.lp-ingreso')!
    expect(within(menu as HTMLElement).getByRole('link', { name: /TSM Core MES/ }).getAttribute('href')).toBe('/login')
    expect(menu.textContent).toContain('TSM Core ERP')
    expect(menu.textContent).toContain('Próximamente')
    expect(within(menu as HTMLElement).queryByRole('link', { name: /TSM Core ERP/ })).toBeNull()
    expect(container.querySelector('.lp-top .lp-brand__label')?.textContent).toBe('MES y ERP parametalmecánica')
  })

  it('cada necesidad responde y abre su paso en «Cómo funciona»', () => {
    render(<LandingPage />)
    const card = screen.getByRole('heading', { name: 'Saber quién te debe y cuánto' }).closest('article')!
    expect(within(card).getByText('Oficina')).toBeTruthy()
    const link = within(card).getByRole('link', { name: 'Verlo en el paso 5 →' })
    expect(link.getAttribute('href')).toBe('#funciona')
    fireEvent.click(link)
    expect(stepButton('Factura y cobra').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('F001-00000002')).toBeTruthy()
    // Elegido a mano, ya no avanza solo.
    act(() => { vi.advanceTimersByTime(STEP_AUTO_MS * 2) })
    expect(stepButton('Factura y cobra').getAttribute('aria-pressed')).toBe('true')
  })

  it('los pasos avanzan solos y se pueden elegir', () => {
    render(<LandingPage />)
    expect(stepButton('Crea la OT').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Nueva orden de trabajo')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(STEP_AUTO_MS) })
    expect(stepButton('Importa el packing list').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('packing-list-torre.xlsx')).toBeTruthy()
    fireEvent.click(stepButton('Registra compras y paga'))
    expect(screen.getByText('F002-00004581')).toBeTruthy()
    // Los pasos del ERP se distinguen de los del MES.
    expect(screen.getAllByText('ERP', { selector: '.lp-how__sys' })).toHaveLength(2)
    expect(screen.queryByText('packing-list-torre.xlsx')).toBeNull()
  })

  it('las pestañas de «Por qué» cambian el panel y se recorren con flechas', () => {
    render(<LandingPage />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Hecho para metalmecánica', 'La OT como raíz', 'Cada quien, lo suyo'])
    fireEvent.click(tabs[2])
    expect(screen.getByRole('tabpanel').textContent).toContain('Quién, qué, cuándo, y solo lo que le toca.')
    fireEvent.keyDown(tabs[2], { key: 'ArrowRight' })
    expect(screen.getAllByRole('tab')[0].getAttribute('aria-selected')).toBe('true')
  })

  it('el comparador se mueve solo hasta que alguien lo usa', () => {
    const { container } = render(<LandingPage />)
    const after = container.querySelector('.lp-cmp__after') as HTMLElement
    expect(after.classList.contains('lp-sweep')).toBe(true)
    fireEvent.change(screen.getByRole('slider', { name: 'Comparar la planta sin TSM Core y con TSM Core' }), { target: { value: '20' } })
    expect(after.classList.contains('lp-sweep')).toBe(false)
    expect(after.style.clipPath).toBe('inset(0 0 0 20%)')
  })

  it('la portada registra avance de ejemplo cada pocos segundos', () => {
    render(<LandingPage />)
    expect(screen.getByText('Foto de planta')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(DEMO_TICK_MS) })
    expect(screen.getByText('Corte registrado')).toBeTruthy()
    expect(screen.getAllByText('Datos de ejemplo').length).toBeGreaterThan(0)
  })

  it('no repite contenido ni promete lo que falta: el pie sin «Ingresar» ni «Preguntas»', () => {
    const { container } = render(<LandingPage />)
    expect(screen.queryByText('Listo para crecer a ERP')).toBeNull()
    expect(screen.getAllByText('ERP de gestión')).toHaveLength(1)
    // El ERP aún no está en línea y SUNAT aún no recibe los comprobantes.
    expect(container.querySelector('.lp-fam__sys--erp')?.textContent).toContain('Próximamente en línea')
    expect(within(container.querySelector('#soluciones') as HTMLElement).queryByRole('link', { name: /Ingresar al ERP/ })).toBeNull()
    const questions = [...container.querySelectorAll('#faq h3')].map((item) => item.textContent)
    expect(questions).toHaveLength(9)
    expect(new Set(questions).size).toBe(questions.length)
    const footer = within(container.querySelector('footer')!)
    expect(footer.getAllByRole('link').map((link) => link.textContent)).toEqual(['Cómo funciona', 'Dos sistemas'])
  })
})
