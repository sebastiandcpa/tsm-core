import { useEffect, useState, type CSSProperties } from 'react'

/**
 * Escena de montaje del login: una torre de celosía en construcción, la grúa
 * torre que iza la siguiente viga, soldadura en el nudo superior, la nave de
 * fondo y perfiles de acero en el patio. Es estática por defecto; el botón
 * «Animar» la pone en marcha y la preferencia queda en este navegador.
 */

const MOTION_KEY = 'tsm.loginMotion'

const LEVELS = [790, 700, 615, 535, 470, 410]
const legLeft = (y: number) => 270 + ((790 - y) / 380) * 48
const legRight = (y: number) => 430 - ((790 - y) / 380) * 48

const SPARKS: Array<[number, number, number]> = [
  [-26, -18, 0], [-34, 6, 0.18], [-18, 22, 0.36], [14, 26, 0.12],
  [30, 4, 0.5], [22, -22, 0.28], [-8, -30, 0.62], [36, -10, 0.8],
]

const WINDOWS = [34, 78, 150, 194, 266, 310, 382, 426, 498, 542, 614, 658, 730]

function readMotionPreference() {
  try {
    return window.localStorage.getItem(MOTION_KEY) === 'on'
  } catch {
    return false
  }
}

export function LoginArtwork() {
  const [animated, setAnimated] = useState(false)

  useEffect(() => { setAnimated(readMotionPreference()) }, [])

  const toggle = () => {
    setAnimated((current) => {
      const next = !current
      try { window.localStorage.setItem(MOTION_KEY, next ? 'on' : 'off') } catch { /* sin almacenamiento */ }
      return next
    })
  }

  const bracing: string[] = []
  for (let index = 0; index < LEVELS.length - 1; index += 1) {
    const lower = LEVELS[index]
    const upper = LEVELS[index + 1]
    bracing.push(
      `M${legLeft(lower) + 6} ${lower}L${legRight(upper) - 4} ${upper}`,
      `M${legRight(lower) - 6} ${lower}L${legLeft(upper) + 4} ${upper}`,
    )
  }

  const mastBracing: string[] = []
  for (let y = 790; y > 280; y -= 34) mastBracing.push(`M614 ${y}L640 ${y - 17}L614 ${y - 34}`)
  const jibBracing: string[] = []
  for (let x = 340; x < 610; x += 26) jibBracing.push(`M${x} 266L${x + 13} 253L${x + 26} 266`)

  return <>
    <svg
      className={`login-art${animated ? ' is-animated' : ''}`}
      viewBox="0 0 800 1000"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="login-sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#0c1820" />
          <stop offset=".62" stopColor="#13252f" />
          <stop offset=".8" stopColor="#1d3442" />
        </linearGradient>
        <radialGradient id="login-horizon" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#3f6f93" stopOpacity=".42" />
          <stop offset="1" stopColor="#3f6f93" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="login-weld-glow" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff1c9" stopOpacity=".95" />
          <stop offset=".25" stopColor="#f6b64a" stopOpacity=".55" />
          <stop offset="1" stopColor="#f6b64a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="login-beam" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#c3d3de" />
          <stop offset="1" stopColor="#7d98ab" />
        </linearGradient>
        <pattern id="login-hazard" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="12" height="12" fill="#1b2831" />
          <rect width="6" height="12" fill="#e0a33a" />
        </pattern>
        <clipPath id="login-cable-clip">
          <rect x="0" y="272" width="800" height="728" />
        </clipPath>
      </defs>

      <rect width="800" height="1000" fill="url(#login-sky)" />
      <ellipse className="login-art__haze" cx="400" cy="770" rx="460" ry="120" fill="url(#login-horizon)" />

      {/* Nave de fondo con cubierta en diente de sierra */}
      <g className="login-art__plant">
        <path d="M0 790V716L52 690V716L104 690V716L156 690V716L208 690V716L260 690V716L312 690V716L364 690V716L416 690V716L468 690V716L520 690V716L572 690V716L624 690V716L676 690V716L728 690V716L780 690V716L800 706V790Z" fill="#162a37" />
        <path d="M700 716V640h16v76" fill="#162a37" />
        {WINDOWS.map((x) => <rect key={x} x={x} y="742" width="22" height="9" rx="1" className="login-art__window" />)}
      </g>

      {/* Patio */}
      <rect y="788" width="800" height="212" fill="#0b151c" />
      <path d="M0 789H800" stroke="#2c4455" strokeWidth="2" />
      <path d="M250 790h40v10h-40zM410 790h40v10h-40zM590 796h74v-14h-74z" fill="#24394a" />

      {/* Torre de celosía en montaje */}
      <g className="login-art__tower">
        <path d="M264 790h12l46-380h-8z" fill="#5b7a8f" />
        <path d="M424 790h12l-50-380h-8z" fill="#9db6c7" />
        {LEVELS.map((y) => (
          <path key={y} d={`M${legLeft(y) + 4} ${y}H${legRight(y) - 4}`} stroke="#7f9bb0" strokeWidth="5" strokeLinecap="round" />
        ))}
        {bracing.map((d) => <path key={d} d={d} stroke="#6c889c" strokeWidth="3.2" strokeLinecap="round" />)}
        {/* Empalmes esperando el siguiente tramo */}
        <path d="M313 410v-16M383 410v-16" stroke="#c9d8e2" strokeWidth="5" strokeLinecap="round" />
        <circle cx="318" cy="410" r="3" fill="#c9d8e2" />
        <circle cx="382" cy="410" r="3" fill="#c9d8e2" />
      </g>

      {/* Soldadura en el nudo superior */}
      <g className="login-art__weld">
        <circle className="login-art__weld-glow" cx="318" cy="412" r="38" fill="url(#login-weld-glow)" />
        {SPARKS.map(([dx, dy, delay]) => (
          <circle
            key={`${dx}-${dy}`}
            className="login-art__spark"
            cx="318"
            cy="412"
            r="1.8"
            style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${delay}s` } as CSSProperties}
          />
        ))}
      </g>

      {/* Grúa torre */}
      <g className="login-art__crane">
        <path d="M612 790V270M642 790V256" stroke="#5d7a8e" strokeWidth="4" />
        {mastBracing.map((d) => <path key={d} d={d} stroke="#4a6577" strokeWidth="2" fill="none" />)}
        <path d="M627 252V204" stroke="#5d7a8e" strokeWidth="4" strokeLinecap="round" />
        <path d="M627 206L352 252M627 206L766 252" stroke="#4a6577" strokeWidth="1.6" />
        <path d="M330 252H770M330 266H612" stroke="#7896ab" strokeWidth="3.4" strokeLinecap="round" />
        {jibBracing.map((d) => <path key={d} d={d} stroke="#4a6577" strokeWidth="1.8" fill="none" />)}
        <path d="M646 266H770" stroke="#7896ab" strokeWidth="3.4" />
        <rect x="728" y="266" width="40" height="34" rx="2" fill="url(#login-hazard)" />
        <rect x="644" y="262" width="30" height="26" rx="3" fill="#2a404f" />
        <rect x="650" y="267" width="18" height="10" rx="1.5" fill="#7fb0dc" opacity=".55" />
        <circle className="login-art__beacon" cx="332" cy="252" r="4" fill="#e5534b" />
      </g>

      {/* Carro, cable, gancho y viga izada */}
      <g className="login-art__trolley">
        <rect x="420" y="266" width="22" height="8" rx="1.5" fill="#9db6c7" />
        <g clipPath="url(#login-cable-clip)">
          <g className="login-art__load">
            <path d="M431 150V342" stroke="#9db6c7" strokeWidth="1.6" />
            <path d="M426 342h10v8a5 5 0 0 1-10 0z" fill="#e0a33a" />
            <g className="login-art__beam">
              <path d="M431 354L378 374M431 354L484 374" stroke="#8aa3b5" strokeWidth="1.4" />
              <rect x="368" y="374" width="126" height="13" rx="1.5" fill="url(#login-beam)" />
              <path d="M368 377.5h126M368 383.5h126" stroke="#5d7a8e" strokeWidth="1" />
            </g>
          </g>
        </g>
      </g>

      {/* Material en el patio: tubos y perfiles H */}
      <g className="login-art__stock">
        {[[64, 872], [106, 872], [148, 872], [85, 836], [127, 836]].map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r="20" fill="#2c4453" stroke="#6f8ea6" strokeWidth="2" />
            <circle cx={cx} cy={cy} r="12.5" fill="#0d1a22" />
          </g>
        ))}
        {[[486, 846], [540, 846], [513, 804]].map(([x, y]) => (
          <path key={`${x}-${y}`} d={`M${x} ${y}h44v7h-18v26h18v7h-44v-7h18v-26h-18z`} fill="#6f8ea6" stroke="#9db6c7" strokeWidth="1" />
        ))}
      </g>
    </svg>

    <button
      type="button"
      className="login-art-toggle"
      onClick={toggle}
      aria-pressed={animated}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {animated
          ? <path d="M5 3.5v9M11 3.5v9" />
          : <path d="M5.5 3.2v9.6l7-4.8z" />}
      </svg>
      {animated ? 'Pausar' : 'Animar'}
    </button>
  </>
}
