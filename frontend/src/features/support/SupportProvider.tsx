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
  pathname: string
}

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
