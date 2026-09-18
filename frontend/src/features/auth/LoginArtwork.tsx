import { useEffect, useState, type CSSProperties } from 'react'

/**
 * Escena del login: una torre triangular de celosía en fabricación en el
 * patio de la planta. Un soldador arrodillado une un nudo de la pata izquierda
 * y otro operario amola la pata derecha. Es estática por defecto; el botón
 * «Animar» la pone en marcha y la preferencia queda en este navegador.
 */

const MOTION_KEY = 'tsm.loginMotion'

const LEVELS = [790, 700, 615, 535, 470, 410]
const legLeft = (y: number) => 270 + ((790 - y) / 380) * 48
const legRight = (y: number) => 430 - ((790 - y) / 380) * 48

/** Punto de soldadura y punto de contacto del disco, en coordenadas de la escena. */
const WELD = { x: 274, y: 704 }
const GRIND = { x: 430, y: 722 }

type Spark = [dx: number, dy: number, delay: number]

const WELD_SPARKS: Spark[] = [
  [-20, -14, 0], [-26, 6, 0.16], [-12, 20, 0.34], [10, 22, 0.1],
  [22, 2, 0.46], [16, -18, 0.26], [-4, -24, 0.58], [26, 12, 0.72],
]
// La amoladora proyecta las chispas hacia abajo y lejos del operario.
const GRIND_SPARKS: Spark[] = [
  [-30, 26, 0], [-44, 18, 0.1], [-22, 38, 0.2], [-52, 30, 0.3],
  [-36, 44, 0.4], [-18, 30, 0.5], [-48, 8, 0.6], [-28, 50, 0.7],
  [-58, 22, 0.8], [-40, 34, 0.9],
]

const WINDOWS = [34, 78, 150, 194, 266, 310, 382, 426, 498, 542, 614, 658, 730]

const SKIN = '#b98a6a'
const TROUSERS = '#27394a'
const SLEEVE = '#2f4a5c'
const VEST = '#e0a33a'
const REFLECT = '#e6eef2'
const GLOVE = '#7a6346'
const BOOT = '#141d24'

function readMotionPreference() {
  try {
    return window.localStorage.getItem(MOTION_KEY) === 'on'
  } catch {
    return false
  }
}

function Sparks({ origin, sparks, className }: { origin: { x: number; y: number }; sparks: Spark[]; className: string }) {
  return <g className={className}>
    {sparks.map(([dx, dy, delay]) => (
      <circle
        key={`${dx}-${dy}`}
        className="login-art__spark"
        cx={origin.x}
        cy={origin.y}
        r="1.7"
        style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${delay}s` } as CSSProperties}
      />
    ))}
  </g>
}

/** Operario de pie con amoladora angular; origen en el centro de los pies. */
function Grinder() {
  return <g className="login-art__worker" transform="translate(505 790)">
    <rect x="-19" y="-6" width="15" height="6" rx="2" fill={BOOT} />
    <rect x="3" y="-6" width="15" height="6" rx="2" fill={BOOT} />
    <path d="M-15 -52L-14 -5H-5L-1 -42L3 -5H12L14 -52Z" fill={TROUSERS} />
    <path d="M-16 -97Q-18 -72 -15 -50H15Q18 -72 16 -97Q0 -103 -16 -97Z" fill={VEST} />
    <path d="M-15 -67H15M-15 -58H15" stroke={REFLECT} strokeWidth="2.6" />
    <rect x="-5" y="-106" width="10" height="9" fill={SKIN} />
    <circle cx="0" cy="-114" r="9.5" fill={SKIN} />
    <path d="M-11 -116Q-11 -128 0 -129Q11 -128 11 -116Z" fill="#eef3f6" />
    <path d="M-14 -116H13" stroke="#eef3f6" strokeWidth="3" strokeLinecap="round" />
    <g className="login-art__tool login-art__tool--grinder">
      <path d="M11 -92L-8 -76L-40 -72" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M-12 -92L-26 -74L-44 -64" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="-64" y="-73" width="26" height="9" rx="3.5" fill="#5d7282" />
      <rect x="-70" y="-78" width="9" height="19" rx="2" fill="#46596a" />
      <path d="M-66 -80A11 11 0 0 0 -66 -56" stroke="#8ea4b3" strokeWidth="3" fill="none" />
      <circle cx="-73" cy="-68" r="8.5" fill="#9db6c7" opacity=".9" />
      <circle cx="-40" cy="-72" r="4.6" fill={GLOVE} />
      <circle cx="-44" cy="-64" r="4.6" fill={GLOVE} />
    </g>
  </g>
}

/** Soldador arrodillado con careta; origen en la rodilla apoyada. */
function Welder() {
  return <g className="login-art__worker" transform="translate(222 790)">
    <path d="M-2 -7H-30V0H-2Z" fill={TROUSERS} />
    <rect x="-40" y="-7" width="12" height="7" rx="2" fill={BOOT} />
    <path d="M-6 -42L2 -6H-8L-16 -40Z" fill={TROUSERS} />
    <path d="M-10 -44L22 -38L24 -4H16L14 -30L-12 -34Z" fill={TROUSERS} />
    <rect x="14" y="-6" width="16" height="6" rx="2" fill={BOOT} />
    <path d="M-16 -42Q-10 -64 2 -86L22 -80Q14 -60 8 -38Z" fill={VEST} />
    <path d="M-12 -58L14 -52M-9 -50L12 -45" stroke={REFLECT} strokeWidth="2.6" />
    <circle cx="16" cy="-96" r="9.5" fill={SKIN} />
    <path d="M8 -104Q18 -110 27 -101L28 -86Q20 -84 14 -88Z" fill="#33495a" />
    <rect className="login-art__visor" x="20" y="-99" width="6" height="7" rx="1.2" fill="#f6b64a" opacity=".55" />
    <g className="login-art__tool login-art__tool--torch">
      <path d="M6 -80L22 -66L40 -72" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M16 -84L30 -76L42 -80" stroke={SLEEVE} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M40 -74L52 -86" stroke="#9db6c7" strokeWidth="3" strokeLinecap="round" />
      <circle cx="40" cy="-73" r="4.6" fill={GLOVE} />
      <circle cx="43" cy="-80" r="4.2" fill={GLOVE} />
      <path d="M-40 -2Q-70 -6 -86 4" stroke="#44596a" strokeWidth="2" fill="none" />
    </g>
  </g>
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
        <radialGradient id="login-arc-glow" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff1c9" stopOpacity=".95" />
          <stop offset=".25" stopColor="#f6b64a" stopOpacity=".5" />
          <stop offset="1" stopColor="#f6b64a" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="800" height="1000" fill="url(#login-sky)" />
      <ellipse className="login-art__haze" cx="400" cy="770" rx="460" ry="120" fill="url(#login-horizon)" />

      {/* Nave de la planta con cubierta en diente de sierra */}
      <g className="login-art__plant">
        <path d="M0 790V716L52 690V716L104 690V716L156 690V716L208 690V716L260 690V716L312 690V716L364 690V716L416 690V716L468 690V716L520 690V716L572 690V716L624 690V716L676 690V716L728 690V716L780 690V716L800 706V790Z" fill="#162a37" />
        <path d="M700 716V640h16v76" fill="#162a37" />
        {WINDOWS.map((x) => <rect key={x} x={x} y="742" width="22" height="9" rx="1" className="login-art__window" />)}
      </g>

      {/* Patio */}
      <rect y="788" width="800" height="212" fill="#0b151c" />
      <path d="M0 789H800" stroke="#2c4455" strokeWidth="2" />
      <path d="M250 790h40v10h-40zM410 790h40v10h-40z" fill="#24394a" />

      {/* Torre triangular de celosía */}
      <g className="login-art__tower">
        <path d="M264 790h12l46-380h-8z" fill="#5b7a8f" />
        <path d="M424 790h12l-50-380h-8z" fill="#9db6c7" />
        {LEVELS.map((y) => (
          <path key={y} d={`M${legLeft(y) + 4} ${y}H${legRight(y) - 4}`} stroke="#7f9bb0" strokeWidth="5" strokeLinecap="round" />
        ))}
        {bracing.map((d) => <path key={d} d={d} stroke="#6c889c" strokeWidth="3.2" strokeLinecap="round" />)}
        <path d="M313 410v-16M383 410v-16" stroke="#c9d8e2" strokeWidth="5" strokeLinecap="round" />
        <circle cx="318" cy="410" r="3" fill="#c9d8e2" />
        <circle cx="382" cy="410" r="3" fill="#c9d8e2" />
      </g>

      {/* Material en el patio */}
      <g className="login-art__stock">
        {[[64, 872], [106, 872], [148, 872], [85, 836], [127, 836]].map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r="20" fill="#2c4453" stroke="#6f8ea6" strokeWidth="2" />
            <circle cx={cx} cy={cy} r="12.5" fill="#0d1a22" />
          </g>
        ))}
        {[[600, 846], [654, 846], [627, 804]].map(([x, y]) => (
          <path key={`${x}-${y}`} d={`M${x} ${y}h44v7h-18v26h18v7h-44v-7h18v-26h-18z`} fill="#6f8ea6" stroke="#9db6c7" strokeWidth="1" />
        ))}
      </g>

      {/* Operarios */}
      <Welder />
      <Grinder />

      {/* Arco de soldadura y chispas */}
      <circle className="login-art__glow login-art__glow--weld" cx={WELD.x} cy={WELD.y} r="34" fill="url(#login-arc-glow)" />
      <circle className="login-art__glow login-art__glow--grind" cx={GRIND.x} cy={GRIND.y} r="24" fill="url(#login-arc-glow)" />
      <Sparks origin={WELD} sparks={WELD_SPARKS} className="login-art__sparks" />
      <Sparks origin={GRIND} sparks={GRIND_SPARKS} className="login-art__sparks login-art__sparks--grind" />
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
