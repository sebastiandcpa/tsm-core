import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import logoLight from '../../assets/tsm-core-logo-light.png'
import logoDark from '../../assets/tsm-core-logo-dark.png'
import { Icon } from '../../shared/ui/Icon'
import { initialsOf } from '../../shared/ui/identity'
import { AppMenu, NAV_ITEMS, canAccessModule, isModuleRoot, navTrail } from './AppSidebar'
import { getTheme, setTheme, type Theme } from '../../shared/theme'
import { getNavLayout, setNavLayout, type NavLayout } from '../../shared/navLayout'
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
  ['/production', 'Producción'],
  ['/planning', 'Planeamiento'],
  ['/production-personnel', 'Personal de producción'],
  ['/attendance', 'Control de asistencia'],
  ['/labor/photos', 'Fotografías de planta'],
  ['/labor', 'Tareo de producción'],
  ['/hours-comparison', 'Comparación de horas'],
  ['/requirements', 'Requerimientos'],
  ['/warehouse', 'Almacén'],
  ['/reports', 'Reportes'],
  ['/profile', 'Mi perfil'],
  ['/settings', 'Administración'],
]

/** Pantallas que ya muestran su propia ruta («Órdenes de trabajo › OT»). */
const PAGES_WITH_CRUMBS = /^\/(?:orders\/(?!new$)[^/]+(?:\/reporte-fotografico)?|production\/orders\/[^/]+|warehouse\/orders\/[^/]+)$/

/**
 * Línea de contexto de tablet y móvil. El dueño pidió que el nombre del módulo
 * aparezca una sola vez: en la portada ya lo dice el título y en el detalle de
 * una OT lo dice su ruta, así que ahí queda vacía y no ocupa espacio.
 */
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
  gerencia: 'Gerencia',
  administracion: 'Administración',
  recursos_humanos: 'Recursos Humanos',
}

interface AppShellProps {
  user: CurrentUser
  children: ReactNode
}

/**
 * Barra de aplicación superior + columna de contenido. Los dominios operativos
 * permanecen visibles como módulos independientes, igual que en la maqueta de
 * planta; por debajo de 1120px la misma lista se abre como cajón.
 */
export function AppShell({ user, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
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
  // Pulso de presencia para Administración. Fuera en pruebas: los tests
  // cuentan las llamadas a fetch y no deben ver este tráfico de fondo.
  usePresenceHeartbeat(import.meta.env.MODE !== 'test', location.pathname)

  // Los íconos y el estilo cambian en el mismo frame: primero se actualiza
  // el menú de React y luego se aplica la preferencia antes de pintar.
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
    // Al abrir la búsqueda compacta (tablet y móvil) el cursor entra al campo:
    // sin esto había que tocar la lupa y luego otra vez el campo.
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
  // Con el menú al costado los nombres de los módulos no están a la vista:
  // la barra superior dice en qué área y módulo se está.
  const trail = navLayout === 'rail' ? navTrail(location.pathname) : null

  useEffect(() => {
    document.title = `${resolvePageTitle(location.pathname)} · TSM Core`
  }, [location.pathname])

  // La altura de la barra (y lo que se ancla debajo) depende de si lleva línea de contexto.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-appbar-context', Boolean(context))
    return () => document.documentElement.removeAttribute('data-appbar-context')
  }, [context])

  // En una SPA el cambio de ruta no mueve el foco, así que quien navega con
  // teclado o lector de pantalla se queda en el enlace del módulo y no recibe
  // ningún aviso de que la página cambió. Se lleva el foco al contenido, sin
  // desplazar la vista y sin hacerlo en el primer render.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
  }, [location.pathname])

  // Escape cierra el cajón — un cajón sin salida de teclado es una trampa.
  useEffect(() => {
    if (!drawerOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const handleTheme = useCallback((next: Theme) => {
    setTheme(next)
    setThemeState(next)
  }, [])

  const handleNavLayout = useCallback((next: NavLayout) => {
    setNavLayoutState(next)
  }, [])

  const handleLogout = useCallback(async () => {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' })
    } catch {
      // se sale igual: la sesión del servidor ya puede estar cerrada
    }
    // Se sale a la raíz pública, no se recarga la ruta protegida actual: la
    // URL deja de mostrar `/production` y `replace` evita que Atrás la
    // devuelva como entrada viva del historial.
    window.location.replace('/')
  }, [])

  const moduleCount = NAV_ITEMS.filter((item) => canAccessModule(user, item)).length
  const hasNav = moduleCount > 0
  // Celular: el menú baja al borde inferior (muestrario de menú en celular,
  // opción D). Con un solo módulo no hay entre qué elegir y la barra no sale.
  const hasDock = moduleCount > 1
  const dockLabel = navTrail(location.pathname)?.module ?? resolvePageTitle(location.pathname)
  const primaryRole = user.roles[0] ? (ROLE_LABELS[user.roles[0]] || user.roles[0]) : ''
  // Primer módulo que el usuario realmente tiene; NAV_ITEMS empieza por Dashboard.
  const home = NAV_ITEMS.find((item) => canAccessModule(user, item))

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

        {/* La marca vuelve al inicio, que es lo que un usuario espera al pulsar
            el logo. El destino se toma de NAV_ITEMS: para casi todos es el
            Dashboard, y para quien no tenga esa capacidad es el primer módulo
            que sí posee, de modo que el logo nunca lleva a una ruta prohibida. */}
        <Link className="appbar__brand" to={home ? home.to : '/profile'} aria-label={`TSM Core · Ir a ${home ? home.label : 'Mi perfil'}`}>
          <img
            src={theme === 'dark' ? logoDark : logoLight}
            alt=""
            aria-hidden="true"
            className={`appbar__logo appbar__logo--${theme === 'dark' ? 'dark' : 'light'}`}
            width={360}
            height={theme === 'dark' ? 319 : 320}
          />
        </Link>

        {/* En el cajón móvil, esta línea compacta conserva el contexto del módulo;
            en escritorio lo aporta el menú junto al logo. */}
        {context && <span className="appbar__current-module">{context}</span>}

        <nav className="appbar__menu" id="app-navigation" aria-label="Módulos">
          {/* Sólo en celular, donde el menú sube desde abajo como hoja. */}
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
          <AppMenu user={user} onNavigate={() => setDrawerOpen(false)} railIcons={navLayout === 'rail'} />
        </nav>

        {trail && <p className="appbar__trail">
          <span>{trail.area}</span><span aria-hidden="true">›</span><strong>{trail.module}</strong>
        </p>}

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
              placeholder={canSearchOrders ? 'Buscar módulos, tareas u OT' : 'Buscar módulos y tareas'}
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
          {/* Quién soy y mi rol principal; los demás roles están en Mi perfil. */}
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
          {/* En celular el avatar abre «Tu perfil», que reúne tema, ayuda y
              cerrar sesión; en tablet y escritorio se oculta. */}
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
          type="button"
          className="appbar__scrim"
          onClick={() => setDrawerOpen(false)}
          aria-label="Cerrar navegación"
        />
      )}

      <div className="app-column" inert={drawerOpen || accountOpen || undefined}>
        <main id="main-content" ref={mainRef} tabIndex={-1} className="app-main">
          <PreferencesContext.Provider value={{ theme, navLayout, onTheme: handleTheme, onNavLayout: handleNavLayout }}>
            {children}
          </PreferencesContext.Provider>
        </main>
      </div>

      {hasDock && (
        <div className="mobile-dock" inert={accountOpen || undefined}>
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
