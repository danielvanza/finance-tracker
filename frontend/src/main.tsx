import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installPress } from './press'

// iOS ignores user-scalable=no, so pinching has to be cancelled here: https://webkit.org/?p=7367
if (matchMedia('(pointer: coarse)').matches)
  document.addEventListener('gesturestart', (event) => event.preventDefault())

installPress()

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
