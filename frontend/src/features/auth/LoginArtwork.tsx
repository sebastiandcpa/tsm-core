/**
 * Lámina técnica del login: monopolo con plataforma de antenas, torre de
 * celosía y detalle de viga, trazados como un plano de taller. Los trazos se
 * dibujan al cargar y luego sólo quedan movimientos lentos: la línea de
 * medición que recorre el monopolo, las soldaduras y la señal de antena.
 */

const MONOPOLE_JOINTS = [760, 600, 440, 300]
const LATTICE_LEVELS = [860, 770, 680, 590, 500, 420, 350]
const WELDS: Array<[number, number, number]> = [
  [330, 760, 0], [330, 600, 1.1], [330, 440, 2.3], [330, 300, 0.6],
  [536, 770, 1.7], [692.5, 680, 2.9], [559, 590, 0.9], [670, 500, 2.1],
]

function latticeX(y: number, side: 'left' | 'right') {
  // Patas que convergen de 520/720 en la base (y=900) a 595/645 en la cima (y=300).
  const t = (900 - y) / 600
  return side === 'left' ? 520 + 75 * t : 720 - 75 * t
}

export function LoginArtwork() {
  const bracing: string[] = []
  for (let index = 0; index < LATTICE_LEVELS.length - 1; index += 1) {
    const lower = LATTICE_LEVELS[index]
    const upper = LATTICE_LEVELS[index + 1]
    bracing.push(
      `M${latticeX(lower, 'left')} ${lower} L${latticeX(upper, 'right')} ${upper}`,
      `M${latticeX(lower, 'right')} ${lower} L${latticeX(upper, 'left')} ${upper}`,
    )
  }

  return <svg
    className="login-art"
    viewBox="0 0 800 1000"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <pattern id="login-grid-minor" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M20 0H0V20" fill="none" className="login-art__grid-minor" />
      </pattern>
      <pattern id="login-grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
        <rect width="100" height="100" fill="url(#login-grid-minor)" />
        <path d="M100 0H0V100" fill="none" className="login-art__grid-major" />
      </pattern>
      <linearGradient id="login-scan" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="currentColor" stopOpacity="0" />
        <stop offset=".5" stopColor="currentColor" stopOpacity=".9" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </linearGradient>
    </defs>

    <rect className="login-art__grid" width="800" height="1000" fill="url(#login-grid-major)" />

    {/* Terreno y fundaciones */}
    <g className="login-art__draw login-art__ground">
      <path pathLength={1} d="M40 900H780" />
      <path pathLength={1} d="M270 900v36h120v-36M490 900v28h260v-28" />
      <path pathLength={1} d="M278 936l14-14M298 936l14-14M318 936l14-14M338 936l14-14M358 936l14-14M378 936l10-10" />
    </g>

    {/* Monopolo: fuste troncocónico con bridas */}
    <g className="login-art__draw login-art__structure">
      <path pathLength={1} d="M312 900 L322 190 M348 900 L338 190" />
      <path pathLength={1} d="M296 900h68M300 892h60" />
      {MONOPOLE_JOINTS.map((y) => {
        const half = 18 - ((900 - y) / 710) * 8
        return <path key={y} pathLength={1} d={`M${330 - half - 5} ${y}h${(half + 5) * 2}`} />
      })}
      {/* Plataforma y antenas de panel */}
      <path pathLength={1} d="M260 214h140M272 214l58-26 58 26M330 188v26" />
      <path pathLength={1} d="M268 150h14v58h-14zM323 136h14v52h-14zM378 150h14v58h-14z" />
      <path pathLength={1} d="M330 136v-34M322 102h16" />
    </g>

    {/* Torre de celosía con arriostramiento en X */}
    <g className="login-art__draw login-art__structure is-late">
      <path pathLength={1} d={`M520 900 L595 300 M720 900 L645 300 M595 300h50`} />
      {LATTICE_LEVELS.map((y) => (
        <path key={y} pathLength={1} d={`M${latticeX(y, 'left')} ${y}H${latticeX(y, 'right')}`} />
      ))}
      {bracing.map((d) => <path key={d} pathLength={1} d={d} />)}
      <path pathLength={1} d="M620 300v-60M606 240h28" />
    </g>

    {/* Detalle: sección de viga H y cotas */}
    <g className="login-art__draw login-art__detail">
      <circle pathLength={1} cx="672" cy="150" r="72" />
      <path pathLength={1} d="M638 112h68M638 188h68M672 112v76M638 112v8M706 112v8M638 188v-8M706 188v-8" />
      <path pathLength={1} d="M600 150H430M430 150v6" />
      <path pathLength={1} d="M226 190v710M218 190h16M218 900h16" />
      <path pathLength={1} d="M510 960h220M510 952v16M730 952v16" />
    </g>

    {/* Señal de antena */}
    <g className="login-art__signal">
      <path d="M352 120a26 26 0 0 1 0 36" />
      <path d="M362 108a44 44 0 0 1 0 60" />
      <path d="M372 96a62 62 0 0 1 0 84" />
    </g>

    {/* Puntos de soldadura */}
    <g className="login-art__welds">
      {WELDS.map(([x, y, delay]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="3.2" style={{ animationDelay: `${delay}s` }} />
      ))}
    </g>

    {/* Línea de medición que recorre el monopolo */}
    <g className="login-art__scan">
      <rect x="220" y="-1" width="220" height="2" fill="url(#login-scan)" />
      <path d="M218 0h16" />
    </g>
  </svg>
}
