import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/comfortaa/latin-700.css'
import '@fontsource/days-one/latin-400.css'
import '@fontsource/doto/latin-900.css'
import '@fontsource/pt-sans-narrow/latin-400.css'
import '@fontsource/pt-sans-narrow/latin-700.css'
import App from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
