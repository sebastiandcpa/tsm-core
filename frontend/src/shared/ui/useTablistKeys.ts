import { useCallback } from 'react'

/**
 * Navegación por teclado de un conjunto de pestañas.
 *
 * Declarar `role="tab"` promete a la tecnología asistiva el patrón de WAI-ARIA:
 * las flechas mueven entre pestañas y sólo la activa participa del orden de
 * tabulación. Los seis tablists de la aplicación anunciaban el rol sin cumplir
 * ninguna de las dos cosas, así que cruzar las pestañas de una OT costaba cinco
 * pulsaciones de Tab y las flechas no hacían nada.
 *
 * La lógica es la misma que `OperationalMatrix` ya aplicaba a su menú de fila;
 * aquí se generaliza para no volver a escribirla por pantalla.
 */
export function useTablistKeys() {
  return useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const list = event.currentTarget
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'))
    if (tabs.length === 0) return
    const current = tabs.indexOf(document.activeElement as HTMLElement)
    if (current === -1) return
    event.preventDefault()
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown'
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : forward
          ? (current + 1) % tabs.length
          : (current <= 0 ? tabs.length - 1 : current - 1)
    // Mover el foco activa la pestaña: todos los paneles de TSM Core ya están
    // montados o se cargan igual al hacer clic, así que la activación
    // automática no dispara trabajo que el usuario no haya pedido.
    tabs[next]?.focus()
    tabs[next]?.click()
  }, [])
}

/**
 * `tabIndex` de una pestaña dentro del patrón: sólo la seleccionada es un
 * punto de parada; a las demás se llega con las flechas.
 */
export function tabStop(selected: boolean): 0 | -1 {
  return selected ? 0 : -1
}
