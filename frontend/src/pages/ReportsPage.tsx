import React, { useState, useEffect } from 'react'
import { getReportsOrders, ReportOrder } from '../api/reports'
import { StatusBadge } from '../components/StatusBadge'
import '../styles/reports.css'

export function ReportsPage() {
  const [orders, setOrders] = useState<ReportOrder[]>([])

  useEffect(() => {
    getReportsOrders().then(res => setOrders(res.data)).catch(console.error)
  }, [])

  return (
    <div className="reports-page">
      <div className="page-header">
        <h1 className="page-title">Reportes operativos</h1>
      </div>

      <div className="reports-table-container">
        <table className="reports-table">
          <thead>
            <tr>
              <th>OT</th>
              <th>Cliente</th>
              <th>Descripción</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {orders.map(o => (
              <tr key={o.id}>
                <td style={{ fontWeight: 500 }}>{o.number}</td>
                <td>{o.client}</td>
                <td>{o.description}</td>
                <td><StatusBadge status={o.status} /></td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '24px' }}>No hay órdenes disponibles</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="quick-actions">
        <button className="action-btn">Avance OT</button>
        <button className="action-btn">Elementos faltantes</button>
        <button className="action-btn">Pendiente galvanizado</button>
        <button className="action-btn">Abastecimiento</button>
      </div>
    </div>
  )
}
