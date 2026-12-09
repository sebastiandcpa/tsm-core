import '@fontsource/barlow/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { erpAvailable, erpLoginHref, loginHref } from '../../shared/hosts'
import { ArchitectureMap } from './ArchitectureMap'
import { BenefitStrip, HeroDemo } from './HeroDemo'
import { HowItWorks, type StepControl } from './HowItWorks'
import { CompareSlider, WhyTabs } from './LandingSections'
import { useInPageLinks } from './smoothScroll'
import { ArrowRight } from './landingIcons'
import { ERP_MODULES, FAQS, MES_MODULES, NEEDS, ROADMAP, type Module, type Need } from './landingContent'
import { ModuleIcon } from './moduleIcons'
import emblem from './media/emblema-104.webp'
import heroPhoto from './media/portada-soldadura-1200.webp'
import heroPhotoSmall from './media/portada-soldadura-720.webp'
import './landing.css'

function Brand({ size }: { size: number }) {
  return (
    <span className="lp-brand">
      <img src={emblem} alt="TSM Core" width={size} height={size} />
      <span className="lp-brand__label">Technology for<br />Smart Manufacturing</span>
    </span>
  )
}

/**
 * «Ingresar» abre las dos entradas de la familia TSM Core: el MES (planta) y el
 * ERP (gestión). El ERP aparece como próximo mientras no esté publicado.
 */
function EntryMenu({ login }: { login: string }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current
      if (!menu?.open) return
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return
        menu.open = false
        menu.querySelector('summary')?.focus()
        return
      }
      if (!menu.contains(event.target as Node)) menu.open = false
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [])
  const erp = erpAvailable()
  return (
    <details ref={ref} className="lp-ingreso lp-top__login">
      <summary className="lp-btn lp-btn--white lp-ingreso__toggle">
        Ingresar
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="lp-ingreso__panel">
        <a className="lp-ingreso__item" href={login}>
          <strong>TSM Core MES</strong>
          <span>Planta: órdenes, avance, personal e informes</span>
        </a>
        {erp ? (
          <a className="lp-ingreso__item" href={erpLoginHref()}>
            <strong>TSM Core ERP</strong>
            <span>Gestión: ventas, facturación y tesorería</span>
          </a>
        ) : (
          <div className="lp-ingreso__item is-soon" aria-disabled="true">
            <strong>TSM Core ERP <small>Próximamente</small></strong>
            <span>Gestión: ventas, facturación y tesorería</span>
          </div>
        )}
      </div>
    </details>
  )
}

/**
 * Encabezado fijo: transparente sobre la portada y blanco en cuanto se baja.
 * Sólo este componente se vuelve a pintar al cambiar; el resto de la página no.
 */
function TopBar({ login }: { login: string }) {
  const [solid, setSolid] = useState(false)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      setSolid(window.scrollY > 8)
    }
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <header className={`lp-top${solid ? ' is-solid' : ''}`}>
      <div className="lp-wrap lp-top__inner">
        <a href="#inicio" className="lp-top__home" aria-label="TSM Core, inicio"><Brand size={52} /></a>
        <nav aria-label="Secciones" className="lp-top__nav">
          <a href="#funciona">Cómo funciona</a>
          <a href="#porque">Por qué TSM Core</a>
          <a href="#soluciones">Dos sistemas</a>
          <a href="#faq">Preguntas</a>
        </nav>
        <EntryMenu login={login} />
      </div>
      <span className="lp-progress" aria-hidden="true" />
    </header>
  )
}

function Hero() {
  const login = loginHref()
  return (
    <div className="lp-fold">
      <div className="lp-hero">
        <img className="lp-hero__photo" src={heroPhoto} srcSet={`${heroPhotoSmall} 720w, ${heroPhoto} 1200w`} sizes="100vw" alt="" aria-hidden="true" decoding="async" fetchPriority="low" />
        <div className="lp-hero__veil" aria-hidden="true" />
        <div className="lp-hero__halo" aria-hidden="true" />
        <div className="lp-mesh" aria-hidden="true" />
        <TopBar login={login} />
        <section id="inicio" className="lp-hero__grid">
          <div className="lp-hero__copy">
            <p className="lp-hero__kicker lp-rise lp-d1"><span>MES</span><span>ERP</span>Plataforma industrial</p>
            <h1 className="lp-rise lp-d2">Producción y gestión, <span className="lp-hero__em">en una sola plataforma</span>.</h1>
            <p className="lp-rise lp-d3">TSM Core reúne dos sistemas alrededor de la orden de trabajo: el MES registra lo que pasa en la planta —avance, personal, materiales y evidencias— y el ERP ordena la gestión de la empresa: ventas, compras, tesorería e inventario.</p>
            <div className="lp-hero__ctas lp-rise lp-d4">
              <a className="lp-btn lp-btn--white lp-btn--lg" href={login}>Ingresar al MES<ArrowRight /></a>
              <a className="lp-btn lp-btn--ghost lp-btn--lg" href="#funciona">Ver cómo funciona</a>
            </div>
          </div>
          <HeroDemo />
        </section>
        <BenefitStrip />
      </div>
    </div>
  )
}

const Needs = memo(function Needs({ onPickStep }: { onPickStep: (step: number) => void }) {
  const areas: Need['area'][] = ['Planta', 'Oficina']
  return (
    <section id="quiero" className="lp-sec">
      <div className="lp-wrap">
        <header className="lp-head lp-reveal">
          <p className="lp-eyebrow">Planta y oficina</p>
          <h2 className="lp-h2">¿Qué necesitas resolver?</h2>
        </header>
        <div className="lp-needs">
          {areas.map((area) => (
            <div key={area} className={`lp-needs__col lp-needs__col--${area.toLowerCase()} lp-reveal`}>
              <p className="lp-needs__head"><strong>{area}</strong><span>{area === 'Planta' ? 'en el MES' : 'en el ERP'}</span></p>
              <ol>
                {NEEDS.filter((need) => need.area === area).map((need, i) => (
                  <li key={need.title}>
                    <a className="lp-need" href="#funciona" onClick={() => onPickStep(need.step)}>
                      <span className="lp-need__num">{String(i + 1).padStart(2, '0')}</span>
                      <span className="lp-need__body"><h3>{need.title}</h3><span>{need.answer}</span></span>
                      <span className="lp-need__go">Paso {need.step + 1}<ArrowRight /></span>
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
})

function SystemCard({ system, line, state, live, modules, domain, action }: {
  system: 'MES' | 'ERP'; line: string; state: string; live: boolean; modules: Module[]; domain: string; action: ReactNode
}) {
  const id = `lp-fam-${system.toLowerCase()}`
  return (
    <article className={`lp-fam__sys lp-fam__sys--${system.toLowerCase()} lp-reveal`} aria-labelledby={id}>
      <header className="lp-fam__head">
        <div className="lp-fam__title">
          <h3 id={id}>TSM Core <b>{system}</b></h3>
          <p>{line}</p>
        </div>
        <span className={`lp-fam__state${live ? ' is-live' : ''}`}><i aria-hidden="true" />{state}</span>
      </header>
      <ul className="lp-fam__mods">
        {modules.map((module) => (
          <li key={module.name}>
            <ModuleIcon name={module.name} />
            <span><strong>{module.name}</strong><span>{module.text}</span></span>
          </li>
        ))}
      </ul>
      <div className="lp-fam__foot">
        <code>{domain}</code>
        {action}
      </div>
    </article>
  )
}

/** Los dos sistemas de la familia, con la misma estructura uno junto al otro. */
const Family = memo(function Family({ login }: { login: string }) {
  const erp = erpAvailable()
  return (
    <section id="soluciones" className="lp-sec lp-fam-sec">
      <div className="lp-wrap">
        <header className="lp-head lp-reveal">
          <p className="lp-eyebrow">Una familia, dos sistemas</p>
          <h2 className="lp-h2">La planta en el MES, la oficina en el ERP</h2>
          <p className="lp-lead">Cada uno con su acceso, sus usuarios y sus permisos, y la orden de trabajo como referencia común entre los dos.</p>
        </header>
        <div className="lp-fam">
          <SystemCard
            system="MES" line="Lo que se fabrica, quién lo hace y cuánto falta para terminar." state="En uso" live
            modules={MES_MODULES} domain="mes.tsmcore.com"
            action={<a className="lp-btn lp-btn--white" href={login}>Ingresar al MES<ArrowRight /></a>}
          />
          <SystemCard
            system="ERP" line="Lo que se vende, se compra, se cobra y se paga, con su respaldo." state={erp ? 'En línea' : 'Próximamente en línea'} live={erp}
            modules={ERP_MODULES.map(([name, text]) => ({ name, text }))} domain="erp.tsmcore.com"
            action={erp ? <a className="lp-btn lp-btn--ink" href={erpLoginHref()}>Ingresar al ERP<ArrowRight /></a> : <span className="lp-fam__soon">Pronto en línea</span>}
          />
        </div>
      </div>
    </section>
  )
})

const Roadmap = memo(function Roadmap() {
  return (
    <section id="crecer" className="lp-sec lp-soft">
      <div className="lp-wrap">
        <header className="lp-head lp-reveal">
          <p className="lp-eyebrow">Hoja de ruta</p>
          <h2 className="lp-h2">De la planta a la empresa completa</h2>
          <p className="lp-lead">Primero la planta, luego la oficina. Lo que todavía falta se presenta como próximo, nunca como hecho.</p>
        </header>
        <ol className="lp-road">
          {ROADMAP.map((item, i) => (
            <li key={item.when} className={`lp-road__step lp-road__step--${i} lp-reveal${item.current ? ' is-now' : ''}`}>
              <span className="lp-road__node" aria-hidden="true" />
              <span className="lp-road__when">{item.when}</span>
              <h3>{item.name}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
})

const Faq = memo(function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  const half = Math.ceil(FAQS.length / 2)
  const column = (offset: number) => (
    <div className="lp-faq__list">
      {FAQS.slice(offset, offset + half).map(([question, answer], i) => {
        const index = offset + i
        const isOpen = open === index
        return (
          <div key={question} className={`lp-faq__item${isOpen ? ' is-open' : ''}`}>
            <h3>
              <button
                type="button"
                id={`lp-faq-q${index}`}
                aria-expanded={isOpen}
                aria-controls={`lp-faq-a${index}`}
                onClick={() => setOpen(isOpen ? null : index)}
              >
                <span>{question}</span>
                <span className="lp-faq__icon" aria-hidden="true" />
              </button>
            </h3>
            <div className="lp-faq__answer" id={`lp-faq-a${index}`} role="region" aria-labelledby={`lp-faq-q${index}`}>
              <div><p>{answer}</p></div>
            </div>
          </div>
        )
      })}
    </div>
  )
  return (
    <section id="faq" className="lp-sec">
      <div className="lp-wrap">
        <header className="lp-head lp-reveal">
          <p className="lp-eyebrow">Preguntas frecuentes</p>
          <h2 className="lp-h2">Antes de empezar</h2>
          <p className="lp-lead">Lo que suelen preguntar antes de trabajar con el MES y el ERP.</p>
        </header>
        <div className="lp-faq lp-reveal">
          {column(0)}
          {column(half)}
        </div>
      </div>
    </section>
  )
})

function Footer() {
  return (
    <footer className="lp-foot">
      <div className="lp-wrap">
        <div className="lp-foot__top">
          <div className="lp-foot__about">
            <Brand size={44} />
            <p>Dos sistemas alrededor de la orden de trabajo: el MES lleva la planta y el ERP, la oficina.</p>
          </div>
          <nav className="lp-foot__col" aria-label="Pie de página">
            <h2>Recorrido</h2>
            <a href="#funciona">Cómo funciona</a>
            <a href="#porque">Por qué TSM Core</a>
            <a href="#soluciones">Dos sistemas</a>
            <a href="#crecer">Hoja de ruta</a>
          </nav>
          <div className="lp-foot__col">
            <h2>Sistemas</h2>
            <p className="lp-foot__sys"><span>TSM Core MES</span><em className="is-live">En uso</em></p>
            <p className="lp-foot__sys"><span>TSM Core ERP</span><em>Próximamente</em></p>
          </div>
        </div>
        <div className="lp-foot__bar">
          <p>© 2026 TSM Core. Todos los derechos reservados.</p>
          <a href="#inicio" className="lp-foot__up">Volver arriba <span aria-hidden="true">↑</span></a>
        </div>
      </div>
    </footer>
  )
}

export default function LandingPage() {
  const stepControl = useRef<StepControl | null>(null)
  const pickStep = useCallback((step: number) => stepControl.current?.(step), [])
  const rootRef = useRef<HTMLDivElement>(null)
  useInPageLinks(rootRef)
  const login = loginHref()

  // Mientras la landing está montada la página se desplaza con el documento
  // (no con `body`, como en la aplicación); los enlaces internos bajan con
  // useInPageLinks, sin dejar el `#sección` en la URL.
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('lp-page')
    return () => root.classList.remove('lp-page')
  }, [])

  // Las animaciones continuas solo corren en la parte de la página que se ve:
  // fuera de la pantalla se pausan y no gastan procesador ni batería.
  useEffect(() => {
    const host = rootRef.current
    if (!host || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.classList.toggle('lp-off', !entry.isIntersecting)
    }, { rootMargin: '200px 0px' })
    host.querySelectorAll('.lp-hero, main > section').forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [])

  return (
    <div className="lp" ref={rootRef}>
      <Hero />
      <main>
        <Needs onPickStep={pickStep} />
        <HowItWorks controlRef={stepControl} />
        <WhyTabs />
        <CompareSlider />
        <ArchitectureMap />
        <Family login={login} />
        <Roadmap />
        <Faq />
      </main>
      <Footer />
    </div>
  )
}
