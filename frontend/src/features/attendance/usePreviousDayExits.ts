import { useCallback, useEffect, useState } from 'react'
import { getJson } from '../../shared/api/client'

interface PreviousDayReport {
  rows: { person_id: number; date: string; last_out: string | null }[]
  total: number
}

/** Una consulta paginada por jornada, sin pedir una ficha por cada persona. */
export function usePreviousDayExits(today: string, active: boolean) {
  const date = today ? new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10) : ''
  const [result, setResult] = useState<{ date: string; exits: Map<number, string>; status: 'loading' | 'ready' | 'error' }>({ date: '', exits: new Map(), status: 'loading' })
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion(value => value + 1), [])
  useEffect(() => {
    if (!active || !date) return
    const controller = new AbortController()
    setResult({ date, exits: new Map(), status: 'loading' })
    async function load() {
      const exits = new Map<number, string>()
      let pages = 1
      for (let page = 1; page <= pages; page++) {
        const params = new URLSearchParams({ from: date, to: date, page: String(page), page_size: '100' })
        const { data } = await getJson<{ data: PreviousDayReport }>(`/api/v1/attendance/history?${params}`, controller.signal)
        if (page === 1) pages = Math.max(1, Math.ceil((data.total || 0) / 100))
        for (const row of data.rows || []) if (row.date === date && row.last_out) exits.set(row.person_id, row.last_out)
      }
      if (!controller.signal.aborted) setResult({ date, exits, status: 'ready' })
    }
    void load().catch(() => { if (!controller.signal.aborted) setResult({ date, exits: new Map(), status: 'error' }) })
    return () => controller.abort()
  }, [date, active, version])
  return { date, exits: result.date === date ? result.exits : new Map<number, string>(), status: result.date === date ? result.status : 'loading', refresh }
}
