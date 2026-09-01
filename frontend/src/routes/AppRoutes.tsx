import { Navigate, Route, Routes } from 'react-router-dom'
import { OrderSummaryPage } from '../pages/OrderSummaryPage'
import { OrdersPage } from '../pages/OrdersPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { ProductionExecutionPage } from '../pages/ProductionExecutionPage'
import { ProductionTrackingPage } from '../pages/ProductionTrackingPage'
import { ProductionOrderPage } from '../pages/ProductionOrderPage'
import { PlaceholderModulePage } from '../pages/PlaceholderModulePage'

export function AppRoutes() {
  return <Routes>
    <Route path="/" element={<Navigate to="/orders" replace />} />
    <Route path="/dashboard" element={<PlaceholderModulePage title="Dashboard" icon="grid" description="El panel supervisor se incorporará cuando exista su contrato de indicadores validado." legacyPath="/mes/dashboard" legacyLabel="Abrir dashboard actual" />} />
    <Route path="/orders" element={<OrdersPage />} />
    <Route path="/orders/:orderId" element={<OrderSummaryPage />} />
    <Route path="/production" element={<ProductionExecutionPage />} />
    <Route path="/production/tracking" element={<ProductionTrackingPage />} />
    <Route path="/production/orders/:orderId" element={<ProductionOrderPage />} />
    <Route path="/warehouse" element={<PlaceholderModulePage title="Almacén" icon="warehouse" description="El workspace React de abastecimiento comenzará después de estabilizar Warehouse V5.7/V5.8." legacyPath="/mes/almacen" legacyLabel="Abrir almacén actual" />} />
    <Route path="/purchasing" element={<PlaceholderModulePage title="Compras" icon="purchase" description="Área reservada para el futuro flujo de compras conectado con requerimientos reales." />} />
    <Route path="/quality" element={<PlaceholderModulePage title="Calidad" icon="quality" description="Área reservada para controles e inspecciones cuando exista un workflow validado." />} />
    <Route path="/dispatch" element={<PlaceholderModulePage title="Despacho" icon="dispatch" description="Área reservada para consolidar entregas y trazabilidad logística reales." />} />
    <Route path="/hr" element={<PlaceholderModulePage title="RRHH" icon="people" description="Área preparada para personal, roles operativos y futuras vistas autorizadas." />} />
    <Route path="/timekeeping" element={<PlaceholderModulePage title="Tareo" icon="clock" description="Módulo reservado; no se ha implementado captura de horas ni datos simulados." />} />
    <Route path="/reports" element={<PlaceholderModulePage title="Reportes" icon="report" description="La experiencia React se construirá sobre el futuro Reporting Contract, sin métricas inventadas." legacyPath="/mes/reportes" legacyLabel="Abrir reportes actuales" />} />
    <Route path="/settings" element={<PlaceholderModulePage title="Configuración" icon="settings" description="Espacio preparado para administración del sistema según permisos y contratos futuros." />} />
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
}
