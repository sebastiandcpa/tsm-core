// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { deleteJson, mutationHeaders, patchJson, postFormData, postJson, putJson } from './client'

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
