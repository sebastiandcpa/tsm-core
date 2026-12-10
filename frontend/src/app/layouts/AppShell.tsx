import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import emblema from '../../assets/emblema-104.webp'
import '../../styles/barra-tsm.css'
import { Icon } from '../../shared/ui/Icon'
import { PendingChangesProvider, usePendingChanges } from '../../shared/ui/PendingChanges'
import { useDialogChrome } from '../../shared/ui/Modal'
import { ApiErrorNotice } from '../../shared/ui/PageState'
import { postJson } from '../../shared/api/client'
import { initialsOf } from '../../shared/ui/identity'
import { ALL_MODULES, AppMenu, NAV_ITEMS, canAccessModule, isModuleRoot, navTrail } from './AppSidebar'
import { getTheme, setTheme, type Theme } from '../../shared/theme'
import { getNavLayout, setNavLayout, type NavLayout } from '../../shared/navLayout'
import { motionEnabled } from '../../shared/uiPreferences'
import { PreferencesContext } from '../../shared/preferences'
import { PreferencesMenu } from './PreferencesMenu'
import { MobileAccountSheet } from './MobileAccountSheet'
import type { CurrentUser } from '../../shared/types'
import { hasCapability } from '../../shared/session/policy'
import { usePresenceHeartbeat } from '../../shared/session/usePresenceHeartbeat'
import { NotificationCenter } from './NotificationCenter'
import { SupportProvider } from '../../features/support/SupportProvider'
import { HelpMenu } from '../../features/support/HelpMenu'
import { exactQuickDestination, quickDestinations, type QuickDestination } from './quickSearch'

const PAGE_TITLES: Array<[string, string]> = [
  ['/dashboard', 'Dashboard'],
  ['/orders', 'Órdenes de trabajo'],
  ['/production/informes-generales', 'Informes generales'],
  ['/production', 'Producción'],
  ['/planning', 'Planeamiento'],
  ['/production-personnel', 'Personal de producción'],
  ['/attendance', 'Control de asistencia'],
  ['/labor/photos', 'Fotografías de planta'],
  ['/labor/history', 'Base histórica de tareo'],
  ['/labor', 'Tareo de producción'],
  ['/hours-comparison', 'Comparación de horas'],
  ['/requirements', 'Requerimientos'],
  ['/warehouse', 'Almacén'],
  ['/reports', 'Reportes'],
  ['/profile', 'Mi perfil'],
  ['/settings', 'Administración'],
]

const PAGES_WITH_CRUMBS = /^\/(?:orders\/(?!new$)[^/]+(?:\/reporte-fotografico)?|production\/orders\/[^/]+|warehouse\/orders\/[^/]+)$/

function contextLabel(pathname: string): string {
  if (isModuleRoot(pathname) || PAGES_WITH_CRUMBS.test(pathname)) return ''
  return resolvePageTitle(pathname)
}

function resolvePageTitle(pathname: string): string {
  const match = PAGE_TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  return match ? match[1] : 'TSM Core'
}

const ROLE_LABELS: Record<string, string> = {
  administrador_sistema: 'Administrador del sistema',
  produccion_oficina: 'Producción Oficina',
  produccion_planta: 'Producción Planta',
  planeamiento: 'Planeamiento',
  almacen: 'Responsable de Almacén',
  logistica: 'Logística',
  calidad: 'Calidad',
  comercial: 'Comercial',
  costos_presupuestos: 'Costos y presupuestos',
  gerencia: 'Gerencia',
  administracion: 'Administración',
  recursos_humanos: 'Recursos Humanos',
}

interface AppShellProps {
  user: CurrentUser
  children: ReactNode
}

export function AppShell({ user, children }: AppShellProps) {
  return <PendingChangesProvider><AppShellContent user={user}>{children}</AppShellContent></PendingChangesProvider>
}

function AppShellContent({ user, children }: AppShellProps) {
  const pendingChanges = usePendingChanges()!
  const loggingOut = useRef(false)
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<Error | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [compactNavigation, setCompactNavigation] = useState(() => window.matchMedia?.('(max-width: 1120px)').matches ?? false)
  const navigationRef = useRef<HTMLElement>(null)
  const navigationBackdrop = useRef<HTMLButtonElement>(null)
  const drawerActive = drawerOpen && compactNavigation
  useDialogChrome(navigationRef, { active: drawerActive, onClose: () => setDrawerOpen(false), backdrop: navigationBackdrop })
  const dockRef = useRef<HTMLDivElement>(null)
  // El menú aísla el resto de la página; el botón «Menú · módulo» queda usable para cerrarlo.
  useEffect(() => { if (drawerActive) dockRef.current?.removeAttribute('inert') }, [drawerActive])
  const [accountOpen, setAccountOpen] = useState(false)
  const [theme, setThemeState] = useState<Theme>(() => getTheme())
  const [navLayout, setNavLayoutState] = useState<NavLayout>(() => getNavLayout())
  const [quickSearch, setQuickSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1)
  const mainRef = useRef<HTMLElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const canSearchOrders = hasCapability(user, 'ot.view')
  const destinations = quickDestinations(user, quickSearch)
  const showSearchResults = searchFocused && quickSearch.trim().length >= 2
  const searchOptionCount = destinations.length + (canSearchOrders ? 1 : 0)
  usePresenceHeartbeat(import.meta.env.MODE !== 'test', location.pathname)

  useLayoutEffect(() => { setNavLayout(navLayout) }, [navLayout])

  useEffect(() => {
    setDrawerOpen(false)
    setAccountOpen(false)
    setSearchOpen(false)
    setSearchFocused(false)
    setActiveSearchIndex(-1)
  }, [location.pathname])

  useEffect(() => {
    if (!searchOpen) return
    searchInputRef.current?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setSearchOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [searchOpen])

  function chooseDestination(destination: QuickDestination) {
    navigate(destination.to)
    setQuickSearch('')
    setSearchFocused(false)
    setActiveSearchIndex(-1)
    setSearchOpen(false)
  }

  function searchOrders(term: string) {
    navigate(`/orders?search=${encodeURIComponent(term)}`)
    setSearchFocused(false)
    setActiveSearchIndex(-1)
    setSearchOpen(false)
  }

  function submitQuickSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = quickSearch.trim()
    if (!term) return
    if (activeSearchIndex === destinations.length && canSearchOrders) {
      searchOrders(term)
      return
    }
    const chosen = activeSearchIndex >= 0 && activeSearchIndex < destinations.length
      ? destinations[activeSearchIndex]
      : exactQuickDestination(user, term)
    if (chosen) chooseDestination(chosen)
    else if (canSearchOrders) searchOrders(term)
    else setSearchFocused(true)
  }

  const context = contextLabel(location.pathname)
  const trail = navTrail(location.pathname)
  const orderSegment = PAGES_WITH_CRUMBS.test(location.pathname)
    ? location.pathname.split('/')[location.pathname.startsWith('/orders/') ? 2 : 3] : undefined
  const photoReport = location.pathname.endsWith('/reporte-fotografico')
  const orderCrumb = orderSegment && /^\d{4}-\d+$/.test(orderSegment) ? `OT ${orderSegment}` : 'Detalle de OT'
  const orderCrumbs = trail && orderSegment ? <>
    <span>{trail.area}</span><span aria-hidden="true">›</span>
    <Link to={trail.to}>{trail.module}</Link><span aria-hidden="true">›</span>
    {photoReport ? <><Link to={`/orders/${orderSegment}`}>{orderCrumb}</Link><span aria-hidden="true">›</span>
      <strong aria-current="page">Reporte fotográfico</strong></> : <strong aria-current="page">{orderCrumb}</strong>}
  </> : null

  useEffect(() => {
    document.title = `${resolvePageTitle(location.pathname)} · TSM Core`
  }, [location.pathname])

  useEffect(() => {
    document.documentElement.toggleAttribute('data-appbar-context', Boolean(context))
    return () => document.documentElement.removeAttribute('data-appbar-context')
  }, [context])

  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
  }, [location.pathname])

  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 1120px)')
    if (!media) return
    const update = () => {
      setCompactNavigation(media.matches)
      if (!media.matches) setDrawerOpen(false)
    }
    update()
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  const handleTheme = useCallback((next: Theme) => {
    setTheme(next)
    setThemeState(next)
  }, [])

  const handleNavLayout = useCallback((next: NavLayout) => {
    // En escritorio, los módulos viajan de la barra superior al menú lateral (y al revés)
    // con una transición de vista; el logo y la cabecera quedan quietos.
    const view = document as Document & { startViewTransition?: (update: () => void) => unknown }
    const desktop = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1121px)').matches
    if (view.startViewTransition && desktop && motionEnabled()) {
      view.startViewTransition(() => flushSync(() => setNavLayoutState(next)))
    } else setNavLayoutState(next)
  }, [])

  const handleLogout = useCallback(() => {
    if (loggingOut.current) return
    setAccountOpen(false)
    pendingChanges.requestAction(() => {
      if (loggingOut.current) return
      loggingOut.current = true
      setLogoutBusy(true)
      setLogoutError(null)
      void postJson('/api/v1/auth/logout', {}).then(() => {
        pendingChanges.allowNavigation()
        window.location.replace('/')
      }).catch((error: unknown) => {
        setLogoutError(error instanceof Error ? error : new Error('No se pudo cerrar sesión. Inténtalo nuevamente.'))
        loggingOut.current = false
        setLogoutBusy(false)
      })
    })
  }, [pendingChanges])

  const moduleCount = NAV_ITEMS.filter((item) => canAccessModule(user, item)).length
  const adminItem = NAV_ITEMS.find((item) => item.utility && canAccessModule(user, item))
  const hasNav = moduleCount > 0
  const hasDock = moduleCount > 1
  const dockLabel = navTrail(location.pathname)?.module ?? resolvePageTitle(location.pathname)
  const primaryRole = user.roles[0] ? (ROLE_LABELS[user.roles[0]] || user.roles[0]) : ''
  const home = ALL_MODULES.find((item) => canAccessModule(user, item))

  return (
    <SupportProvider user={user} roleLabel={primaryRole}>
    <div className={`app-shell${drawerOpen ? ' is-drawer-open' : ''}${hasDock ? ' has-dock' : ''}`}>
      <a className="skip-link" href="#main-content">Saltar al contenido</a>
      <header className={`appbar${context ? ' appbar--context' : ''}`}>
        <div className="appbar__shell">
        {hasNav && (
          <button
            type="button"
            className="appbar__apps"
            onClick={() => { setSearchOpen(false); setDrawerOpen((previous) => !previous) }}
            aria-label={drawerOpen ? 'Cerrar navegación' : 'Abrir navegación'}
            aria-expanded={drawerOpen}
            aria-controls="app-navigation"
          >
            <Icon name={drawerOpen ? 'close' : 'menu'} />
          </button>
        )}

        {


}
        <Link className="appbar__brand" to={home ? home.to : '/profile'} aria-label={`TSM Core · Ir a ${home ? home.label : 'Mi perfil'}`}>
          <span className="tsm-emblema" aria-hidden="true"><img src={emblema} alt="" width={104} height={104} /><span className="tsm-emblema__tinte" /></span>
          <span className="appbar__marca" aria-hidden="true">
            <span className="tsm-marca"><span className="tsm-marca__pieza">MES</span></span>
            <small>Producción</small>
          </span>
        </Link>

        {
}
        {context && <span className="appbar__current-module">{context}</span>}

        <nav ref={navigationRef} className="appbar__menu" id="app-navigation" aria-label="Módulos" role={drawerActive ? 'dialog' : undefined} aria-modal={drawerActive || undefined} tabIndex={drawerActive ? -1 : undefined}>
          { }
          <div className="appbar__menu-head">
            <strong>Menú</strong>
            <button type="button" className="appbar__icon" onClick={() => setDrawerOpen(false)} aria-label="Cerrar menú"><Icon name="close" /></button>
          </div>
          {user.roles[0] && (
            <div className="appbar__drawer-role">
              <span>Rol asignado</span>
              <strong>{ROLE_LABELS[user.roles[0]] || user.roles[0]}</strong>
              {user.roles.length > 1 && (
                <small>{user.roles.slice(1).map((role) => ROLE_LABELS[role] || role).join(' · ')}</small>
              )}
            </div>
          )}
          <AppMenu user={user} onNavigate={() => setDrawerOpen(false)} railIcons={navLayout === 'rail' || compactNavigation}
            topBar={!compactNavigation && navLayout === 'top'} />
        </nav>

        {/* Con el menú al costado la ruta va en la barra, junto al logo, también en el detalle de una OT. */}
        {navLayout === 'rail' && trail && <nav className="appbar__trail route-trail" aria-label="Ruta actual">
          {orderCrumbs ?? <><span>{trail.area}</span><span aria-hidden="true">›</span><strong>{trail.module}</strong></>}
        </nav>}

        <form className={`appbar__search${searchOpen ? ' is-open' : ''}`} role="search" onSubmit={submitQuickSearch} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setSearchFocused(false)
            setActiveSearchIndex(-1)
          }
        }}>
            <Icon name="search" />
            <input
              ref={searchInputRef}
              type="search"
              role="combobox"
              value={quickSearch}
              onChange={(event) => { setQuickSearch(event.target.value); setSearchFocused(true); setActiveSearchIndex(-1) }}
              onFocus={() => setSearchFocused(true)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && searchOptionCount > 0) {
                  event.preventDefault()
                  setActiveSearchIndex((index) => (index + 1) % searchOptionCount)
                } else if (event.key === 'ArrowUp' && searchOptionCount > 0) {
                  event.preventDefault()
                  setActiveSearchIndex((index) => index <= 0 ? searchOptionCount - 1 : index - 1)
                } else if (event.key === 'Escape') {
                  setSearchFocused(false)
                  setActiveSearchIndex(-1)
                  setSearchOpen(false)
                }
              }}
              placeholder={canSearchOrders ? 'Buscar módulos u OT' : 'Buscar módulos'}
              aria-label="Buscar en TSM Core"
              aria-autocomplete="list"
              aria-expanded={showSearchResults}
              aria-controls="appbar-search-results"
              aria-activedescendant={activeSearchIndex >= 0 && showSearchResults ? `appbar-search-option-${activeSearchIndex}` : undefined}
              maxLength={100}
            />
            <button type="submit" aria-label="Buscar"><Icon name="chevron" /></button>
            {showSearchResults && <div className="appbar__search-results" id="appbar-search-results" role="listbox" aria-label="Destinos de búsqueda">
              {destinations.map((destination, index) => <button
                key={`${destination.to}-${destination.label}`}
                id={`appbar-search-option-${index}`}
                type="button"
                role="option"
                aria-selected={activeSearchIndex === index}
                className="appbar__search-result"
                onMouseEnter={() => setActiveSearchIndex(index)}
                onClick={() => chooseDestination(destination)}
              >
                <Icon name={destination.icon} />
                <span><strong>{destination.label}</strong><small>{destination.detail}</small></span>
                <em>{destination.kind}</em>
              </button>)}
              {canSearchOrders && <button
                id={`appbar-search-option-${destinations.length}`}
                type="button"
                role="option"
                aria-selected={activeSearchIndex === destinations.length}
                className="appbar__search-result appbar__search-result--orders"
                onMouseEnter={() => setActiveSearchIndex(destinations.length)}
                onClick={() => searchOrders(quickSearch.trim())}
              >
                <Icon name="search" />
                <span><strong>Buscar «{quickSearch.trim()}» en OT</strong><small>Órdenes de trabajo</small></span>
              </button>}
              {searchOptionCount === 0 && <p className="appbar__search-empty">Sin coincidencias en tus módulos.</p>}
            </div>}
        </form>

        <div className="appbar__right">
          <button type="button" className="appbar__icon appbar__search-toggle" aria-label={searchOpen ? 'Cerrar búsqueda' : 'Abrir búsqueda'} aria-expanded={searchOpen} onClick={() => { setDrawerOpen(false); setSearchOpen((value) => !value); setSearchFocused(false) }}><Icon name={searchOpen ? 'close' : 'search'} /></button>
          <PreferencesMenu theme={theme} navLayout={navLayout} onTheme={handleTheme} onNavLayout={handleNavLayout} />
          <HelpMenu canManage={hasCapability(user, 'support.manage')} />
          <NotificationCenter key={user.id} />
          {adminItem && navLayout === 'top' && !compactNavigation && (
            <Link
              to={adminItem.to}
              className={`appbar__icon appbar__admin${location.pathname.startsWith(adminItem.to) ? ' is-active' : ''}`}
              aria-label={adminItem.label}
              title={adminItem.label}
            >
              <Icon name={adminItem.icon} />
            </Link>
          )}
          { }
          <Link
            to="/profile"
            className={`appbar__user${location.pathname === '/profile' ? ' is-active' : ''}`}
            aria-label={`Abrir perfil de ${user.display_name}${primaryRole ? `, ${primaryRole}` : ''}`}
            title={user.display_name}
          >
            <span className="appbar__avatar" aria-hidden="true">{initialsOf(user.display_name)}</span>
            <span className="appbar__who" aria-hidden="true">
              <strong>{user.display_name}</strong>
              {primaryRole && <small>{primaryRole}</small>}
            </span>
          </Link>
          {
}
          <button
            type="button"
            className="appbar__me"
            onClick={() => { setDrawerOpen(false); setSearchOpen(false); setAccountOpen(true) }}
            aria-label={`Tu perfil: ${user.display_name}${primaryRole ? `, ${primaryRole}` : ''}`}
            aria-haspopup="dialog"
            aria-expanded={accountOpen}
          >
            <span className="appbar__avatar" aria-hidden="true">{initialsOf(user.display_name)}</span>
          </button>

          <button
            type="button"
            className="appbar__icon appbar__logout"
            onClick={handleLogout}
            disabled={logoutBusy}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <Icon name="logout" />
          </button>
        </div>
        </div>
      </header>

      {drawerOpen && (
        <button
          ref={navigationBackdrop}
          type="button"
          className="appbar__scrim"
          onClick={() => setDrawerOpen(false)}
          aria-label="Cerrar navegación"
          tabIndex={-1}
        />
      )}

      <div className="app-column" inert={drawerOpen || accountOpen || undefined}>
        <main id="main-content" ref={mainRef} tabIndex={-1} className="app-main">
          {orderCrumbs && navLayout !== 'rail' && <nav className="route-trail route-trail--page" aria-label="Ruta actual">
            {orderCrumbs}
          </nav>}
          <PreferencesContext.Provider value={{ theme, navLayout, onTheme: handleTheme, onNavLayout: handleNavLayout }}>
            {logoutError && <ApiErrorNotice error={logoutError} />}
            {children}
          </PreferencesContext.Provider>
        </main>
      </div>

      {hasDock && (
        <div ref={dockRef} className="mobile-dock" inert={accountOpen || undefined}>
          <button
            type="button"
            className="mobile-dock__menu"
            onClick={() => { setSearchOpen(false); setDrawerOpen((previous) => !previous) }}
            aria-label={`${drawerOpen ? 'Cerrar' : 'Abrir'} menú. Estás en ${dockLabel}`}
            aria-expanded={drawerOpen}
            aria-controls="app-navigation"
          >
            <Icon name="menu" />
            <span aria-hidden="true"><small>Menú</small><strong>{dockLabel}</strong></span>
            <Icon className="mobile-dock__chevron" name="chevronUp" />
          </button>
          <button
            type="button"
            className="mobile-dock__search"
            onClick={() => { setDrawerOpen(false); setSearchOpen((value) => !value); setSearchFocused(false) }}
            aria-label={searchOpen ? 'Cerrar búsqueda' : 'Abrir búsqueda'}
            aria-expanded={searchOpen}
          >
            <Icon name={searchOpen ? 'close' : 'search'} />
          </button>
        </div>
      )}

      {accountOpen && (
        <MobileAccountSheet
          displayName={user.display_name}
          roleLabel={primaryRole}
          theme={theme}
          canManageSupport={hasCapability(user, 'support.manage')}
          onTheme={handleTheme}
          onLogout={handleLogout}
          onClose={() => setAccountOpen(false)}
        />
      )}
    </div>
    </SupportProvider>
  )
}
