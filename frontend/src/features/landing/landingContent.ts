import revisaAvance from './media/revisa-avance-128.webp?no-inline'
import tabletPlanta from './media/tablet-planta-128.webp?no-inline'
import operarioPlanta from './media/operario-planta-128.webp?no-inline'
import oficinaInforme from './media/oficina-informe-128.webp?no-inline'
import esmerilado860 from './media/esmerilado-viga-860.webp'
import esmerilado520 from './media/esmerilado-viga-520.webp'
import torre860 from './media/torre-celosia-860.webp'
import torre520 from './media/torre-celosia-520.webp'
import pernos860 from './media/pernos-acero-860.webp'
import pernos520 from './media/pernos-acero-520.webp'
import moduloOrdenes from './media/modulo-ordenes-480.webp'
import moduloPlaneamiento from './media/modulo-planeamiento-480.webp'
import moduloAlmacen from './media/modulo-almacen-480.webp'
import moduloPersonal from './media/modulo-personal-480.webp'
import moduloFotografias from './media/modulo-fotografias-480.webp'
import moduloInformes from './media/modulo-informes-480.webp'

/**
 * Textos de la landing. Cada idea aparece una sola vez: «¿Qué necesitas
 * resolver?» cuenta el resultado, «Cómo funciona» el cómo, y las demás
 * secciones no repiten lo que ya dicen esas dos.
 */

export type Step = { name: string; text: string; bullets: string[] }

export const STEPS: Step[] = [
  { name: 'Crea la OT', text: 'Cliente, descripción, sede, fechas y responsable. Con eso la orden queda lista para recibir su packing list.', bullets: ['Número de OT único', 'Cliente, sede y fechas en un solo lugar', 'Responsable desde el inicio'] },
  { name: 'Importa el packing list', text: 'Sube el Excel tal como lo tienes: TSM Core reconoce las columnas, valida las piezas y guarda una revisión confirmada.', bullets: ['Validación de piezas y columnas', 'Estructura y pernería por separado', 'Una revisión nueva no borra la anterior'] },
  { name: 'Registra el avance', text: 'Cada componente y proceso guarda su avance desde la planta, a medida que se trabaja.', bullets: ['Por componente y proceso', 'Queda quién lo registró y cuándo', 'Sin duplicar filas por trabajador'] },
  { name: 'Asigna personal y tareo', text: 'Varias personas participan en cada proceso; la asistencia llega del marcador y las horas se cargan a la OT.', bullets: ['Varias personas por proceso', 'Entrada y salida desde el marcador', 'Horas cargadas a la OT'] },
  { name: 'Informe y seguimiento', text: 'El informe sale de los mismos datos, sin armarlo a mano, y el avance se puede seguir por OT.', bullets: ['Sale de los datos ya registrados', 'Avance por proceso y componente', 'Página de seguimiento por OT'] },
]

export type Need = { title: string; answer: string; step: number; image: string }

export const NEEDS: Need[] = [
  { title: 'Saber cuánto le falta a cada OT', answer: 'Abres la orden y ves el porcentaje listo por peso, y qué componente o proceso va atrasado.', step: 2, image: revisaAvance },
  { title: 'Dejar el Excel de avance', answer: 'El avance lo registra quien hace el trabajo. Ya no hay una hoja que alguien tenga que actualizar.', step: 1, image: tabletPlanta },
  { title: 'Controlar asistencia y horas', answer: 'Sabes quién vino, a qué hora y en qué orden trabajó, sin reconstruir cuadernos.', step: 3, image: operarioPlanta },
  { title: 'Entregar el informe sin armarlo a mano', answer: 'Lo exportas cuando te lo piden: ya trae el avance, el personal y las fotos.', step: 4, image: oficinaInforme },
]

export type ReasonRow = { label: string; state: string; tone: 'ok' | 'run' | 'mute' }
export type Reason = { name: string; claim: string; text: string; image: string; imageSmall: string; alt: string; card: string; rows: ReasonRow[] }

export const REASONS: Reason[] = [
  {
    name: 'Hecho para metalmecánica', claim: 'Habla el idioma de tu taller.',
    text: 'Packing lists, marcas, procesos y revisiones. No es un ERP genérico adaptado: nació en una planta que fabrica torres y estructuras.',
    image: esmerilado860, imageSmall: esmerilado520, alt: 'Operario esmerilando una viga de acero en taller.',
    card: 'Procesos de la OT', rows: [{ label: 'Corte', state: 'Listo', tone: 'ok' }, { label: 'Plegado', state: 'En curso', tone: 'run' }, { label: 'Soldadura', state: 'Pendiente', tone: 'mute' }],
  },
  {
    name: 'La OT como raíz', claim: 'Todo cuelga de la orden de trabajo.',
    text: 'Cada registro sabe a qué orden, componente y proceso pertenece. Nada queda suelto en correos o planillas.',
    image: torre860, imageSmall: torre520, alt: 'Torre metálica de celosía.',
    card: 'Orden de trabajo', rows: [{ label: 'Packing List', state: 'Rev. confirmada', tone: 'ok' }, { label: 'Requerimientos', state: '3 abiertos', tone: 'run' }, { label: 'Fotografías', state: '24', tone: 'mute' }],
  },
  {
    name: 'Trazabilidad completa', claim: 'Quién, qué, cuándo y en qué proceso.',
    text: 'Cada combinación de componente y proceso guarda su avance, el personal que participó y la evidencia fotográfica.',
    image: pernos860, imageSmall: pernos520, alt: 'Pernos y tuercas de acero.',
    card: 'Historial del componente', rows: [{ label: 'Corte · 12 und', state: 'Registrado', tone: 'ok' }, { label: 'Soldadura · 6 und', state: 'Registrado', tone: 'ok' }, { label: 'Foto de planta', state: 'Adjunta', tone: 'mute' }],
  },
]

export type Module = { tag: string; name: string; text: string; image: string }

export const MODULES: Module[] = [
  { tag: 'Orden', name: 'Órdenes y producción', text: 'Componentes y procesos', image: moduloOrdenes },
  { tag: 'Plan', name: 'Planeamiento', text: 'Secuencia y fechas', image: moduloPlaneamiento },
  { tag: 'Material', name: 'Requerimientos y almacén', text: 'Materiales por OT', image: moduloAlmacen },
  { tag: 'Personal', name: 'Personal y tareo', text: 'Asistencia y horas', image: moduloPersonal },
  { tag: 'Evidencia', name: 'Fotografías de planta', text: 'Evidencia en su OT', image: moduloFotografias },
  { tag: 'Informe', name: 'Informes y trazabilidad', text: 'Reportes por OT', image: moduloInformes },
]

export const ROADMAP = [
  { when: 'Hoy', name: 'MES de planta', text: 'Los módulos de arriba, ya en uso en planta, del packing list al informe.', current: true },
  { when: 'Siguiente', name: 'ERP de la empresa', text: 'Compras, ventas y cotizaciones, costos por OT, contabilidad y planilla.', current: false },
]

export const FAQS: [string, string][] = [
  ['¿Necesito instalar algo?', 'No. Se usa desde el navegador con tu usuario; no hay programas que instalar en cada equipo.'],
  ['¿Cada persona ve todo?', 'No. Cada usuario entra con su cuenta y su rol: producción, almacén, oficina o administración ven y editan solo lo que les corresponde.'],
  ['¿Y las OT que ya están en marcha?', 'Registras el avance que ya tienen y desde ahí el sistema sigue. No inventa fechas ni registros pasados.'],
  ['¿Sirve desde el celular o la tablet?', 'Sí. Se abre en el navegador del equipo y las pantallas de planta se acomodan a pantallas pequeñas, para registrar donde se trabaja.'],
  ['¿Puedo seguir usando mi Excel de packing list?', 'Sí. Lo subes tal como lo tienes y, antes de guardarlo, ves qué piezas se reconocieron y qué falta corregir.'],
  ['¿Y si el cliente cambia el packing list?', 'Subes la nueva versión como otra revisión. La anterior no se borra y lo ya avanzado conserva su historial.'],
  ['¿En qué formato salen los informes?', 'Los informes de la OT y el fotográfico se generan en PDF; la asistencia y el tareo se descargan en Excel.'],
  ['¿Dónde guardo planos y documentos?', 'En su OT: PDF, Word, Excel, planos DWG o DXF y fotos quedan junto a la orden a la que pertenecen.'],
  ['¿Y si alguien olvida su contraseña?', 'La pide desde la pantalla de acceso con «¿Olvidaste tu contraseña?» y un administrador se la restablece.'],
]
