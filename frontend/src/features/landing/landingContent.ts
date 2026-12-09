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
  { name: 'Crea la OT', system: 'MES', text: 'Cliente, descripción, sede, fechas y responsable. Con eso la orden queda lista para recibir su packing list.', bullets: ['Número de OT único', 'Cliente, sede y fechas en un solo lugar', 'Responsable desde el inicio'] },
  { name: 'Importa el packing list', system: 'MES', text: 'Sube el Excel tal como lo tienes: TSM Core reconoce las columnas, valida las piezas y guarda una revisión confirmada.', bullets: ['Validación de piezas y columnas', 'Estructura y pernería por separado', 'Una revisión nueva no borra la anterior'] },
  { name: 'Registra avance y personal', system: 'MES', text: 'Cada componente y proceso guarda su avance desde la planta, con las personas que participaron y las horas del marcador.', bullets: ['Por componente y proceso', 'Personal y horas cargados a la OT', 'Queda quién lo registró y cuándo'] },
  { name: 'Registra compras y paga', system: 'ERP', text: 'La factura del proveedor entra una sola vez: el material pasa al almacén con su costo y queda la cuenta por pagar.', bullets: ['Ingreso al almacén con kardex valorizado', 'Pagos parciales desde caja o banco', 'Detracción depositada aparte'] },
  { name: 'Factura y cobra', system: 'ERP', text: 'La factura lleva la OT, el IGV y la detracción; el cobro entra a caja o banco y la cartera se actualiza sola.', bullets: ['Factura, boleta y nota de crédito', 'IGV y detracción calculados', 'Cuentas por cobrar con su vencimiento'] },
]

export type Need = { title: string; answer: string; step: number; image: string; area: 'Planta' | 'Oficina' }

export const NEEDS: Need[] = [
  { area: 'Planta', title: 'Saber cuánto le falta a cada OT', answer: 'Abres la orden y ves el porcentaje listo por peso, y qué componente o proceso va atrasado.', step: 2, image: revisaAvance },
  { area: 'Planta', title: 'Dejar el Excel de avance', answer: 'El avance lo registra quien hace el trabajo. Ya no hay una hoja que alguien tenga que actualizar.', step: 1, image: tabletPlanta },
  { area: 'Planta', title: 'Controlar asistencia y horas', answer: 'Sabes quién vino, a qué hora y en qué orden trabajó, con las horas del marcador y sin reconstruir cuadernos.', step: 2, image: operarioPlanta },
  { area: 'Oficina', title: 'Facturar sin rehacer cálculos', answer: 'La factura sale con la OT, el IGV y la detracción calculados, y no se edita: se anula con nota de crédito.', step: 4, image: oficinaInforme },
  { area: 'Oficina', title: 'Saber quién te debe y cuánto', answer: 'La cartera muestra lo pendiente y lo vencido por cliente, en soles y en dólares, con cada cobro registrado por tesorería.', step: 4, image: moduloInformes },
  { area: 'Oficina', title: 'Comprar y pagar a tiempo', answer: 'Las compras entran al almacén con su costo y cada factura de proveedor tiene su saldo por pagar.', step: 3, image: moduloAlmacen },
]

export type ReasonRow = { label: string; state: string; tone: 'ok' | 'run' | 'mute' }
export type Reason = { name: string; claim: string; text: string; image: string; imageSmall: string; alt: string; card: string; rows: ReasonRow[] }

export const REASONS: Reason[] = [
  {
    name: 'Pensado para producir', claim: 'Habla el idioma de tu planta.',
    text: 'Packing lists, marcas, procesos y revisiones en la planta; IGV, detracciones y kardex en la oficina. No es un sistema genérico adaptado a la fuerza: nació dentro de una planta de fabricación y crece con ella.',
    image: esmerilado860, imageSmall: esmerilado520, alt: 'Operario esmerilando una viga de acero en taller.',
    card: 'Procesos de la OT', rows: [{ label: 'Corte', state: 'Listo', tone: 'ok' }, { label: 'Plegado', state: 'En curso', tone: 'run' }, { label: 'Soldadura', state: 'Pendiente', tone: 'mute' }],
  },
  {
    name: 'La OT como raíz', claim: 'Todo cuelga de la orden de trabajo.',
    text: 'En la planta, cada registro sabe a qué orden, componente y proceso pertenece. En la oficina, la factura lleva esa misma OT. Nada queda suelto en correos o planillas.',
    image: torre860, imageSmall: torre520, alt: 'Torre metálica de celosía.',
    card: 'Orden de trabajo', rows: [{ label: 'Packing List', state: 'Rev. confirmada', tone: 'ok' }, { label: 'Avance', state: '64%', tone: 'run' }, { label: 'Factura', state: 'Por emitir', tone: 'mute' }],
  },
  {
    name: 'Cada quien, lo suyo', claim: 'Quién, qué, cuándo, y solo lo que le toca.',
    text: 'Cada área tiene jefe y asistente con permisos distintos: quien registra cobros no ve los saldos de los bancos. Cada avance, factura y pago guarda quién lo hizo.',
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
  ['Compras', 'Facturas de proveedores con ingreso al almacén.'],
  ['Tesorería', 'Cajas, bancos, cobros, pagos y transferencias.'],
  ['Por cobrar y por pagar', 'Saldos, vencimientos y pagos parciales.'],
  ['Inventario y kardex', 'Kardex valorizado con las operaciones de la tabla 12 de SUNAT.'],
  ['Usuarios y roles', 'Jefe y asistente por área; queda quién hizo cada operación.'],
]

/** Mapa de la arquitectura: qué parte de la OT registra cada módulo. */
export type ArchField = 'Packing list' | 'Avance' | 'Materiales' | 'Personal y horas' | 'Evidencias' | 'Compras' | 'Facturas' | 'Cobros y pagos'
export const ARCH_FIELDS: ArchField[] = ['Packing list', 'Avance', 'Materiales', 'Personal y horas', 'Evidencias', 'Compras', 'Facturas', 'Cobros y pagos']
export type ArchNode = { system: System; name: string; field: ArchField; text: string }
export const ARCH_NODES: ArchNode[] = [
  { system: 'MES', name: 'Órdenes', field: 'Packing list', text: 'Crea la OT, importa su packing list y guarda cada revisión confirmada.' },
  { system: 'MES', name: 'Producción', field: 'Avance', text: 'Registra el avance por componente y proceso, con quién lo hizo y cuándo.' },
  { system: 'MES', name: 'Almacén', field: 'Materiales', text: 'Lleva los requerimientos y entregas de material que consume cada orden.' },
  { system: 'MES', name: 'Tareo', field: 'Personal y horas', text: 'Carga a la OT el personal que participó y las horas del marcador.' },
  { system: 'MES', name: 'Fotografías', field: 'Evidencias', text: 'Guarda las fotos de planta como evidencia dentro de su orden.' },
  { system: 'ERP', name: 'Compras', field: 'Compras', text: 'Registra la factura del proveedor, el ingreso al almacén y el saldo por pagar.' },
  { system: 'ERP', name: 'Inventario', field: 'Materiales', text: 'Valoriza el kardex con las operaciones de la tabla 12 de SUNAT.' },
  { system: 'ERP', name: 'Ventas', field: 'Facturas', text: 'Emite facturas, boletas y notas de crédito con IGV y detracción, con la OT como referencia.' },
  { system: 'ERP', name: 'Tesorería', field: 'Cobros y pagos', text: 'Mueve cajas y bancos: cobros, pagos parciales y transferencias.' },
  { system: 'ERP', name: 'Por cobrar', field: 'Cobros y pagos', text: 'Sigue saldos y vencimientos por cliente y por proveedor.' },
]

export const ROADMAP = [
  { when: 'Hoy', name: 'MES de planta', text: 'En uso en planta: de la OT y su packing list al avance, el tareo y el informe.', current: true },
  { when: 'Construido', name: 'ERP de gestión', text: 'Ventas, compras, tesorería e inventario ya funcionan; pronto en línea en erp.tsmcore.com.', current: false },
  { when: 'Siguiente', name: 'SUNAT y contabilidad', text: 'Envío de comprobantes por OSE/PSE, asientos contables y la OT conectada entre los dos sistemas.', current: false },
]

export const FAQS: [string, string][] = [
  ['¿El MES y el ERP son lo mismo?', 'Son dos sistemas de la misma familia. El MES lleva la planta y el ERP la oficina; cada uno tiene su dirección y sus usuarios.'],
  ['¿Necesito instalar algo?', 'No. Los dos se usan desde el navegador con tu usuario; no hay programas que instalar en cada equipo.'],
  ['¿Cada persona ve todo?', 'No. Cada usuario entra con su rol y ve solo lo que le corresponde: una asistente de tesorería cobra, pero no ve los saldos ni paga.'],
  ['¿El ERP emite facturas electrónicas?', 'Emite facturas, boletas y notas de crédito con IGV y detracción. El envío a SUNAT por un OSE/PSE está en camino; mientras tanto quedan pendientes de envío.'],
  ['¿Puedo seguir usando mi Excel de packing list?', 'Sí. Lo subes tal como lo tienes y, antes de guardarlo, ves qué piezas se reconocieron y qué falta corregir.'],
  ['¿Y si el cliente cambia el packing list?', 'Subes la nueva versión como otra revisión. La anterior no se borra y lo ya avanzado conserva su historial.'],
  ['¿Se puede borrar una factura o un pago?', 'No. Una factura se anula con nota de crédito y un movimiento se corrige con el contrario, así el historial siempre cuadra.'],
  ['¿Sirve desde el celular o la tablet?', 'Sí. Las pantallas de planta se acomodan a pantallas pequeñas para registrar donde se trabaja; la oficina se usa mejor en PC.'],
  ['¿En qué formato salen los informes?', 'Los informes de la OT y el fotográfico se generan en PDF; la asistencia y el tareo se descargan en Excel.'],
]
