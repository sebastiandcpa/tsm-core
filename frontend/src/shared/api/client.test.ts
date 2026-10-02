// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiClientError, deleteJson, getJson, mutationHeaders, patchJson, postFormData, postJson, putJson } from './client'
import { clearDiagnostics, recentRequests } from '../diagnostics'

function ok(body: unknown = { data: null }): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  } as Response
}

function setToken(value: string) {
  document.cookie = `XSRF-TOKEN=${value}; path=/`
}

function clearCookies() {
  for (const entry of document.cookie.split('; ')) {
    const name = entry.split('=')[0]
    if (name) document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`
  }
}

afterEach(() => {
  clearCookies()
  vi.unstubAllGlobals()
})

describe('contrato CSRF del cliente', () => {
  it('adjunta el token publicado por Flask a cada mutacion', async () => {
    setToken('token-de-prueba')
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ok())
    vi.stubGlobal('fetch', fetchMock)

    await postJson('/api/x', {})
    await putJson('/api/x', {})
    await patchJson('/api/x', {})
    await deleteJson('/api/x')
    await postFormData('/api/x', new FormData())

    expect(fetchMock).toHaveBeenCalledTimes(5)
    for (const call of fetchMock.mock.calls) {
      const headers = (call[1] as RequestInit).headers as Record<string, string>
      expect(headers['X-CSRFToken']).toBe('token-de-prueba')
    }
  })

  it('no fija Content-Type en multipart: el navegador debe poner el boundary', async () => {
    setToken('token-de-prueba')
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ok())
    vi.stubGlobal('fetch', fetchMock)

    await postFormData('/api/seguimiento/1/documentos/planos/subir', new FormData())

    const headers = (fetchMock.mock.calls[0]![1] as RequestInit).headers as Record<string, string>
    expect(headers['X-CSRFToken']).toBe('token-de-prueba')
    expect(headers['Content-Type']).toBeUndefined()
  })

  it('las lecturas no envian el token', async () => {
    setToken('token-de-prueba')
    expect(mutationHeaders()).toEqual({ 'X-CSRFToken': 'token-de-prueba' })
  })

  it('sin cookie la peticion sale igual y el backend decide', async () => {
    clearCookies()
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ok())
    vi.stubGlobal('fetch', fetchMock)

    await postJson('/api/x', {})

    const headers = (fetchMock.mock.calls[0]![1] as RequestInit).headers as Record<string, string>
    expect(headers['X-CSRFToken']).toBeUndefined()
    expect(headers.Accept).toBe('application/json')
  })

  it('decodifica un token con caracteres escapados en la cookie', () => {
    setToken(encodeURIComponent('abc.def+ghi=='))
    expect(mutationHeaders()['X-CSRFToken']).toBe('abc.def+ghi==')
  })
})

describe('diagnóstico de peticiones', () => {
  afterEach(() => clearDiagnostics())

  it('el error lleva el X-Request-ID y queda en la memoria sin la búsqueda', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 500,
      headers: new Headers({ 'content-type': 'application/json', 'x-request-id': 'abc-123' }),
      json: async () => ({ error: { code: 'ORDERS_FAILED', message: 'Falló.' } }),
    }) as Response))

    const failure = await getJson('/api/v1/orders?search=cliente%20secreto').catch((reason: unknown) => reason)

    expect(failure).toBeInstanceOf(ApiClientError)
    expect((failure as ApiClientError).requestId).toBe('abc-123')
    const [entry] = recentRequests()
    expect(entry).toMatchObject({ method: 'GET', path: '/api/v1/orders', status: 500, code: 'ORDERS_FAILED', request_id: 'abc-123' })
  })

  it('sin red queda registrada como estado 0; lo que sale bien y rápido, no', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok()))
    await getJson('/api/v1/orders')
    expect(recentRequests()).toEqual([])

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(postJson('/api/v1/x', {})).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 })
    expect(recentRequests()).toEqual([expect.objectContaining({ method: 'POST', status: 0, code: 'NETWORK_ERROR' })])
  })

  it('guarda sólo las diez últimas', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 404, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({}),
    }) as Response))
    for (let n = 0; n < 14; n += 1) await getJson(`/api/v1/item/${n}`).catch(() => null)
    const entries = recentRequests()
    expect(entries).toHaveLength(10)
    expect(entries[9]!.path).toBe('/api/v1/item/13')
  })
})

describe('límite de espera y datos del error', () => {
  /** Un servidor que nunca responde: sólo termina si se aborta la señal. */
  function hangingFetch() {
    return vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
  }

  it('una lectura colgada termina con TIMEOUT en vez de cargar para siempre', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', hangingFetch())
      const pending = getJson('/api/v1/orders').catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(130_000)
      const error = await pending as ApiClientError
      expect(error).toBeInstanceOf(ApiClientError)
      expect(error.code).toBe('TIMEOUT')
      expect(error.message).toMatch(/tardó demasiado/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('una mutación sin respuesta avisa que pudo haberse guardado y no se repite sola', async () => {
    vi.useFakeTimers()
    try {
      const fetchMock = hangingFetch()
      vi.stubGlobal('fetch', fetchMock)
      const pending = postJson('/api/v1/requirements', {}).catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(130_000)
      const error = await pending as ApiClientError
      expect(error.code).toBe('TIMEOUT')
      expect(error.message).toMatch(/pudo haberse guardado/)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('cancelar desde la pantalla sigue siendo un AbortError, no un TIMEOUT', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const controller = new AbortController()
    const pending = getJson('/api/v1/orders', controller.signal).catch((error: unknown) => error)
    controller.abort()
    const error = await pending as DOMException
    expect(error.name).toBe('AbortError')
  })

  it('mantiene el límite mientras descarga el JSON después de recibir las cabeceras', async () => {
    vi.useFakeTimers()
    try {
      let responseSignal: AbortSignal | null | undefined
      const json = vi.fn(() => new Promise((_resolve, reject) => {
        responseSignal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }))
      vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        responseSignal = init?.signal
        return { ...ok(), json } as Response
      }))
      const pending = getJson('/api/v1/orders').catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(130_000)
      expect(json).toHaveBeenCalledOnce()
      expect(responseSignal?.aborted).toBe(true)
      expect(await pending).toMatchObject({ code: 'TIMEOUT', status: 0 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('conserva lo que el servidor añade al error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 409,
      headers: new Headers({ 'content-type': 'application/json', 'x-request-id': 'req-1' }),
      json: async () => ({ error: { code: 'PLANNING_VERSION_CONFLICT', message: 'Otra persona modificó la OT.', current_version: 7 } }),
    } as unknown as Response)))

    const error = await putJson('/api/v1/planning/orders/1', {}).catch((reason: unknown) => reason) as ApiClientError

    expect(error.code).toBe('PLANNING_VERSION_CONFLICT')
    expect(error.details).toEqual({ current_version: 7 })
    expect(error.requestId).toBe('req-1')
  })
})
