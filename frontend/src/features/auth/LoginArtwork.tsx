import { useEffect, useState, type CSSProperties } from 'react'

/**
 * Escena del login: una torre cuadrada de celosía con domo de radar, en el
 * patio de la planta. Un soldador arrodillado une un nudo de la pata izquierda
 * y otro, sobre un caballete, suelda el tramo superior de la pata derecha. Es estática por defecto; el botón
 * «Animar» la pone en marcha y la preferencia queda en este navegador.
 */

const MOTION_KEY = 'tsm.loginMotion'

/** Torre cuadrada de celosía: tramos alternados rojo y blanco, escalera interior. */
const TOWER = { left: 298, right: 422, backLeft: 314, backRight: 406 }
const LEVELS = [790, 715, 640, 565, 490, 415, 340]
const RED = '#c4382f'
const RED_BACK = '#8a2923'
const WHITE = '#e3e9ed'
const WHITE_BACK = '#8fa2af'
const panelColor = (index: number) => (index % 2 === 0 ? RED : WHITE)
const panelBack = (index: number) => (index % 2 === 0 ? RED_BACK : WHITE_BACK)

/** Puntos de soldadura en coordenadas de la escena: nudo bajo y nudo del tramo superior. */
const WELD = { x: 299, y: 706 }
const WELD_HIGH = { x: 422, y: 642 }

type Spark = [dx: number, dy: number, delay: number]

const WELD_SPARKS: Spark[] = [
  [-20, -14, 0], [-26, 6, 0.16], [-12, 20, 0.34], [10, 22, 0.1],
  [22, 2, 0.46], [16, -18, 0.26], [-4, -24, 0.58], [26, 12, 0.72],
]
// En el nudo alto las chispas caen: dominan los desplazamientos hacia abajo.
const WELD_HIGH_SPARKS: Spark[] = [
  [-16, 18, 0.05], [-24, 34, 0.22], [-6, 40, 0.4], [12, 30, 0.14],
  [20, 12, 0.52], [8, -14, 0.3], [-14, -10, 0.66], [2, 48, 0.84],
]

const WINDOWS = [34, 78, 150, 194, 266, 310, 382, 426, 498, 542, 614, 658, 730]

const SKIN = '#b98a6a'
// Uniforme de planta: camisa azul marino, jean con cinta reflectiva en la
// basta, mandil de cuero, casco azul con careta y botas de seguridad claras.
const TROUSERS = '#4a6891'
const SLEEVE = '#223a6b'
const SHIRT = '#26427a'
const APRON = '#8c6a47'
const APRON_STRAP = '#5e4630'
const HELMET = '#2f6fd0'
const REFLECT = '#e6eef2'
const GLOVE = '#7a6346'
const BOOT = '#c9b48f'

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

/**
 * Soldador de pie sobre un caballete, trabajando el nudo del tramo superior;
 * origen en el centro de los pies, sobre la tabla del caballete.
 */
function StandingWelder() {
  return <g className="login-art__worker" transform="translate(490 724)">
    <rect x="-19" y="-6" width="15" height="6" rx="2" fill={BOOT} />
    <rect x="3" y="-6" width="15" height="6" rx="2" fill={BOOT} />
    <path d="M-15 -52L-14 -5H-5L-1 -42L3 -5H12L14 -52Z" fill={TROUSERS} />
    <path d="M-14 -14H-5M3 -14H12" stroke={REFLECT} strokeWidth="2.4" />
    <path d="M-16 -97Q-18 -72 -15 -50H15Q18 -72 16 -97Q0 -103 -16 -97Z" fill={SHIRT} />
    <path d="M-9 -91L-4 -101M9 -91L4 -101" stroke={APRON_STRAP} strokeWidth="2" />
    <path d="M-10 -91H10L13 -52L12 -20H-12L-13 -52Z" fill={APRON} />
    <path d="M-13 -60H13" stroke={APRON_STRAP} strokeWidth="1.6" />
    <rect x="-5" y="-106" width="10" height="9" fill={SKIN} />
    <circle cx="-1" cy="-114" r="9.5" fill={SKIN} />
    <path d="M6 -124Q-6 -130 -14 -120L-15 -104Q-7 -101 0 -106Z" fill="#1f2a36" />
    <path d="M-12 -119Q-1 -134 10 -119Z" fill={HELMET} />
    <path d="M-15 -119H12" stroke={HELMET} strokeWidth="2.4" strokeLinecap="round" />
    <rect className="login-art__visor" x="-15" y="-119" width="6" height="7" rx="1.2" fill="#f6b64a" opacity=".55" />
    <g className="login-art__tool login-art__tool--torch-high">
      <path d="M11 -92L-10 -84L-40 -86" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M-12 -92L-28 -80L-46 -80" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M-48 -80L-68 -82" stroke="#9db6c7" strokeWidth="3" strokeLinecap="round" />
      <circle cx="-40" cy="-86" r="4.4" fill={GLOVE} />
      <circle cx="-46" cy="-80" r="4.6" fill={GLOVE} />
    </g>
  </g>
}

/** Caballete de trabajo bajo el soldador del tramo superior. */
function Trestle() {
  return <g className="login-art__trestle">
    <path d="M460 731L454 790M524 731L530 790M458 748L526 780M526 748L458 780" stroke="#3e5566" strokeWidth="3.5" strokeLinecap="round" />
    <rect x="448" y="724" width="86" height="7" rx="1.5" fill="#6f8ea6" />
  </g>
}

/** Soldador arrodillado con careta; origen en la rodilla apoyada. */
function Welder() {
  return <g className="login-art__worker" transform="translate(247 792)">
    <path d="M-2 -7H-30V0H-2Z" fill={TROUSERS} />
    <rect x="-40" y="-7" width="12" height="7" rx="2" fill={BOOT} />
    <path d="M-6 -42L2 -6H-8L-16 -40Z" fill={TROUSERS} />
    <path d="M-10 -44L22 -38L24 -4H16L14 -30L-12 -34Z" fill={TROUSERS} />
    <rect x="14" y="-6" width="16" height="6" rx="2" fill={BOOT} />
    <path d="M16 -14L25 -15" stroke={REFLECT} strokeWidth="2.4" />
    <path d="M-16 -42Q-10 -64 2 -86L22 -80Q14 -60 8 -38Z" fill={SHIRT} />
    <path d="M6 -80L14 -90" stroke={APRON_STRAP} strokeWidth="2" />
    <path d="M6 -79L21 -75Q15 -58 11 -39L-1 -41Z" fill={APRON} />
    <path d="M-6 -41L20 -37L22 -27L-4 -31Z" fill={APRON} />
    <circle cx="16" cy="-96" r="9.5" fill={SKIN} />
    <path d="M8 -104Q18 -110 27 -101L28 -86Q20 -84 14 -88Z" fill="#1f2a36" />
    <path d="M6 -101Q16 -116 27 -101Z" fill={HELMET} />
    <path d="M4 -101H30" stroke={HELMET} strokeWidth="2.4" strokeLinecap="round" />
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

  const panels = LEVELS.slice(0, -1).map((lower, index) => ({ index, lower, upper: LEVELS[index + 1] }))
  const railPosts: number[] = []
  for (let x = 268; x <= 452; x += 23) railPosts.push(x)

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
        <radialGradient id="login-dome" cx=".38" cy=".32" r=".72">
          <stop offset="0" stopColor="#f7f9fa" />
          <stop offset=".65" stopColor="#d9e1e6" />
          <stop offset="1" stopColor="#9fb0bc" />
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

      {/* Torre, operarios y chispas vistos desde más atrás: escala 0,72 anclada al
          suelo, con el eje algo a la derecha para dejar libre la marca. */}
      <g transform="translate(146.56 221.2) scale(.72)">
      {/* Domo del radar sobre la plataforma */}
      <g className="login-art__dome">
        <circle cx="360" cy="262" r="64" fill="url(#login-dome)" />
        <path d="M300 286Q360 304 420 286" stroke="#aebdc7" strokeWidth="1.2" fill="none" opacity=".7" />
      </g>

      {/* Torre de celosía: patas traseras, escalera, frente y plataforma */}
      <g className="login-art__tower">
        {panels.map(({ index, lower, upper }) => (
          <g key={`back-${lower}`}>
            <path d={`M${TOWER.backLeft} ${lower}V${upper}M${TOWER.backRight} ${lower}V${upper}`} stroke={panelBack(index)} strokeWidth="3" />
            <path d={`M${TOWER.backLeft} ${lower}L${TOWER.backRight} ${upper}`} stroke={panelBack(index)} strokeWidth="2" opacity=".7" />
          </g>
        ))}

        {/* Escalera interior en zigzag con descansos */}
        {panels.map(({ index, lower, upper }) => {
          const fromLeft = index % 2 === 0
          const x1 = fromLeft ? 318 : 402
          const x2 = fromLeft ? 402 : 318
          return <g key={`stair-${lower}`} className="login-art__stair">
            <path d={`M${x1} ${lower - 4}L${x2} ${upper + 10}`} stroke={RED} strokeWidth="3.4" strokeLinecap="round" />
            <path d={`M${x1} ${lower - 16}L${x2} ${upper - 2}`} stroke={RED_BACK} strokeWidth="1.6" strokeLinecap="round" />
            <path d={`M${x2 - 10} ${upper + 10}H${x2 + 10}`} stroke={RED} strokeWidth="3" strokeLinecap="round" />
          </g>
        })}

        {panels.map(({ index, lower, upper }) => (
          <g key={`front-${lower}`}>
            <path d={`M${TOWER.left + 4} ${lower}V${upper}M${TOWER.right - 4} ${lower}V${upper}`} stroke={panelColor(index)} strokeWidth="8" />
            <path d={`M${TOWER.left + 6} ${lower - 3}L${TOWER.right - 6} ${upper + 3}M${TOWER.right - 6} ${lower - 3}L${TOWER.left + 6} ${upper + 3}`} stroke={panelColor(index)} strokeWidth="3.4" strokeLinecap="round" />
            <path d={`M${TOWER.left} ${upper}H${TOWER.right}`} stroke={panelColor(index + 1)} strokeWidth="5" />
          </g>
        ))}
        <path d={`M${TOWER.left} 790H${TOWER.right}`} stroke={RED} strokeWidth="6" />

        {/* Plataforma superior con ménsulas y baranda */}
        <path d="M306 392L274 344M414 392L446 344" stroke={RED} strokeWidth="4" strokeLinecap="round" />
        <path d="M262 330H458L446 344H274Z" fill={RED} />
        <path d="M262 330H458" stroke="#e05a4f" strokeWidth="2" />
        {railPosts.map((x) => <path key={x} d={`M${x} 330V312`} stroke={WHITE} strokeWidth="2" />)}
        <path d="M266 312H454M266 321H454" stroke={WHITE} strokeWidth="2" />
      </g>

      </g>

      <g transform="translate(146.56 221.2) scale(.72)">
      {/* Operarios */}
      <Welder />
      <Trestle />
      <StandingWelder />

      {/* Arco de soldadura y chispas */}
      <circle className="login-art__glow login-art__glow--weld" cx={WELD.x} cy={WELD.y} r="34" fill="url(#login-arc-glow)" />
      <circle className="login-art__glow login-art__glow--high" cx={WELD_HIGH.x} cy={WELD_HIGH.y} r="30" fill="url(#login-arc-glow)" />
      <Sparks origin={WELD} sparks={WELD_SPARKS} className="login-art__sparks" />
      <Sparks origin={WELD_HIGH} sparks={WELD_HIGH_SPARKS} className="login-art__sparks login-art__sparks--high" />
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
