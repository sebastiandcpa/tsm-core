import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/plus-jakarta-sans/index.css'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { erpAvailable, erpLoginHref, loginHref } from '../../shared/hosts'
import { BenefitStrip, HeroDemo } from './HeroDemo'
import { HowItWorks, type StepControl } from './HowItWorks'
import { CompareSlider, WhyTabs } from './LandingSections'
import { LandingPhoto } from './LandingPhoto'
import { useInPageLinks } from './smoothScroll'
import { ArrowRight } from './landingIcons'
import { ERP_MODULES, FAQS, MES_MODULES, NEEDS, ROADMAP } from './landingContent'
import emblem from './media/emblema-104.webp'
import heroPhoto from './media/portada-soldadura-1200.webp'
import heroPhotoSmall from './media/portada-soldadura-720.webp'
import './landing.css'

function Brand({ size }: { size: number }) {
  return (
    <span className="lp-brand">
      <img src={emblem} alt="TSM Core" width={size} height={size} />
      <span className="lp-brand__label">MES y ERP para<br />metalmecánica</span>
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
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="lp-ingreso__panel">
        <a className="lp-ingreso__item" href={login}>
          <strong>TSM Core MES</strong>
          <span>Planta: órdenes, avance, personal e informes</span>
          <em>mes.tsmcore.com</em>
        </a>
        {erp ? (
          <a className="lp-ingreso__item" href={erpLoginHref()}>
            <strong>TSM Core ERP</strong>
            <span>Gestión: ventas, facturación y tesorería</span>
            <em>erp.tsmcore.com</em>
          </a>
        ) : (
          <div className="lp-ingreso__item is-soon" aria-disabled="true">
            <strong>TSM Core ERP <small>Próximamente</small></strong>
            <span>Gestión: ventas, facturación y tesorería</span>
            <em>erp.tsmcore.com</em>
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
          <a href="#soluciones">Dos sistemas</a>
          <a href="#porque">Por qué TSM Core</a>
          <a href="#faq">Preguntas</a>
        </nav>
        <EntryMenu login={login} />
      </div>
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
        <TopBar login={login} />
        <section id="inicio" className="lp-hero__grid">
          <div className="lp-hero__copy">
            <p className="lp-hero__kicker lp-rise lp-d1"><span>MES</span><span>ERP</span>Para metalmecánica</p>
            <h1 className="lp-rise lp-d2">Controla cada OT, <span className="lp-hero__em">del corte a la cobranza</span>.</h1>
            <p className="lp-rise lp-d3">MES para la planta. ERP para la oficina. Avance, personal, compras, facturas y cobros bajo la misma orden de trabajo.</p>
            <div className="lp-hero__ctas lp-rise lp-d4">
              <a className="lp-btn lp-btn--white lp-btn--lg" href={login}>Ingresar al MES<ArrowRight /></a>
              <a className="lp-btn lp-btn--ghost lp-btn--lg" href="#funciona">
                <span className="lp-btn__play"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8z" /></svg></span>
                Ver cómo funciona
              </a>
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
  return (
    <section id="quiero" className="lp-sec">
      <div className="lp-wrap">
        <header className="lp-head lp-reveal">
          <p className="lp-eyebrow">Planta y oficina</p>
          <h2 className="lp-h2">¿Qué te está frenando hoy?</h2>
        </header>
        <div className="lp-needs">
          {NEEDS.map((need) => (
            <article key={need.title} className={`lp-need lp-lift lp-reveal lp-need--${need.area.toLowerCase()}`}>
              <span className="lp-need__area">{need.area}</span>
              <div className="lp-need__top">
                <span className="lp-need__img"><img src={need.image} alt="" width="56" height="56" loading="lazy" decoding="async" /></span>
                <h3>{need.title}</h3>
              </div>
              <p>{need.answer}</p>
              <a href="#funciona" onClick={() => onPickStep(need.step)}>Ver paso {need.step + 1} →</a>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
})

/** Los dos sistemas de la familia, uno junto al otro. */
const Family = memo(function Family({ login }: { login: string }) {
  const erp = erpAvailable()
  return (
    <section id="soluciones" className="lp-sec lp-fam-sec">
      <div className="lp-wrap">
        <header className="lp-head lp-reveal">
          <p className="lp-eyebrow">Una familia, dos sistemas</p>
          <h2 className="lp-h2">La planta en el MES, la oficina en el ERP</h2>
          <p className="lp-lead">Dos sistemas, cada uno con sus usuarios y permisos. El mismo número de OT en los dos.</p>
        </header>
        <div className="lp-fam">
          <article className="lp-fam__sys lp-fam__sys--mes lp-reveal" aria-labelledby="lp-fam-mes">
            <header className="lp-fam__head">
              <div>
                <h3 id="lp-fam-mes">TSM Core <b>MES</b></h3>
                <p>Qué se fabrica, quién lo hace y cuánto falta.</p>
              </div>
              <span className="lp-fam__state is-live">En uso</span>
            </header>
            <div className="lp-fam__mods">
              {MES_MODULES.map((module) => (
                <div key={module.name} className="lp-module lp-lift">
                  <LandingPhoto src={module.image} alt="" loading="lazy" decoding="async" className="lp-module__photo" />
                  <span className="lp-module__veil" aria-hidden="true" />
                  <span className="lp-module__tag">{module.tag}</span>
                  <div className="lp-module__text"><h4>{module.name}</h4><span>{module.text}</span></div>
                </div>
              ))}
            </div>
            <div className="lp-fam__foot">
              <span>mes.tsmcore.com</span>
              <a className="lp-btn lp-btn--white" href={login}>Ingresar al MES<ArrowRight /></a>
            </div>
          </article>
          <article className="lp-fam__sys lp-fam__sys--erp lp-reveal" aria-labelledby="lp-fam-erp">
            <header className="lp-fam__head">
              <div>
                <h3 id="lp-fam-erp">TSM Core <b>ERP</b></h3>
                <p>Qué se vende, qué se compra, quién debe y a quién pagar.</p>
              </div>
              <span className={`lp-fam__state${erp ? ' is-live' : ''}`}>{erp ? 'En línea' : 'Próximamente en línea'}</span>
            </header>
            <ul className="lp-fam__list">
              {ERP_MODULES.map(([name, text]) => (
                <li key={name}><strong>{name}</strong><span>{text}</span></li>
              ))}
            </ul>
            <div className="lp-fam__foot">
              <span>erp.tsmcore.com</span>
              {erp
                ? <a className="lp-btn lp-btn--ink" href={erpLoginHref()}>Ingresar al ERP<ArrowRight /></a>
                : <span className="lp-fam__soon">Pronto en línea</span>}
            </div>
          </article>
        </div>
      </div>
    </section>
  )
})

/** Franja negra: la propuesta en tres golpes. */
const STATEMENT: [string, string][] = [
  ['Una OT.', 'Del packing list a la factura, el mismo número.'],
  ['Dos sistemas.', 'MES en la planta, ERP en la oficina.'],
  ['Todo registrado.', 'Quién, qué y cuándo, en cada movimiento.'],
]

const Statement = memo(function Statement() {
  return (
    <section className="lp-statement" aria-label="TSM Core en tres ideas">
      <div className="lp-wrap lp-statement__grid">
        {STATEMENT.map(([big, small]) => (
          <div key={big} className="lp-statement__item lp-reveal"><strong>{big}</strong><span>{small}</span></div>
        ))}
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
          <h2 className="lp-h2">Lo que funciona hoy y lo que sigue</h2>
          <p className="lp-lead">Lo hecho está hecho. Lo que falta, lo decimos.</p>
        </header>
        <div className="lp-road">
          <div className="lp-road__dash" aria-hidden="true" />
          {ROADMAP.map((item) => (
            <div key={item.when} className={`lp-road__item lp-reveal${item.current ? ' is-now' : ''}`}>
              <span className="lp-road__when">{item.when}</span>
              <div className="lp-road__card lp-lift"><h3>{item.name}</h3><p>{item.text}</p></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
})

const Faq = memo(function Faq() {
  return (
    <section id="faq" className="lp-sec lp-sec--compact">
      <div className="lp-wrap">
        <header className="lp-head lp-head--faq lp-reveal">
          <p className="lp-eyebrow">Preguntas frecuentes</p>
          <h2 className="lp-h2">Preguntas directas</h2>
        </header>
        <div className="lp-faq">
          {FAQS.map(([question, answer]) => (
            <div key={question} className="lp-faq__item lp-reveal"><h3>{question}</h3><p>{answer}</p></div>
          ))}
        </div>
      </div>
    </section>
  )
})

function Footer() {
  return (
    <footer className="lp-foot">
      <div className="lp-wrap lp-foot__inner">
        <Brand size={40} />
        <p>© 2026 TSM Core · Technology for Smart Manufacturing</p>
        <nav aria-label="Pie de página">
          <a href="#funciona">Cómo funciona</a>
          <a href="#soluciones">Dos sistemas</a>
        </nav>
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

  return (
    <div className="lp" ref={rootRef}>
      <Hero />
      <main>
        <Needs onPickStep={pickStep} />
        <HowItWorks controlRef={stepControl} />
        <WhyTabs />
        <CompareSlider />
        <Statement />
        <Family login={login} />
        <Roadmap />
        <Faq />
      </main>
      <Footer />
    </div>
  )
}
