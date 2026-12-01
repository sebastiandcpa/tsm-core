import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import App from './app/App'
import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-500.css'
import '@fontsource/figtree/latin-600.css'
import '@fontsource/figtree/latin-700.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
import './styles/approved-design-base.css'
import './styles/ui-preferences.css'
import './styles/select-picker.css'
import './styles/field-focus.css'

const SharedPackingProgressPage = lazy(() => import('./features/production/SharedPackingProgressPage'))
const SharedOrderProgressPage = lazy(() => import('./features/production/SharedOrderProgressPage'))
const router = createBrowserRouter([
  { path: '/avance-compartido', element: <Suspense fallback={null}><SharedPackingProgressPage /></Suspense> },
  { path: '/avance-ot', element: <Suspense fallback={null}><SharedOrderProgressPage /></Suspense> },
  { path: '/detalle-ot', element: <Suspense fallback={null}><SharedOrderProgressPage /></Suspense> },
  { path: '/o', element: <Suspense fallback={null}><SharedOrderProgressPage /></Suspense> },
  { path: '*', element: <App /> },
])

createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router} /></StrictMode>)
