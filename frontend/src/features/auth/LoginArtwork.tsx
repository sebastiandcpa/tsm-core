import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'

/*
 * Escena de planta del panel azul del ingreso: torre en montaje con dos
 * soldadores, grúa torre que traslada una viga, tramo de torre sobre
 * caballetes con un esmerilador y perfiles apilados. Todo es SVG animado con
 * CSS (transform y opacity); no hay temporizadores.
 *
 * El viewBox encuadra sólo la escena y el SVG se ajusta al panel sin recortar
 * (meet). El cielo, el piso y la nave se extienden fuera del viewBox, con
 * overflow visible, para que el fondo llene el panel en cualquier proporción.
 */

const MOTION_KEY = 'tsm.loginMotion'
const RED = '#c4382f'
const RED_BACK = '#8a2923'
const WHITE = '#e3e9ed'
const WHITE_BACK = '#8fa2af'
const SKIN = '#b98a6a'
const TROUSERS = '#2c4266'
const SLEEVE = '#223a6b'
const SHIRT = '#26427a'
const APRON = '#34507c'
const STRAP = '#1f3557'
const HELMET = '#3a62a0'
const REFLECT = '#aebbc4'
const GLOVE = '#3b4f6e'
const BOOT = '#46597a'
const STEEL = '#d5e0ee'
const STEEL_DIM = '#8fa6c4'
const BAY = '#0b1f4a'

const TOWER = { left: 298, right: 422, backLeft: 314, backRight: 406 }
const LEVELS = [790, 715, 640, 565, 490, 415, 340]
const PANELS = LEVELS.slice(0, -1).map((lower, index) => ({ index, lower, upper: LEVELS[index + 1] }))
const RAIL_POSTS = Array.from({ length: 9 }, (_, index) => 268 + index * 23)
const panelColor = (index: number) => (index % 2 === 0 ? RED : WHITE)
const panelBack = (index: number) => (index % 2 === 0 ? RED_BACK : WHITE_BACK)

type Point = { x: number; y: number }
type Spark = [dx: number, dy: number, delay: number, radius?: number]

const WELD: Point = { x: 299, y: 706 }
const WELD_HIGH: Point = { x: 422, y: 642 }
const GRIND: Point = { x: 703, y: 735 }

const WELD_SPARKS: Spark[] = [
  [-20, -14, 0], [-26, 6, 0.16], [-12, 20, 0.34], [10, 22, 0.1],
  [22, 2, 0.46], [16, -18, 0.26], [-4, -24, 0.58], [26, 12, 0.72],
]
const WELD_HIGH_SPARKS: Spark[] = [
  [-16, 18, 0.05], [-24, 34, 0.22], [-6, 40, 0.4], [12, 30, 0.14],
  [20, 12, 0.52], [8, -14, 0.3], [-14, -10, 0.66], [2, 48, 0.84],
]
const GRIND_SPARKS: Spark[] = [
  [-34, -10, 0, 1.4], [-46, 4, 0.08, 1.3], [-28, 18, 0.16, 1.5], [-52, 22, 0.05, 1.2],
  [-40, -22, 0.22, 1.3], [-22, 30, 0.3, 1.4], [-58, 8, 0.12, 1.1], [-36, 34, 0.38, 1.2],
  [-48, -8, 0.44, 1.3], [-18, -16, 0.5, 1.4], [-62, 28, 0.26, 1.1], [-30, 6, 0.58, 1.5],
]

const WINDOWS = [34, 78, 150, 194, 266, 310, 382, 426, 498, 542, 614, 658, 730]
const SECTION_POSTS = [545, 577, 609, 641, 673, 705]

function zigzag(from: number, to: number, step: number, a: number, b: number, vertical: boolean) {
  let path = ''
  for (let at = from, index = 0; vertical ? at > to : at < to; at += step, index += 1) {
    const next = at + step
    path += vertical
      ? (index % 2 ? `M${b} ${at}L${a} ${next}` : `M${a} ${at}L${b} ${next}`)
      : (index % 2 ? `M${at} ${b}L${next} ${a}` : `M${at} ${a}L${next} ${b}`)
  }
  return path
}

const MAST_LATTICE = zigzag(790, 220, -22, 112, 132, true)
const JIB_LATTICE = zigzag(40, 560, 20, 200, 216, false)

function Sparks({ origin, sparks, className, fill = '#ffd27a' }: { origin: Point; sparks: Spark[]; className: string; fill?: string }) {
  return <g className={className}>
    {sparks.map(([dx, dy, delay, radius = 1.7]) => (
      <circle
        key={`${dx}-${dy}`}
        className="login-art__spark"
        cx={origin.x}
        cy={origin.y}
        r={radius}
        fill={fill}
        style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${delay}s` } as CSSProperties}
      />
    ))}
  </g>
}

/** Operario de rodillas; la herramienta va aparte (soplete o esmeril). */
function Kneeling({ children }: { children: ReactNode }) {
  return <>
    <path d="M-2 -7H-30V0H-2Z" fill={TROUSERS} />
    <rect x="-40" y="-7" width="12" height="7" rx="2" fill={BOOT} />
    <path d="M-6 -42L2 -6H-8L-16 -40Z" fill={TROUSERS} />
    <path d="M-10 -44L22 -38L24 -4H16L14 -30L-12 -34Z" fill={TROUSERS} />
    <rect x="14" y="-6" width="16" height="6" rx="2" fill={BOOT} />
    <path d="M16 -14L25 -15" stroke={REFLECT} strokeWidth="2.4" />
    <path d="M-16 -42Q-10 -64 2 -86L22 -80Q14 -60 8 -38Z" fill={SHIRT} />
    <path d="M6 -80L14 -90" stroke={STRAP} strokeWidth="2" />
    <path d="M6 -79L21 -75Q15 -58 11 -39L-1 -41Z" fill={APRON} />
    <path d="M-6 -41L20 -37L22 -27L-4 -31Z" fill={APRON} />
    <circle cx="16" cy="-96" r="9.5" fill={SKIN} />
    <path d="M8 -104Q18 -110 27 -101L28 -86Q20 -84 14 -88Z" fill="#1f2a36" />
    <path d="M6 -101Q16 -116 27 -101Z" fill={HELMET} />
    <path d="M4 -101H30" stroke={HELMET} strokeWidth="2.4" strokeLinecap="round" />
    {children}
  </>
}

function Torch() {
  return <g className="login-art__torch">
    <path d="M6 -80L22 -66L40 -72" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M16 -84L30 -76L42 -80" stroke={SLEEVE} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M40 -74L52 -86" stroke="#9db6c7" strokeWidth="3" strokeLinecap="round" />
    <circle cx="40" cy="-73" r="4.6" fill={GLOVE} />
    <circle cx="43" cy="-80" r="4.2" fill={GLOVE} />
  </g>
}

function Grinder() {
  return <g className="login-art__grinder">
    <path d="M6 -80L22 -68L36 -74" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M16 -84L30 -80L38 -84" stroke={SLEEVE} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <rect x="34" y="-84" width="18" height="9" rx="3" fill="#5d7397" />
    <rect x="47" y="-91" width="4" height="22" rx="1.5" fill="#9db6c7" />
    <circle cx="36" cy="-75" r="4.4" fill={GLOVE} />
    <circle cx="38" cy="-84" r="4.2" fill={GLOVE} />
  </g>
}

function StandingWelder() {
  return <g transform="translate(490 724)">
    <rect x="-19" y="-6" width="15" height="6" rx="2" fill={BOOT} />
    <rect x="3" y="-6" width="15" height="6" rx="2" fill={BOOT} />
    <path d="M-15 -52L-14 -5H-5L-1 -42L3 -5H12L14 -52Z" fill={TROUSERS} />
    <path d="M-14 -14H-5M3 -14H12" stroke={REFLECT} strokeWidth="2.4" />
    <path d="M-16 -97Q-18 -72 -15 -50H15Q18 -72 16 -97Q0 -103 -16 -97Z" fill={SHIRT} />
    <path d="M-9 -91L-4 -101M9 -91L4 -101" stroke={STRAP} strokeWidth="2" />
    <path d="M-10 -91H10L13 -52L12 -20H-12L-13 -52Z" fill={APRON} />
    <path d="M-13 -60H13" stroke={STRAP} strokeWidth="1.6" />
    <rect x="-5" y="-106" width="10" height="9" fill={SKIN} />
    <circle cx="-1" cy="-114" r="9.5" fill={SKIN} />
    <path d="M6 -124Q-6 -130 -14 -120L-15 -104Q-7 -101 0 -106Z" fill="#1f2a36" />
    <path d="M-12 -119Q-1 -134 10 -119Z" fill={HELMET} />
    <path d="M-15 -119H12" stroke={HELMET} strokeWidth="2.4" strokeLinecap="round" />
    <g className="login-art__torch login-art__torch--high">
      <path d="M11 -92L-10 -84L-40 -86" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M-12 -92L-28 -80L-46 -80" stroke={SLEEVE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M-48 -80L-68 -82" stroke="#9db6c7" strokeWidth="3" strokeLinecap="round" />
      <circle cx="-40" cy="-86" r="4.4" fill={GLOVE} />
      <circle cx="-46" cy="-80" r="4.6" fill={GLOVE} />
    </g>
  </g>
}

function AssemblyTower() {
  return <g className="login-art__tower">
    <circle cx="360" cy="262" r="64" fill="url(#login-art-dome)" />
    <path d="M300 286Q360 304 420 286" stroke="#aebdc7" strokeWidth="1.2" fill="none" opacity=".7" />
    {PANELS.map(({ index, lower, upper }) => <g key={`back-${lower}`}>
      <path d={`M${TOWER.backLeft} ${lower}V${upper}M${TOWER.backRight} ${lower}V${upper}`} stroke={panelBack(index)} strokeWidth="3" />
      <path d={`M${TOWER.backLeft} ${lower}L${TOWER.backRight} ${upper}`} stroke={panelBack(index)} strokeWidth="2" opacity=".7" />
    </g>)}
    {PANELS.map(({ index, lower, upper }) => {
      const fromLeft = index % 2 === 0
      const x1 = fromLeft ? 318 : 402
      const x2 = fromLeft ? 402 : 318
      return <g key={`stair-${lower}`}>
        <path d={`M${x1} ${lower - 4}L${x2} ${upper + 10}`} stroke={RED} strokeWidth="3.4" strokeLinecap="round" />
        <path d={`M${x2 - 10} ${upper + 10}H${x2 + 10}`} stroke={RED} strokeWidth="3" strokeLinecap="round" />
      </g>
    })}
    {PANELS.map(({ index, lower, upper }) => <g key={`front-${lower}`}>
      <path d={`M${TOWER.left + 4} ${lower}V${upper}M${TOWER.right - 4} ${lower}V${upper}`} stroke={panelColor(index)} strokeWidth="8" />
      <path d={`M${TOWER.left + 6} ${lower - 3}L${TOWER.right - 6} ${upper + 3}M${TOWER.right - 6} ${lower - 3}L${TOWER.left + 6} ${upper + 3}`} stroke={panelColor(index)} strokeWidth="3.4" strokeLinecap="round" />
      <path d={`M${TOWER.left} ${upper}H${TOWER.right}`} stroke={panelColor(index + 1)} strokeWidth="5" />
    </g>)}
    <path d={`M${TOWER.left} 790H${TOWER.right}`} stroke={RED} strokeWidth="6" />
    <path d="M306 392L274 344M414 392L446 344" stroke={RED} strokeWidth="4" strokeLinecap="round" />
    <path d="M262 330H458L446 344H274Z" fill={RED} />
    <path d="M262 330H458" stroke="#e05a4f" strokeWidth="2" />
    {RAIL_POSTS.map((x) => <path key={x} d={`M${x} 330V312`} stroke={WHITE} strokeWidth="2" />)}
    <path d="M266 312H454M266 321H454" stroke={WHITE} strokeWidth="2" />
  </g>
}

function TowerCrane() {
  return <g className="login-art__crane">
    <path d="M112 790V214M132 790V214" stroke={STEEL} strokeWidth="3" />
    <path d={MAST_LATTICE} stroke={STEEL_DIM} strokeWidth="1.6" />
    <path d="M40 200H560M40 216H560" stroke={STEEL} strokeWidth="2.6" />
    <path d={JIB_LATTICE} stroke={STEEL_DIM} strokeWidth="1.4" />
    <path d="M122 200V150M122 150L560 200M122 150L40 200" stroke={STEEL} strokeWidth="1.6" />
    <rect x="44" y="216" width="42" height="24" rx="2" fill="#3a5a8c" />
    <path d="M44 228H86" stroke="#2a4570" strokeWidth="2" />
    <rect x="132" y="216" width="22" height="18" rx="2" fill="#2f4d7e" />
    <rect x="138" y="220" width="12" height="8" rx="1" fill="#5ed6ff" opacity=".55" />
    <circle className="login-art__beacon" cx="122" cy="146" r="3.2" fill="#ff5a4f" />
    <circle className="login-art__beacon login-art__beacon--tip" cx="558" cy="196" r="2.6" fill="#ff5a4f" />
    <g className="login-art__trolley">
      <rect x="220" y="216" width="24" height="8" rx="2" fill="#5ed6ff" />
      <rect className="login-art__cable" x="231.2" y="224" width="1.6" height="106" fill="#c9d6e8" />
      <g className="login-art__load">
        <path d="M232 330v6a4 4 0 1 1-4-4" stroke="#c9d6e8" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <g className="login-art__beam">
          <path d="M232 336L172 352M232 336L292 352" stroke="#9fb3cc" strokeWidth="1.4" />
          <rect x="162" y="352" width="140" height="13" fill="#6f95cf" />
          <path d="M162 352.8H302M162 364.2H302" stroke="#b9d0f0" strokeWidth="1.6" />
          <path d="M190 355V362M232 355V362M274 355V362" stroke="#4d73ad" strokeWidth="1.2" />
        </g>
      </g>
    </g>
  </g>
}

function TowerSection() {
  return <g className="login-art__section">
    <path d="M566 768L556 790M566 768L576 790M686 768L676 790M686 768L696 790" stroke="#3e5f8f" strokeWidth="3.5" strokeLinecap="round" />
    <rect x="550" y="764" width="32" height="5" rx="1.5" fill="#6f8ea6" />
    <rect x="670" y="764" width="32" height="5" rx="1.5" fill="#6f8ea6" />
    {SECTION_POSTS.slice(0, -1).map((x, index) => (
      <path key={x} d={`M${x} 740L${x + 32} 762M${x} 762L${x + 32} 740`} stroke={index % 2 ? WHITE : RED} strokeWidth="2.2" />
    ))}
    <path d="M545 739H705M545 763H705" stroke={RED} strokeWidth="4" />
    <path d={SECTION_POSTS.map((x) => `M${x} 739V763`).join('')} stroke={WHITE} strokeWidth="2.4" />
  </g>
}

function SteelStock() {
  return <g className="login-art__stock">
    <rect x="150" y="779" width="132" height="10" fill="#3f6aa6" />
    <rect x="158" y="768" width="116" height="10" fill="#5a86c4" />
    <rect x="168" y="757" width="96" height="10" fill="#3f6aa6" />
    <path d="M150 779.8H282M158 768.8H274M168 757.8H264" stroke="#8fb3e8" strokeWidth="1.2" />
    <path d="M154 778V790M276 778V790" stroke="#1f3f72" strokeWidth="3" />
  </g>
}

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
      try {
        window.localStorage.setItem(MOTION_KEY, next ? 'on' : 'off')
      } catch {
        // The control still works when storage is unavailable.
      }
      return next
    })
  }

  return <>
    <svg
      className={`login-art${animated ? ' is-animated' : ''}`}
      viewBox="0 118 800 732"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="login-art-sky" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-260" y2="800">
          <stop offset="0" stopColor="#061634" />
          <stop offset=".6" stopColor="#0a2152" />
          <stop offset=".8" stopColor="#123a80" />
        </linearGradient>
        <radialGradient id="login-art-horizon" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#5ed6ff" stopOpacity=".32" />
          <stop offset="1" stopColor="#5ed6ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="login-art-dome" cx=".38" cy=".32" r=".72">
          <stop offset="0" stopColor="#f7f9fa" />
          <stop offset=".65" stopColor="#d9e1e6" />
          <stop offset="1" stopColor="#9fb0bc" />
        </radialGradient>
        <radialGradient id="login-art-arc" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset=".3" stopColor="#9fe6ff" stopOpacity=".55" />
          <stop offset="1" stopColor="#5ed6ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="login-art-grind" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff4d6" stopOpacity=".9" />
          <stop offset=".35" stopColor="#ffcf6b" stopOpacity=".4" />
          <stop offset="1" stopColor="#ffcf6b" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="-1200" y="-1300" width="3200" height="2100" fill="#061634" />
      <rect x="-1200" y="-260" width="3200" height="1060" fill="url(#login-art-sky)" />
      <ellipse className="login-art__haze" cx="400" cy="770" rx="460" ry="130" fill="url(#login-art-horizon)" />

      <g className="login-art__plant">
        <rect x="-1200" y="716" width="3200" height="74" fill={BAY} />
        <path d="M0 790V716L52 690V716L104 690V716L156 690V716L208 690V716L260 690V716L312 690V716L364 690V716L416 690V716L468 690V716L520 690V716L572 690V716L624 690V716L676 690V716L728 690V716L780 690V716L800 706V790Z" fill={BAY} />
        <path d="M700 716V630h16v86M736 716V648h12v68" fill={BAY} />
        {WINDOWS.map((x) => <rect key={x} className="login-art__window" x={x} y="742" width="22" height="9" rx="1" />)}
      </g>

      <TowerCrane />

      <rect x="-1200" y="788" width="3200" height="800" fill="#050f27" />
      <path d="M-1200 789H2000" stroke="#1e3f7a" strokeWidth="2" />
      <path d="M-1200 840H2000" stroke="#5ed6ff" strokeWidth="2" strokeDasharray="22 18" opacity=".14" />

      <SteelStock />
      <g transform="translate(146.56 221.2) scale(.72)"><AssemblyTower /></g>
      <TowerSection />

      <g transform="translate(146.56 221.2) scale(.72)">
        <g transform="translate(247 792)"><Kneeling><Torch /></Kneeling></g>
        <g className="login-art__trestle">
          <path d="M460 731L454 790M524 731L530 790M458 748L526 780M526 748L458 780" stroke="#3e5f8f" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="448" y="724" width="86" height="7" rx="1.5" fill="#6f8ea6" />
        </g>
        <StandingWelder />
        <circle className="login-art__glow" cx={WELD.x} cy={WELD.y} r="34" fill="url(#login-art-arc)" />
        <circle className="login-art__glow login-art__glow--high" cx={WELD_HIGH.x} cy={WELD_HIGH.y} r="30" fill="url(#login-art-arc)" />
        <Sparks origin={WELD} sparks={WELD_SPARKS} className="login-art__sparks" />
        <Sparks origin={WELD_HIGH} sparks={WELD_HIGH_SPARKS} className="login-art__sparks login-art__sparks--high" />
      </g>

      <g transform="translate(742 792) scale(-.72 .72)"><Kneeling><Grinder /></Kneeling></g>
      <circle className="login-art__glow login-art__glow--grind" cx={GRIND.x} cy={GRIND.y} r="20" fill="url(#login-art-grind)" />
      <Sparks origin={GRIND} sparks={GRIND_SPARKS} className="login-art__sparks login-art__sparks--grind" fill="#ffe2a0" />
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
