import { StrictMode, useRef, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import Sheet from '../components/Sheet'

const settled = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 60)
      }),
  )

async function goBack() {
  window.history.back()
  await settled()
}

function Second({ onClose }: { onClose: () => void }) {
  return (
    <Sheet label="Second" onClose={onClose}>
      <button type="button" onClick={onClose}>
        Close second
      </button>
    </Sheet>
  )
}

function First({ onClose, changed }: { onClose: () => void; changed: boolean }) {
  const [more, setMore] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  return (
    <Sheet label="First" onClose={onClose} changed={changed} initialFocus={field}>
      <button type="button" onClick={onClose}>
        Close
      </button>
      <input ref={field} aria-label="Name" />
      <Link to="/other" onClick={onClose}>
        Go
      </Link>
      <Link to="/other" replace onClick={onClose}>
        Go instead
      </Link>
      <button type="button" onClick={() => setMore(true)}>
        More
      </button>
      {more && <Second onClose={() => setMore(false)} />}
    </Sheet>
  )
}

function Page({ changed }: { changed: boolean }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  return (
    <>
      <p data-testid="where">{pathname}</p>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && <First changed={changed} onClose={() => setOpen(false)} />}
    </>
  )
}

const opener = () => screen.getByText('Open')
const names = () => screen.queryAllByRole('dialog').map((d) => d.getAttribute('aria-label'))

async function openFirst(changed = false) {
  render(
    <StrictMode>
      <BrowserRouter>
        <Page changed={changed} />
      </BrowserRouter>
    </StrictMode>,
  )
  await userEvent.click(opener())
  await settled()
}

beforeEach(async () => {
  await settled()
  window.history.pushState(null, '', '/before')
  window.history.pushState(null, '', '/start')
})

describe('Sheet', () => {
  it('is modal: takes focus, stills the page, keeps Tab inside, and gives all of it back on Escape', async () => {
    await openFirst()
    expect(screen.getByLabelText('Name')).toHaveFocus()
    expect(opener().closest('[inert]')).not.toBeNull()
    expect(document.documentElement.style.overflow).toBe('hidden')
    screen.getByText('More').focus()
    await userEvent.tab()
    expect(screen.getByText('Close')).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(screen.getByText('More')).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(names()).toStrictEqual([])
    expect(opener().closest('[inert]')).toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
    expect(opener()).toHaveFocus()
  })

  it('closes on a tap beside it only when nothing was changed', async () => {
    await openFirst()
    fireEvent.click(screen.getByRole('dialog'))
    expect(names()).toStrictEqual(['First'])
    fireEvent.click(document.querySelector('.scrim')!)
    expect(names()).toStrictEqual([])
  })

  it('stays on a tap beside it once something was changed', async () => {
    await openFirst(true)
    fireEvent.click(document.querySelector('.scrim')!)
    expect(names()).toStrictEqual(['First'])
  })
})

describe('Sheet and Back', () => {
  it('closes on Back and stays on the page', async () => {
    await openFirst()
    await goBack()
    expect(names()).toStrictEqual([])
    expect(screen.getByTestId('where')).toHaveTextContent('/start')
  })

  it('leaves no dead history entry when it is closed another way', async () => {
    await openFirst()
    await userEvent.click(screen.getByText('Close'))
    await settled()
    await goBack()
    expect(screen.getByTestId('where')).toHaveTextContent('/before')
  })

  it.each(['Go', 'Go instead'])('lets the link "%s" navigate, and Back returns to the page it was on', async (link) => {
    await openFirst()
    await userEvent.click(screen.getByText(link))
    await settled()
    expect(names()).toStrictEqual([])
    expect(screen.getByTestId('where')).toHaveTextContent('/other')
    await goBack()
    expect(screen.getByTestId('where')).toHaveTextContent('/start')
    await goBack()
    expect(screen.getByTestId('where')).toHaveTextContent('/before')
  })

  it('closes two sheets one at a time, by Escape and by Back', async () => {
    await openFirst()
    await userEvent.click(screen.getByText('More'))
    await settled()
    expect(names()).toStrictEqual(['First', 'Second'])
    await userEvent.keyboard('{Escape}')
    expect(names()).toStrictEqual(['First'])
    await settled()
    await userEvent.click(screen.getByText('More'))
    await settled()
    await goBack()
    expect(names()).toStrictEqual(['First'])
    await goBack()
    expect(names()).toStrictEqual([])
    expect(screen.getByTestId('where')).toHaveTextContent('/start')
  })
})
