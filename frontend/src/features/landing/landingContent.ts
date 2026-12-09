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
 *
 * TSM Core son dos sistemas de la misma familia: el MES (planta) y el ERP
 * (oficina). Lo que el ERP aún no hace —enviar a SUNAT, estar en línea, la
 * conexión automática con el MES— se dice como próximo, nunca como hecho.
 */

export type System = 'MES' | 'ERP'

export type Step = { name: string; system: System; text: string; bullets: string[] }

export const STEPS: Step[] = [
  { name: 'Crea la OT', system: 'MES', text: 'Cliente, sede, fechas y responsable. Número único y la orden lista para su packing list.', bullets: ['Número de OT único', 'Cliente, sede y fechas juntos', 'Responsable desde el día uno'] },
  { name: 'Importa el packing list', system: 'MES', text: 'Sube tu Excel tal como está. TSM Core lee las columnas, valida cada pieza y guarda la revisión.', bullets: ['Piezas y columnas validadas', 'Estructura y pernería por separado', 'Cada revisión queda guardada'] },
  { name: 'Registra avance y personal', system: 'MES', text: 'Cada proceso registra su avance en planta, con quién lo hizo y las horas del marcador.', bullets: ['Por componente y proceso', 'Personal y horas cargados a la OT', 'Quién y cuándo, siempre'] },
  { name: 'Registra compras y paga', system: 'ERP', text: 'La factura del proveedor entra una sola vez: material al almacén con su costo y saldo por pagar.', bullets: ['Kardex valorizado', 'Pagos parciales desde caja o banco', 'Detracción depositada aparte'] },
  { name: 'Factura y cobra', system: 'ERP', text: 'La factura sale con OT, IGV y detracción. El cobro entra al banco y la cartera se actualiza sola.', bullets: ['Factura, boleta y nota de crédito', 'IGV y detracción calculados', 'Cartera con vencimientos'] },
]

export type Need = { title: string; answer: string; step: number; image: string; area: 'Planta' | 'Oficina' }

export const NEEDS: Need[] = [
  { area: 'Planta', title: 'No sabes cuánto le falta a la OT', answer: 'Abres la orden: porcentaje listo por peso y qué proceso va atrasado.', step: 2, image: revisaAvance },
  { area: 'Planta', title: 'El Excel de avance siempre va atrasado', answer: 'Lo registra quien hace el trabajo, en el momento. Se acabó la hoja que nadie actualiza.', step: 1, image: tabletPlanta },
  { area: 'Planta', title: 'Las horas no cuadran', answer: 'Quién vino, a qué hora y en qué OT trabajó. Sin cuadernos.', step: 2, image: operarioPlanta },
  { area: 'Oficina', title: 'Rehaces cálculos en cada factura', answer: 'IGV y detracción salen calculados. Y una factura no se edita: se anula con nota de crédito.', step: 4, image: oficinaInforme },
  { area: 'Oficina', title: 'No sabes quién te debe', answer: 'Pendiente y vencido por cliente, en soles y en dólares.', step: 4, image: moduloInformes },
  { area: 'Oficina', title: 'Compras que no llegan al almacén', answer: 'La factura del proveedor entra una vez: stock con su costo y saldo por pagar.', step: 3, image: moduloAlmacen },
]

export type ReasonRow = { label: string; state: string; tone: 'ok' | 'run' | 'mute' }
export type Reason = { name: string; claim: string; text: string; image: string; imageSmall: string; alt: string; card: string; rows: ReasonRow[] }

export const REASONS: Reason[] = [
  {
    name: 'Hecho para metalmecánica', claim: 'No es un sistema genérico.',
    text: 'Nació en una planta que fabrica torres y estructuras. Packing lists, marcas, procesos y revisiones en planta; IGV, detracciones y kardex en oficina.',
    image: esmerilado860, imageSmall: esmerilado520, alt: 'Operario esmerilando una viga de acero en taller.',
    card: 'Procesos de la OT', rows: [{ label: 'Corte', state: 'Listo', tone: 'ok' }, { label: 'Plegado', state: 'En curso', tone: 'run' }, { label: 'Soldadura', state: 'Pendiente', tone: 'mute' }],
  },
  {
    name: 'La OT como raíz', claim: 'Todo cuelga de la OT.',
    text: 'En planta, cada registro sabe su orden, componente y proceso. En oficina, la factura lleva la misma OT. Nada suelto en correos ni planillas.',
    image: torre860, imageSmall: torre520, alt: 'Torre metálica de celosía.',
    card: 'Orden de trabajo', rows: [{ label: 'Packing List', state: 'Rev. confirmada', tone: 'ok' }, { label: 'Avance', state: '64%', tone: 'run' }, { label: 'Factura', state: 'Por emitir', tone: 'mute' }],
  },
  {
    name: 'Cada quien, lo suyo', claim: 'Cada uno ve lo suyo. Todo queda registrado.',
    text: 'Jefe y asistente por área, con permisos distintos: quien cobra no ve los saldos del banco. Cada avance, factura y pago guarda quién lo hizo.',
    image: pernos860, imageSmall: pernos520, alt: 'Pernos y tuercas de acero.',
    card: 'Registro de operaciones', rows: [{ label: 'Avance · Soldadura', state: 'Soldador 1', tone: 'ok' }, { label: 'Factura F001', state: 'Ventas', tone: 'ok' }, { label: 'Cobro en banco', state: 'Tesorería', tone: 'mute' }],
  },
]

export type Module = { tag: string; name: string; text: string; image: string }

/** Módulos del MES, con foto. */
export const MES_MODULES: Module[] = [
  { tag: 'Orden', name: 'Órdenes y producción', text: 'Componentes y procesos', image: moduloOrdenes },
  { tag: 'Plan', name: 'Planeamiento', text: 'Secuencia y fechas', image: moduloPlaneamiento },
  { tag: 'Material', name: 'Requerimientos y almacén', text: 'Materiales por OT', image: moduloAlmacen },
  { tag: 'Personal', name: 'Personal y tareo', text: 'Asistencia y horas', image: moduloPersonal },
  { tag: 'Evidencia', name: 'Fotografías de planta', text: 'Evidencia en su OT', image: moduloFotografias },
  { tag: 'Informe', name: 'Informes y trazabilidad', text: 'Reportes por OT', image: moduloInformes },
]

/** Módulos del ERP: lo que ya está construido. */
export const ERP_MODULES: [string, string][] = [
  ['Ventas y facturación', 'Facturas, boletas y notas de crédito con IGV y detracción.'],
  ['Compras', 'Factura del proveedor con ingreso al almacén.'],
  ['Tesorería', 'Cajas, bancos, cobros, pagos y transferencias.'],
  ['Por cobrar y por pagar', 'Saldos, vencimientos y pagos parciales.'],
  ['Inventario y kardex', 'Kardex valorizado con las operaciones de la tabla 12 de SUNAT.'],
  ['Usuarios y roles', 'Jefe y asistente por área. Cada operación con su responsable.'],
]

export const ROADMAP = [
  { when: 'Hoy', name: 'MES de planta', text: 'En uso en planta: OT, packing list, avance, tareo e informes.', current: true },
  { when: 'Construido', name: 'ERP de gestión', text: 'Ventas, compras, tesorería e inventario funcionando. Pronto en erp.tsmcore.com.', current: false },
  { when: 'Siguiente', name: 'SUNAT y contabilidad', text: 'Envío a SUNAT por OSE/PSE, contabilidad y la OT enlazada entre MES y ERP.', current: false },
]

export const FAQS: [string, string][] = [
  ['¿El MES y el ERP son lo mismo?', 'No. Son dos sistemas de la misma familia: el MES lleva la planta, el ERP la oficina. Cada uno con su dirección y sus usuarios.'],
  ['¿Hay que instalar algo?', 'No. Se usan desde el navegador con tu usuario.'],
  ['¿Todos ven todo?', 'No. Cada usuario ve lo que le toca: la asistente de tesorería cobra, pero no ve saldos ni paga.'],
  ['¿El ERP emite facturas electrónicas?', 'Emite facturas, boletas y notas de crédito con IGV y detracción. El envío a SUNAT por OSE/PSE viene después; hasta entonces quedan pendientes de envío.'],
  ['¿Sirve mi Excel de packing list?', 'Sí. Lo subes como está y, antes de guardar, ves qué piezas se leyeron y qué falta corregir.'],
  ['¿Y si el cliente cambia el packing list?', 'Subes la nueva versión como otra revisión. La anterior se queda y lo avanzado conserva su historial.'],
  ['¿Se puede borrar una factura o un pago?', 'No. La factura se anula con nota de crédito y el movimiento se corrige con su contrario. El historial siempre cuadra.'],
  ['¿Funciona en celular o tablet?', 'Sí. Las pantallas de planta se adaptan para registrar donde se trabaja. La oficina rinde mejor en PC.'],
  ['¿En qué formato salen los informes?', 'Informe de OT y fotográfico en PDF. Asistencia y tareo en Excel.'],
]
