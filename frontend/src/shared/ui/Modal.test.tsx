// @vitest-environment jsdom
import { useRef, useState } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Modal, useDialogChrome } from './Modal'

afterEach(() => { cleanup(); document.body.style.overflow = '' })

describe('teclado y capas de los diálogos', () => {
  it('Shift+Tab desde el contenedor inicial va al último control visible', async () => {
    const actor = userEvent.setup()
    render(<Modal label="Edición" onClose={() => undefined}>
      <button>Primero</button><button disabled>Desactivado</button>
      <div hidden><button>Oculto</button></div>
      <div style={{ display: 'none' }}><button>También oculto</button></div>
      <details><summary>Opciones adicionales</summary><button>Dentro de sección cerrada</button></details>
      <button>Último</button><button tabIndex={-1}>Sin tabulación</button>
    </Modal>)
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    await actor.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Último' }))
    await actor.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Primero' }))
    await actor.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Último' }))
  })

  it('un diálogo sin controles conserva el foco en ambos sentidos', async () => {
    const actor = userEvent.setup()
    render(<><button>Fondo</button><Modal label="Información" onClose={() => undefined}><p>Información</p></Modal></>)
    await actor.tab()
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    await actor.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
  })

  it('aísla el fondo, redirige el foco externo y restaura foco y desplazamiento al cerrar', async () => {
    const actor = userEvent.setup()
    document.body.style.overflow = 'auto'
    function Example() {
      const [open, setOpen] = useState(false)
      return <><button onClick={() => setOpen(true)}>Abrir</button>{open && <Modal label="Edición" onClose={() => setOpen(false)}><button>Cerrar dentro</button></Modal>}</>
    }
    render(<Example />)
    const trigger = screen.getByRole('button', { name: 'Abrir' })
    await actor.click(trigger)
    expect(trigger.hasAttribute('inert')).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    trigger.focus()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cerrar dentro' }))
    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger.hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(document.body.style.overflow).toBe('auto')
  })

  it('Escape cierra solamente el diálogo superior y mantiene aislado el fondo', async () => {
    const actor = userEvent.setup()
    const closeOuter = vi.fn()
    function Example() {
      const [inner, setInner] = useState(false)
      return <><button>Fondo</button><Modal label="Principal" onClose={closeOuter}>
        <button onClick={() => setInner(true)}>Abrir segundo</button>
        {inner && <Modal label="Secundario" onClose={() => setInner(false)}><button>Acción secundaria</button></Modal>}
      </Modal></>
    }
    render(<Example />)
    await actor.click(screen.getByRole('button', { name: 'Abrir segundo' }))
    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Secundario' })).toBeNull()
    expect(closeOuter).not.toHaveBeenCalled()
    expect(document.body.style.overflow).toBe('hidden')
    expect(screen.getByRole('button', { name: 'Fondo' }).hasAttribute('inert')).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Abrir segundo' }))
    await actor.keyboard('{Escape}')
    expect(closeOuter).toHaveBeenCalledOnce()
  })

  it('no cierra con Escape mientras está guardando', async () => {
    const close = vi.fn()
    render(<Modal label="Guardando" busy onClose={close}><button>Esperar</button></Modal>)
    await userEvent.setup().keyboard('{Escape}')
    expect(close).not.toHaveBeenCalled()
  })

  it('un panel no modal permite tabular fuera y no bloquea el fondo', async () => {
    function Panel() {
      const ref = useRef<HTMLDivElement>(null)
      useDialogChrome(ref, { onClose: () => undefined, modal: false })
      return <><button>Antes</button><div ref={ref} tabIndex={-1}><button>Dentro</button></div><button>Después</button></>
    }
    render(<Panel />)
    await userEvent.setup().tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Antes' }))
    expect(document.body.style.overflow).toBe('')
    expect(document.querySelector('[inert]')).toBeNull()
  })
})
