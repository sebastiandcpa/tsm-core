export type StatusFilter = '' | 'No Empezado' | 'En Proceso' | 'Terminado' | 'Despachado' | 'Anulado' | 'fuera_de_fecha'
export type OrdersView = 'table' | 'cards'

const STATUSES: string[] = ['', 'No Empezado', 'En Proceso', 'Terminado', 'Despachado', 'Anulado', 'fuera_de_fecha']
const VIEW_KEY = 'tsm.orders.view'

export function ordersReturnTo(state: unknown): string {
  const target = state && typeof state === 'object' && 'ordersReturnTo' in state ? state.ordersReturnTo : null
  return typeof target === 'string' && /^\/orders(?:\?[^#]*)?$/.test(target) ? target : '/orders'
}

function validDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : ''
}

export function preferredOrdersView(): OrdersView {
  try { return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'table' } catch { return 'table' }
}

export function saveOrdersView(view: OrdersView) {
  try { localStorage.setItem(VIEW_KEY, view) } catch { /* The URL still preserves the selected view. */ }
}

export function ordersListState(params: URLSearchParams, preferredView: OrdersView) {
  const requestedPage = Number(params.get('page'))
  const requestedStatus = params.get('status') ?? ''
  const requestedView = params.get('view')
  const startFrom = validDate(params.get('start_from'))
  const startTo = validDate(params.get('start_to'))
  return {
    page: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1,
    search: (params.get('search') ?? '').trim().slice(0, 100),
    status: (STATUSES.includes(requestedStatus) ? requestedStatus : '') as StatusFilter,
    startFrom,
    startTo: startFrom && startTo && startTo < startFrom ? '' : startTo,
    view: requestedView === 'table' || requestedView === 'cards' ? requestedView : preferredView,
  }
}
