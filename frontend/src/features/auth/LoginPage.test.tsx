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
  it('ofrece volver a la landing, pero no en el cambio obligatorio de contraseña', () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/')
    cleanup()
    render(<LoginPage onLoginSuccess={vi.fn()} initialMode="change-password" />)
    expect(screen.queryByRole('link', { name: 'Volver al inicio' })).toBeNull()
  })

  it('uses a focused light TSM Core login composition', () => {
    const { container } = render(<LoginPage onLoginSuccess={vi.fn()} />)

    expect(screen.getByRole('heading', { name: /^Buen(os días|as tardes|as noches)$/ })).toBeTruthy()
    // Dos líneas en el lado oscuro, pero el lema se lee completo y con espacio.
    expect(container.querySelector('.login-brand p')?.textContent).toBe('Manufacturing Execution System')
    expect(screen.queryByText('Del documento de origen al avance de planta.')).toBeNull()
    expect(screen.queryByText('Acceso restringido a personal autorizado')).toBeNull()
    expect(screen.queryByRole('button', { name: /Cambiar a tema/ })).toBeNull()
    const mark = screen.getByRole('img', { name: 'TSM Core' })
    expect(mark.querySelectorAll('img.login-brand__logo')).toHaveLength(1)
    expect(mark.querySelector('img')?.getAttribute('aria-hidden')).toBe('true')
    expect(mark.querySelector('img')?.getAttribute('src')).toContain('tsm-core-logo-dark')
    expect(mark.querySelector('source')?.getAttribute('srcset')).toContain('tsm-core-logo-light')
    expect(container.querySelector('.login-brand')).toBeTruthy()
    expect(container.querySelector('.login-card')).toBeTruthy()
  })

  it('greets by the local hour with the date of today', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 9, 2, 9, 25))
      render(<LoginPage onLoginSuccess={vi.fn()} />)
      expect(screen.getByRole('heading', { name: 'Buenos días' })).toBeTruthy()
      expect(screen.getByText(/Viernes 2 de octubre ·/).textContent).toBe('Viernes 2 de octubre · 09:25')
      cleanup()

      vi.setSystemTime(new Date(2026, 9, 2, 15, 0))
      render(<LoginPage onLoginSuccess={vi.fn()} />)
      expect(screen.getByRole('heading', { name: 'Buenas tardes' })).toBeTruthy()
      cleanup()

      // La madrugada todavía es de noche.
      vi.setSystemTime(new Date(2026, 9, 3, 2, 10))
      render(<LoginPage onLoginSuccess={vi.fn()} />)
      expect(screen.getByRole('heading', { name: 'Buenas noches' })).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('provides labeled username and password fields with autocomplete', () => {
    render(<LoginPage onLoginSuccess={vi.fn()} />)

    expect(screen.getByLabelText('Usuario').getAttribute('autocomplete')).toBe('username')
    expect(screen.getByLabelText('Contraseña').getAttribute('autocomplete')).toBe('current-password')
  })

  it('marks the plate as working while verifying and disables submission', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    const button = screen.getByRole('button', { name: 'Verificando acceso' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.classList.contains('is-pending')).toBe(true)
    expect(screen.getByRole('status').textContent).toBe('Verificando acceso')
  })

  it('confirms access and only then enters', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, {
      data: { authenticated: true, credential_change_required: false, user: { id: 1, display_name: 'Ana', roles: [], permissions: [] } },
    })))
    const onLoginSuccess = vi.fn()
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={onLoginSuccess} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    const button = await screen.findByRole('button', { name: 'Acceso aprobado' }) as HTMLButtonElement
    expect(button.classList.contains('is-success')).toBe(true)
    // La contraseña no queda en el campo durante la confirmación.
    expect((screen.getByLabelText('Contraseña') as HTMLInputElement).value).toBe('')
    expect(onLoginSuccess).not.toHaveBeenCalled()
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledTimes(1), { timeout: 2000 })
  })

  it('clears and refocuses the password after a failed attempt', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(401, {
      error: { code: 'INVALID_CREDENTIALS', message: 'Usuario o contraseña incorrectos.' },
    })))
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    await screen.findByRole('alert')
    const password = screen.getByLabelText('Contraseña') as HTMLInputElement
    expect(password.value).toBe('')
    expect((screen.getByLabelText('Usuario') as HTMLInputElement).value).toBe('viewer')
    await waitFor(() => expect(document.activeElement).toBe(password))
    const button = screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement
    expect(button.disabled).toBe(false)
    expect(button.classList.contains('is-idle')).toBe(true)
  })

  it('warns when Caps Lock is on while typing a password', async () => {
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    const password = screen.getByLabelText('Contraseña')
    await user.click(password)
    await user.keyboard('{CapsLock}a')

    const hint = await screen.findByText('Bloq Mayús activado')
    expect(password.getAttribute('aria-describedby')).toBe(hint.id)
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

  it('counts down the lock and blocks only the locked username', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(429, {
      error: { code: 'LOGIN_LOCKED', message: 'Demasiados intentos fallidos.', retry_after_seconds: 900 },
    })))
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.type(screen.getByLabelText('Usuario'), 'viewer')
    await user.type(screen.getByLabelText('Contraseña'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Podrás intentarlo nuevamente en 15:00')
    expect(alert.textContent).toContain('15 minutos')
    const submit = screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)

    await user.type(screen.getByLabelText('Usuario'), '2')
    expect(submit.disabled).toBe(false)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('opens an accessible forgot-password dialog', async () => {
    const user = userEvent.setup()
    render(<LoginPage onLoginSuccess={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }))

    const dialog = screen.getByRole('dialog', { name: 'Solicitar restablecimiento de contraseña' })
    expect(within(dialog).getByLabelText('Usuario')).toBe(document.activeElement)
    expect(within(dialog).getByRole('button', { name: 'Cerrar solicitud' })).toBeTruthy()
    expect(within(dialog).queryByText(/administrador del sistema/i)).toBeNull()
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

  it('keeps the assembly scene still until the viewer asks for motion', async () => {
    window.localStorage.removeItem('tsm.loginMotion')
    const user = userEvent.setup()
    const { container } = render(<LoginPage onLoginSuccess={vi.fn()} />)
    const scene = container.querySelector('.login-art') as SVGElement
    expect(scene.classList.contains('is-animated')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Animar' }))
    expect(scene.classList.contains('is-animated')).toBe(true)
    expect(screen.getByRole('button', { name: 'Pausar' }).getAttribute('aria-pressed')).toBe('true')
    expect(window.localStorage.getItem('tsm.loginMotion')).toBe('on')
  })

  it('renders the forced password change state', () => {
    render(<LoginPage initialMode="change-password" onLoginSuccess={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Crea una nueva contraseña' })).toBeTruthy()
    expect(screen.getByLabelText('Nueva contraseña').getAttribute('autocomplete')).toBe('new-password')
    expect(screen.getByLabelText('Confirmar contraseña')).toBeTruthy()
  })
})
