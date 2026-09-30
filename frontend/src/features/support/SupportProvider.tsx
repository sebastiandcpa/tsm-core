import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { SupportContext, type ReportPrefill, type SupportActions } from '../../shared/support/context'
import type { CurrentUser } from '../../shared/types'
import { finishTour } from './api'
import { reportableModules } from './collectContext'
import { ReportDialog } from './ReportDialog'
import { buildTourSteps, WELCOME_TOUR } from './tour'
import { WelcomeTour } from './WelcomeTour'
import './support.css'

interface OpenReport {
  prefill: ReportPrefill
  /** La pantalla donde estaba la persona al abrirlo. */
  pathname: string
}

/**
 * Buzón de soporte y recorrido de bienvenida para toda la sesión.
 *
 * El recorrido se abre solo una vez, si el servidor dice que la cuenta lo
 * tiene pendiente (sólo cuentas nuevas). Repetirlo desde Ayuda no escribe
 * nada: quien lo repite ya lo tenía resuelto.
 */
export function SupportProvider({ user, roleLabel, children }: {
  user: CurrentUser
  roleLabel: string
  children: ReactNode
}) {
  const location = useLocation()
  const [report, setReport] = useState<OpenReport | null>(null)
  const [tour, setTour] = useState<{ record: boolean } | null>(null)
  const autoStarted = useRef(false)
  const pathname = useRef(location.pathname)
  pathname.current = location.pathname

  const pendingWelcome = Boolean(user.onboarding?.[WELCOME_TOUR]?.pending)

  useEffect(() => {
    if (!pendingWelcome || autoStarted.current) return
    autoStarted.current = true
    // Un cuadro después: el recorrido señala la barra, que tiene que estar pintada.
    const frame = window.requestAnimationFrame(() => setTour({ record: true }))
    return () => window.cancelAnimationFrame(frame)
  }, [pendingWelcome])

  const openReport = useCallback((prefill: ReportPrefill = {}) => {
    setTour(null)
    setReport({ prefill, pathname: pathname.current })
  }, [])

  const startTour = useCallback(() => {
    setReport(null)
    setTour({ record: false })
  }, [])

  const recordTour = Boolean(tour?.record)
  const finish = useCallback((outcome: 'completed' | 'skipped') => {
    // Informativo: si falla, el recorrido vuelve a ofrecerse en la próxima sesión.
    if (recordTour) finishTour(WELCOME_TOUR, outcome).catch(() => {})
    setTour(null)
  }, [recordTour])

  const steps = useMemo(() => (tour ? buildTourSteps(user, roleLabel) : []), [tour, user, roleLabel])
  const modules = useMemo(() => reportableModules(user), [user])
  const actions = useMemo<SupportActions>(() => ({ openReport, startTour }), [openReport, startTour])

  return (
    <SupportContext.Provider value={actions}>
      {children}
      {report && <ReportDialog
        key={`${report.pathname}:${report.prefill.type ?? ''}`}
        prefill={report.prefill}
        pathname={report.pathname}
        modules={modules}
        onClose={() => setReport(null)}
      />}
      {tour && steps.length > 0 && <WelcomeTour steps={steps} onFinish={finish} />}
    </SupportContext.Provider>
  )
}
