import '@testing-library/jest-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import TourOverlay from '../components/tour/TourOverlay'
import { TOUR_STEPS } from '../components/tour/steps'

function page(keys: string[]) {
  document.body.innerHTML = keys.map((k) => `<div data-tour="${k}">${k}</div>`).join('')
}

const next = () => fireEvent.click(document.querySelector('.tour-actions .btn-primary')!)
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }))
const title = () => document.querySelector('.tour-card h2')?.textContent

function fakeLayout() {
  Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList
  Element.prototype.getBoundingClientRect = () => ({ left: 20, top: 100, right: 200, bottom: 160 }) as DOMRect
  window.scrollTo = vi.fn<() => void>()
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia
}

describe('Tour', () => {
  beforeEach(fakeLayout)

  it('starts on the welcome step and walks forward and back through every step that has an element', () => {
    page(['month', 'free', 'nav'])
    const onEnd = vi.fn<(how: 'done' | 'skipped') => void>()
    const view = render(<TourOverlay onEnd={onEnd} />)
    expect(title()).toBe('Welcome to Finances')
    expect(screen.getByText('5 steps')).toBeInTheDocument()
    next()
    expect(title()).toBe('One month, payday to payday')
    expect(screen.getByText('Step 2 of 5')).toBeInTheDocument()
    next()
    expect(title()).toBe('Free to spend')
    next()
    expect(title()).toBe('Three places')
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument()
    back()
    expect(title()).toBe('Free to spend')
    next()
    next()
    expect(title()).toBe(TOUR_STEPS.at(-1)?.title)
    next()
    expect(onEnd).toHaveBeenCalledWith('done')
    view.unmount()
  })

  it('skips from any step, and Escape skips too', () => {
    page(['month'])
    const onEnd = vi.fn<(how: 'done' | 'skipped') => void>()
    render(<TourOverlay onEnd={onEnd} />)
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }))
    expect(onEnd).toHaveBeenLastCalledWith('skipped')
    fireEvent.keyDown(screen.getByRole('dialog', { hidden: true }), { key: 'Escape' })
    expect(onEnd).toHaveBeenCalledTimes(2)
  })

  it('puts the page back when it ends', () => {
    page(['month'])
    document.body.insertAdjacentHTML('beforeend', '<div id="root"></div>')
    const view = render(<TourOverlay onEnd={vi.fn<(how: 'done' | 'skipped') => void>()} />)
    expect(document.querySelector('#root')).toHaveAttribute('inert')
    view.unmount()
    expect(document.querySelector('#root')).not.toHaveAttribute('inert')
    expect(document.documentElement.style.overflow).toBe('')
  })
})
