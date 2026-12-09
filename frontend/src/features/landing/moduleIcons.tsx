/** Íconos de línea de los módulos de la familia, por nombre de módulo. */
const PATHS: Record<string, string> = {
  'Órdenes y producción': 'M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M8.5 11h7M8.5 15h4.5',
  'Planeamiento': 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h3',
  'Requerimientos y almacén': 'M3 7.5l9-4.5 9 4.5-9 4.5zM3 7.5v9l9 4.5 9-4.5v-9M12 12v9',
  'Personal y tareo': 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 2.9-6 6.5-6s6.5 2.5 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2c2.2.7 3.5 2.9 3.5 5.8',
  'Fotografías de planta': 'M3.5 8h3.5l2-3h6l2 3h3.5v11.5h-17zM12 10.5a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5',
  'Informes y trazabilidad': 'M6 3h9l4 4v14H6zM14.5 3v4.5H19M9.5 17.5v-3M12.5 17.5v-6M15.5 17.5v-4.5',
  'Ventas y facturación': 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  'Compras': 'M3 4h2.2l2.4 11h10.2L20 7.5H6.4M8 19h2v2H8zM16 19h2v2h-2z',
  'Tesorería': 'M3 9.5l9-5 9 5M5.5 10.5v7M10 10.5v7M14 10.5v7M18.5 10.5v7M3 20h18',
  'Por cobrar y por pagar': 'M4 8.5h15l-4-4M20 15.5H5l4 4',
  'Inventario y kardex': 'M12 3l9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5',
  'Usuarios y roles': 'M12 3l8 3v6c0 4.5-3.4 7.6-8 9-4.6-1.4-8-4.5-8-9V6zM8.8 12.2l2.2 2.2 4.2-4.4',
}

export function ModuleIcon({ name }: { name: string }) {
  return (
    <svg className="lp-mod-ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name] ?? 'M5 5h14v14H5z'} />
    </svg>
  )
}
