// Marks what a pointer presses with .is-pressed (styles/press.css) and holds it at least MIN_MS, so a quick tap on a
// phone still shows the whole press.

const PRESSABLE = 'button, a[href], summary, [role="option"]'
const MIN_MS = 120

export function installPress() {
  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    const target = (event.target as Element | null)?.closest<HTMLElement>(PRESSABLE)
    if (!target || (target as HTMLButtonElement).disabled) return
    target.classList.add('is-pressed')
    const start = performance.now()
    const release = () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.setTimeout(() => target.classList.remove('is-pressed'), Math.max(0, MIN_MS - (performance.now() - start)))
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
  })
}
