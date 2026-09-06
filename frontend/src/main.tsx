import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './app/App'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/shell.css'
import './styles/data.css'
import './features/orders/orders.css'
import './features/production/production.css'
import './features/production/production-order.css'
// Warehouse styles are now used by the OT workspace's Abastecimiento tab and
// by the catalog's supply view, so they load globally rather than per page.
import './features/warehouse/warehouse.css'
// Final approved Claude Design visual layer. It loads last so real-data
// components retain their contracts while sharing one presentation system.
import './styles/approved-design.css'

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
