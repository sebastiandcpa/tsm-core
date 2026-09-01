import { Navigate, Route, Routes } from 'react-router-dom'
import { OrderSummaryPage } from '../pages/OrderSummaryPage'
import { OrdersPage } from '../pages/OrdersPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { ProductionExecutionPage } from '../pages/ProductionExecutionPage'
import { ProductionTrackingPage } from '../pages/ProductionTrackingPage'
import { ProductionOrderPage } from '../pages/ProductionOrderPage'

export function AppRoutes() {
  return <Routes><Route path="/" element={<Navigate to="/orders" replace />} /><Route path="/orders" element={<OrdersPage />} /><Route path="/orders/:orderId" element={<OrderSummaryPage />} /><Route path="/production" element={<ProductionExecutionPage />} /><Route path="/production/tracking" element={<ProductionTrackingPage />} /><Route path="/production/orders/:orderId" element={<ProductionOrderPage />} /><Route path="*" element={<NotFoundPage />} /></Routes>
}
