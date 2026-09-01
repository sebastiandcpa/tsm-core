import { Navigate, Route, Routes } from 'react-router-dom'
import { OrderSummaryPage } from '../pages/OrderSummaryPage'
import { OrdersPage } from '../pages/OrdersPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { ProductionExecutionPage } from '../pages/ProductionExecutionPage'
import { ProductionTrackingPage } from '../pages/ProductionTrackingPage'
import { ProductionOrderPage } from '../pages/ProductionOrderPage'
import { PlaceholderModulePage } from '../pages/PlaceholderModulePage'
import { DashboardPage } from '../pages/DashboardPage'

export function AppRoutes() {
  return <Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<DashboardPage />} />
    <Route path="/orders" element={<OrdersPage />} />
    <Route path="/orders/:orderId" element={<OrderSummaryPage />} />
    <Route path="/production" element={<ProductionExecutionPage />} />
    <Route path="/production/tracking" element={<ProductionTrackingPage />} />
    <Route path="/production/orders/:orderId" element={<ProductionOrderPage />} />
    <Route path="/warehouse" element={<PlaceholderModulePage title="Almacén" icon="warehouse" description="El workspace React de abastecimiento comenzará después de estabilizar Warehouse V5.7/V5.8." capabilities={['Control de inventario', 'Recepción de materiales', 'Gestión de ubicaciones', 'Trazabilidad de lotes']} />} />
    <Route path="/purchasing" element={<PlaceholderModulePage title="Compras" icon="purchase" description="Área reservada para el futuro flujo de compras conectado con requerimientos reales." capabilities={['Órdenes de compra', 'Gestión de proveedores', 'Seguimiento de entregas', 'Cotizaciones']} />} />
    <Route path="/quality" element={<PlaceholderModulePage title="Calidad" icon="quality" description="Área reservada para controles e inspecciones cuando exista un workflow validado." capabilities={['Inspecciones de calidad', 'Control de procesos', 'No conformidades', 'Certificados de calidad']} />} />
    <Route path="/dispatch" element={<PlaceholderModulePage title="Despacho" icon="dispatch" description="Área reservada para consolidar entregas y trazabilidad logística reales." capabilities={['Planificación de despachos', 'Guías de remisión', 'Control de carga', 'Rutas de entrega']} />} />
    <Route path="/hr" element={<PlaceholderModulePage title="RRHH" icon="people" description="Área preparada para personal, roles operativos y futuras vistas autorizadas." capabilities={['Gestión de personal', 'Control de asistencia', 'Asignación de roles', 'Evaluaciones de desempeño']} />} />
    <Route path="/timekeeping" element={<PlaceholderModulePage title="Tareo" icon="clock" description="Módulo reservado; no se ha implementado captura de horas ni datos simulados." capabilities={['Registro de horas', 'Control de turnos', 'Reportes de tiempos', 'Aprobación de horas']} />} />
    <Route path="/reports" element={<PlaceholderModulePage title="Reportes" icon="report" description="La experiencia React se construirá sobre el futuro Reporting Contract, sin métricas inventadas." capabilities={['Reportes de producción', 'Reportes de calidad', 'Reportes de inventario', 'Dashboard ejecutivo']} />} />
    <Route path="/settings" element={<PlaceholderModulePage title="Configuración" icon="settings" description="Espacio preparado para administración del sistema según permisos y contratos futuros." capabilities={['Gestión de usuarios', 'Configuración de módulos', 'Parámetros del sistema', 'Auditoría']} />} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
}
