import React, { useState, useEffect } from 'react'
import { getWarehouseOrders, getWarehouseSupplies, updateSupplyState, WarehouseOrder, SupplyItem, WarehouseKPIs } from '../api/warehouse'
import { StatusBadge } from '../components/StatusBadge'
import '../styles/warehouse.css'

export function WarehousePage() {
  const [orders, setOrders] = useState<WarehouseOrder[]>([])
  const [selectedOtId, setSelectedOtId] = useState<number | null>(null)
  
  const [supplies, setSupplies] = useState<SupplyItem[]>([])
  const [kpis, setKpis] = useState<WarehouseKPIs | null>(null)
  
  const [activeTab, setActiveTab] = useState<string>('Todos')
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    getWarehouseOrders().then(res => setOrders(res.data)).catch(console.error)
  }, [])

  useEffect(() => {
    if (selectedOtId) {
      loadSupplies(selectedOtId)
    } else {
      setSupplies([])
      setKpis(null)
    }
  }, [selectedOtId])

  const loadSupplies = (otId: number) => {
    getWarehouseSupplies(otId).then(res => {
      setSupplies(res.data.supplies)
      setKpis(res.data.kpis)
    }).catch(console.error)
  }

  const handleStateChange = (supplyId: number, newState: string) => {
    updateSupplyState(supplyId, newState).then(() => {
      if (selectedOtId) loadSupplies(selectedOtId)
    }).catch(console.error)
  }

  const filteredSupplies = supplies.filter(s => {
    if (activeTab !== 'Todos' && s.estado !== activeTab) return false
    if (searchTerm && !s.codigo.toLowerCase().includes(searchTerm.toLowerCase()) && !s.descripcion.toLowerCase().includes(searchTerm.toLowerCase())) return false
    return true
  })

  return (
    <div className="warehouse-page">
      <div className="page-header">
        <h1 className="page-title">Almacén</h1>
        <p className="page-subtitle">Gestión de suministros y compras</p>
      </div>

      <div style={{ marginBottom: '24px' }}>
        <select 
          className="state-select" 
          value={selectedOtId || ''} 
          onChange={e => setSelectedOtId(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">-- Ver todas las OTs --</option>
          {orders.map(o => (
            <option key={o.ot_id} value={o.ot_id}>{o.ot} - {o.cliente}</option>
          ))}
        </select>
      </div>

      {!selectedOtId ? (
        <div className="warehouse-table-container">
          <table className="warehouse-table">
            <thead>
              <tr>
                <th>OT</th>
                <th>Cliente</th>
                <th>Requerimientos</th>
                <th>Progreso</th>
                <th>Estado almacén</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(o => (
                <tr key={o.ot_id}>
                  <td>
                    <button className="action-link" onClick={() => setSelectedOtId(o.ot_id)} style={{background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 'inherit'}}>
                      {o.ot}
                    </button>
                  </td>
                  <td>{o.cliente}</td>
                  <td>{o.requirements}</td>
                  <td>{o.progress}%</td>
                  <td><StatusBadge status={o.ot_state} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {kpis && (
            <div className="kpi-strip">
              <div className="kpi-item">
                <span className="kpi-label">Total items</span>
                <span className="kpi-value">{kpis.total}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">Pendiente</span>
                <span className="kpi-value">{kpis.pendiente}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">En compra</span>
                <span className="kpi-value">{kpis.en_compra}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">Comprado</span>
                <span className="kpi-value">{kpis.comprado}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">En almacén</span>
                <span className="kpi-value">{kpis.en_almacen}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">Despachado</span>
                <span className="kpi-value">{kpis.despachado}</span>
              </div>
            </div>
          )}

          <div className="filter-row">
            <div className="tabs-container">
              {['Todos', 'Pendiente', 'En compra', 'Comprado', 'En almacén', 'Despachado'].map(tab => (
                <button 
                  key={tab} 
                  className={`tab-btn ${activeTab === tab ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
            <input 
              type="text" 
              className="search-input" 
              placeholder="Buscar por código o descripción..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="warehouse-table-container">
            <table className="warehouse-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Descripción</th>
                  <th>Cantidad</th>
                  <th>Unidad</th>
                  <th>Peso</th>
                  <th>PL</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {filteredSupplies.map(s => (
                  <tr key={s.id}>
                    <td>{s.codigo}</td>
                    <td>{s.descripcion}</td>
                    <td>{s.cantidad}</td>
                    <td>{s.unidad}</td>
                    <td>{s.peso} kg</td>
                    <td>{s.pl}</td>
                    <td>
                      <select 
                        className="state-select" 
                        value={s.estado}
                        onChange={e => handleStateChange(s.id, e.target.value)}
                      >
                        <option value="Pendiente">Pendiente</option>
                        <option value="En compra">En compra</option>
                        <option value="Comprado">Comprado</option>
                        <option value="En almacén">En almacén</option>
                        <option value="Despachado">Despachado</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
