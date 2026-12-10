import { afterEach, describe, expect, it, vi } from 'vitest'
import { recall, remember } from './memory'
import { getJson, postJson } from './client'

describe('memoria de pantallas', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('recuerda lo último y lo olvida cuando se guarda algo', async () => {
    remember('orders:1', [1, 2])
    expect(recall('orders:1')).toEqual([1, 2])
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))
    await getJson('/api/v1/orders')
    expect(recall('orders:1')).toEqual([1, 2])
    await postJson('/api/v1/orders', {})
    expect(recall('orders:1')).toBeUndefined()
  })
})
