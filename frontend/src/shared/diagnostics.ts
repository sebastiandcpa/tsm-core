
export interface RequestDiagnostic {
  method: string
  path: string
  status: number
  code: string | null
  request_id: string | null
  duration_ms: number
  at: string
}

export interface UiErrorDiagnostic {
  message: string
  at: string
}

export const SLOW_REQUEST_MS = 3000
const MAX_ENTRIES = 10

const requests: RequestDiagnostic[] = []
let lastUiError: UiErrorDiagnostic | null = null

export function stripQuery(path: string): string {
  return path.split('?', 1)[0]!.split('#', 1)[0]!
}

export function recordRequest(entry: Omit<RequestDiagnostic, 'at' | 'path'> & { path: string }) {
  const failed = entry.status === 0 || entry.status >= 400
  if (!failed && entry.duration_ms < SLOW_REQUEST_MS) return
  requests.push({ ...entry, path: stripQuery(entry.path), at: new Date().toISOString() })
  if (requests.length > MAX_ENTRIES) requests.splice(0, requests.length - MAX_ENTRIES)
}

export function recordUiError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  lastUiError = { message: message.slice(0, 300), at: new Date().toISOString() }
}

export function recentRequests(): RequestDiagnostic[] {
  return requests.map((entry) => ({ ...entry }))
}

export function lastUiErrorDiagnostic(): UiErrorDiagnostic | null {
  return lastUiError ? { ...lastUiError } : null
}

export function clearDiagnostics() {
  requests.splice(0, requests.length)
  lastUiError = null
}

export function appBuild(): string | null {
  if (typeof document === 'undefined') return null
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')
  const match = script?.src.match(/\/assets\/([^/?#]+)\.js/)
  return match ? match[1]! : null
}
