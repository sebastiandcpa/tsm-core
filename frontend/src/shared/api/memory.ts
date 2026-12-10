/**
 * Memoria corta de lo último que mostró cada pantalla, para volver a ella sin esperar: la pantalla dibuja lo que
 * recuerda y al mismo tiempo pide los datos nuevos, que reemplazan a los viejos al llegar. Vive solo en esta pestaña
 * (se pierde al recargar) y se vacía con cualquier cambio que se guarde (ver client.ts), para no mostrar algo que el
 * mismo usuario acaba de modificar.
 */
const MAX_ENTRIES = 40
const store = new Map<string, unknown>()

export function remember<T>(key: string, value: T): T {
  store.delete(key)
  store.set(key, value)
  if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string)
  return value
}

export function recall<T>(key: string): T | undefined {
  return store.get(key) as T | undefined
}

export function forgetAll() {
  store.clear()
}
