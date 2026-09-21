import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './app/App'
/* Tipografías autohospedadas. Venían de fonts.googleapis.com en cada carga:
   un salto a un tercero en la ruta crítica y, en una app privada con
   `noindex`, un aviso a Google en cada acceso desde planta. Sólo el subconjunto
   latino y sólo los pesos que el sistema declara en tokens.css. */
import '@fontsource/outfit/latin-400.css'
import '@fontsource/outfit/latin-500.css'
import '@fontsource/outfit/latin-600.css'
import '@fontsource/outfit/latin-700.css'
import '@fontsource/space-grotesk/latin-500.css'
import '@fontsource/space-grotesk/latin-600.css'
import '@fontsource/space-grotesk/latin-700.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace.css'
/* Base de la capa de identidad: tipografía del documento y botones. El resto
   de `approved-design.css` viaja con el chunk autenticado. */
import './styles/approved-design-base.css'

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
