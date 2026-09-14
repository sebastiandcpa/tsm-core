// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LoginPage } from './LoginPage'


function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}


afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})


describe('LoginPage', () => {
  it('uses the TSM Core split login composition', () => {
    const { container } = render(<LoginPage onLoginSuccess={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Bienvenido' })).toBeTruthy()
    expect(screen.getByText('Sistema MES')).toBeTruthy()
    expect(screen.getByText('Technology for Smart Manufacturing')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Del documento de origen al avance de planta.' })).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Flujo operativo' }).children).toHaveLength(4)
    expect(screen.getByText('Acceso restringido a personal autorizado')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Cambiar a tema/ })).toBeTruthy()
    // El logo dejó de ser un único PNG con fondo blanco horneado: ahora lleva
    // las dos variantes por tema que ya usaba el appbar, y el nombre accesible
    // vive en el contenedor para no anunciarlo dos veces.
    const mark = screen.getByRole('img', { name: 'TSM Core' })
    const variants = mark.querySelectorAll('img.login-brand__logo')
    expect(variants.length).toBe(2)
    expect(mark.querySelector('.login-brand__logo--light')).toBeTruthy()
    expect(mark.querySelector('.login-brand__logo--dark')).toBeTruthy()
    variants.forEach((img) => expect(img.getAttribute('aria-hidden')).toBe('true'))
    expect(container.querySelector('.login-brand')).toBeTruthy()
    expect(container.querySelector('.login-card')).toBeTruthy()
  })

  it('provides labeled username and password fields with autocomplete', () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />)

    expect(screen.getByLabelText('Usuario').getAttribute('autocomplete')).toBe('username')
    expect(screen.getByLabelText('Contraseña').getAttribute('autocomplete')).toBe('current-password')
  })

  it('shows one cascade loading state and disables submission', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
    const user = userEvent.setup()
    const { container } = render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect((screen.getByRole('button', { name: 'Ingresando' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText('Ingresando...')).toBeNull()
    expect(container.querySelectorAll('.login-cascade')).toHaveLength(1)
    expect(container.querySelectorAll('.login-cascade i')).toHaveLength(3)
  })

  it('shows the safe invalid credentials message from the API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(401, {
      error: { code: 'INVALID_CREDENTIALS', message: 'Usuario o contraseña incorrectos.' },
    })))
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Usuario o contraseña incorrectos.')
  })

  it('shows the temporary lock message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(429, {
      error: { code: 'LOGIN_LOCKED', message: 'Demasiados intentos. Inténtalo nuevamente en unos minutos.' },
    })))
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Demasiados intentos')
  })

  it('opens an accessible forgot-password dialog', async () => {
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }))

    const dialog = screen.getByRole('dialog', { name: 'Solicitar restablecimiento de contraseña' })
    expect(within(dialog).getByLabelText('Usuario')).toBe(document.activeElement)
    expect(within(dialog).getByRole('button', { name: 'Cerrar solicitud' })).toBeTruthy()
  })

  it('shows the generic reset confirmation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(202, {
      data: { message: 'Si la cuenta existe, se registró una solicitud de restablecimiento.' },
    })))
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Usuario'), 'cualquier-cuenta')
    await user.click(within(dialog).getByRole('button', { name: 'Enviar solicitud' }))

    expect((await within(dialog).findByRole('status')).textContent).toContain('Si la cuenta existe')
  })

  it('exposes the password eye to keyboard and updates its accessible name', async () => {
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    const password = screen.getByLabelText('Contraseña')
    const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' })

    expect(password.getAttribute('type')).toBe('password')
    await user.click(toggle)
    expect(password.getAttribute('type')).toBe('text')
    expect(screen.getByRole('button', { name: 'Ocultar contraseña' })).toBeTruthy()
  })

  it('submits from Enter in the password field', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(401, {
      error: { code: 'INVALID_CREDENTIALS', message: 'Usuario o contraseña incorrectos.' },
    }))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'wrong{Enter}')

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  })

  it('renders the forced password change state', () => {
    render(<LoginPage initialMode="change-password" onLoginSuccess={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Crea una nueva contraseña' })).toBeTruthy()
    expect(screen.getByLabelText('Nueva contraseña').getAttribute('autocomplete')).toBe('new-password')
    expect(screen.getByLabelText('Confirmar contraseña')).toBeTruthy()
  })
})
