// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '../../app/layouts/AppShell'
import { clearDiagnostics } from '../../shared/diagnostics'
import type { CurrentUser } from '../../shared/types'


type Call = { url: string; init?: RequestInit }
let calls: Call[] = []

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(() => {
  calls = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.endsWith('/api/v1/support/reports') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      return json({ data: { id: 9, type: body.type, state: 'NUEVO', description: body.description } }, 201)
    }
    if (url.includes('/api/v1/onboarding/')) return json({ data: { bienvenida: { pending: false, version: 1 } } })
    return json({ error: { code: 'X', message: 'x' } }, 500)
  }))
})

afterEach(() => {
  cleanup()
  clearDiagnostics()
  vi.unstubAllGlobals()
})

const base: CurrentUser = {
  id: 4, display_name: 'Luis Rojas', roles: ['produccion_planta'],
  permissions: ['ot.view', 'production.labor.view', 'production.labor.manage'],
}

function renderShell(user: CurrentUser, path = '/orders/2026-0121?section=photos') {
  return render(<MemoryRouter initialEntries={[path]}><AppShell user={user}><p>Contenido</p></AppShell></MemoryRouter>)
}

describe('Ayuda: reportar', () => {
  it('conserva un reporte al cancelar su cierre y solo lo descarta con confirmación', async () => {
    const actor = userEvent.setup()
    renderShell(base)
    await actor.click(screen.getByRole('button', { name: 'Ayuda' }))
    await actor.click(screen.getByRole('button', { name: /Reportar un problema/ }))
    await actor.click(screen.getByRole('button', { name: /Algo no funciona/ }))
    await actor.type(screen.getByLabelText('¿Qué pasó?'), 'La OT no muestra el documento adjunto.')
    const pending = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(pending)
    expect(pending.defaultPrevented).toBe(true)
    await actor.keyboard('{Escape}')
    await screen.findByRole('dialog', { name: '¿Descartar este reporte?' })
    await actor.keyboard('{Escape}')
    expect((screen.getByLabelText('¿Qué pasó?') as HTMLTextAreaElement).value).toBe('La OT no muestra el documento adjunto.')
    await actor.click(within(screen.getByRole('dialog', { name: 'Algo no funciona' })).getByRole('button', { name: 'Cerrar' }))
    await actor.click(screen.getByRole('button', { name: 'Descartar reporte' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const clean = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)
    expect(calls.some(call => call.url.endsWith('/support/reports') && call.init?.method === 'POST')).toBe(false)
  })

  it('reporta desde cualquier pantalla con el contexto depurado y una clave de reintento', async () => {
    const actor = userEvent.setup()
    renderShell(base)

    await actor.click(screen.getByRole('button', { name: 'Ayuda' }))
    await actor.click(screen.getByRole('button', { name: /Reportar un problema/ }))
    const dialog = screen.getByRole('dialog', { name: '¿Qué quieres reportar?' })
    await actor.click(within(dialog).getByRole('button', { name: /Está lento o no carga/ }))

    const text = screen.getByLabelText('¿Qué está lento?')
    await actor.type(text, 'La OT tarda en abrir.')
    expect((screen.getByLabelText('¿Sobre qué parte del sistema?') as HTMLSelectElement).value).toBe('Órdenes de trabajo')
    await actor.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(await screen.findByText('Gracias, lo recibimos.')).toBeTruthy()
    const post = calls.find((call) => call.url.endsWith('/api/v1/support/reports'))!
    const body = JSON.parse(String(post.init!.body))
    expect(body.type).toBe('LENTITUD')
    expect(body.description).toBe('La OT tarda en abrir.')
    expect(body.idempotency_key).toBeTruthy()
    expect(body.context.module).toBe('Órdenes de trabajo')
    expect(body.context.path).toBe('/orders/2026-0121')
    expect(JSON.stringify(body.context)).not.toContain('section=photos')
  })

  it('propone la pantalla actual pero deja elegir otro módulo de los que tiene', async () => {
    const actor = userEvent.setup()
    renderShell(base, '/profile')
    await actor.click(screen.getByRole('button', { name: 'Ayuda' }))
    await actor.click(screen.getByRole('button', { name: /Proponer una mejora/ }))

    const module = screen.getByLabelText('¿Sobre qué parte del sistema?') as HTMLSelectElement
    expect(module.value).toBe('Mi perfil')
    expect([...module.options].map((option) => option.textContent)).toEqual([
      'Órdenes de trabajo', 'Tareo de producción', 'Mi perfil', 'General o no estoy seguro',
    ])
    await actor.selectOptions(module, 'Tareo de producción')
    await actor.type(screen.getByLabelText('¿Qué propones?'), 'Copiar el tareo del día anterior.')
    await actor.click(screen.getByRole('button', { name: 'Enviar' }))

    await screen.findByText('Gracias, lo recibimos.')
    const post = calls.find((call) => call.url.endsWith('/api/v1/support/reports'))!
    const body = JSON.parse(String(post.init!.body))
    expect(body.context.module).toBe('Tareo de producción')
    expect(body.context.path).toBe('/profile')
  })

  it('proponer una mejora entra directo al texto', async () => {
    const actor = userEvent.setup()
    renderShell(base)
    await actor.click(screen.getByRole('button', { name: 'Ayuda' }))
    await actor.click(screen.getByRole('button', { name: /Proponer una mejora/ }))
    expect(screen.getByLabelText('¿Qué propones?')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('la bandeja sólo aparece para quien atiende el buzón', async () => {
    const actor = userEvent.setup()
    renderShell({ ...base, permissions: [...base.permissions, 'support.manage'] })
    await actor.click(screen.getByRole('button', { name: 'Ayuda' }))
    expect(screen.getByRole('link', { name: /Bandeja de soporte/ }).getAttribute('href')).toBe('/settings?section=support')
    cleanup()
    renderShell(base)
    await actor.click(screen.getByRole('button', { name: 'Ayuda' }))
    expect(screen.queryByRole('link', { name: /Bandeja de soporte/ })).toBeNull()
  })
})

describe('recorrido de bienvenida', () => {
  it('una cuenta nueva lo ve al entrar; omitirlo queda registrado', async () => {
    const actor = userEvent.setup()
    renderShell({ ...base, onboarding: { bienvenida: { pending: true, version: 1 } } })

    const card = await screen.findByRole('dialog', { name: 'Te damos la bienvenida, Luis' })
    expect(within(card).getByText('Paso 1 de 6')).toBeTruthy()
    await actor.click(within(card).getByRole('button', { name: 'Empezar' }))
    expect(screen.getByRole('dialog', { name: 'Órdenes de trabajo' })).toBeTruthy()
    await actor.click(screen.getByRole('button', { name: 'Omitir recorrido' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(calls.some((call) => call.url.endsWith('/api/v1/onboarding/bienvenida'))).toBe(true))
    const finish = calls.find((call) => call.url.endsWith('/api/v1/onboarding/bienvenida'))!
    expect(JSON.parse(String(finish.init!.body))).toEqual({ outcome: 'skipped' })
  })

  it('una cuenta existente no lo ve sola; repetirlo desde Ayuda no escribe nada', async () => {
    const actor = userEvent.setup()
    renderShell({ ...base, onboarding: { bienvenida: { pending: false, version: 1 } } })
    await new Promise((resolve) => window.requestAnimationFrame(() => resolve(null)))
    expect(screen.queryByRole('dialog')).toBeNull()

    await actor.click(screen.getByRole('button', { name: 'Ayuda' }))
    await actor.click(screen.getByRole('button', { name: /Ver el recorrido/ }))
    const card = screen.getByRole('dialog', { name: 'Te damos la bienvenida, Luis' })
    await actor.click(within(card).getByRole('button', { name: 'Empezar' }))
    for (let step = 2; step < 6; step += 1) await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    await actor.click(screen.getByRole('button', { name: 'Terminar' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls.some((call) => call.url.includes('/api/v1/onboarding/'))).toBe(false)
  })
})
