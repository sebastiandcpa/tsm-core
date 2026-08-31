import { Navigate, Route, Routes } from 'react-router-dom'
import { OrderSummaryPage } from '../pages/OrderSummaryPage'
import { OrdersPage } from '../pages/OrdersPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { ProductionExecutionPage } from '../pages/ProductionExecutionPage'
import type { CurrentUser } from '../types/api'

export function AppRoutes({ user }: { user: CurrentUser }) {
  return <Routes><Route path="/" element={<Navigate to="/orders" replace />} /><Route path="/orders" element={<OrdersPage />} /><Route path="/orders/:orderId" element={<OrderSummaryPage />} /><Route path="/production" element={<ProductionExecutionPage canViewTracking={user.permissions.includes('production.summary.view')} />} /><Route path="*" element={<NotFoundPage />} /></Routes>
}
