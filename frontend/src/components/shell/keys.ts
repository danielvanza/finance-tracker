/** The pages the palette and the "g then letter" jumps reach; `words` also find a page. */
export const PAGES = [
  { to: '/', label: 'Overview', key: 'o', words: 'month home free to spend pace' },
  { to: '/transactions', label: 'Money', key: 'm', words: 'payments transactions list search' },
  { to: '/trends', label: 'Trends', key: 'r', words: 'chart months compare' },
  { to: '/setup', label: 'Plan', key: 'p', words: 'setup settings budget' },
  { to: '/import', label: 'Import', key: 'i', words: 'upload bank file ing csv' },
]

/** Words that also find the palette's actions, by the action's id. */
export const ACTION_WORDS = {
  add: 'refund cash expense income transaction',
  review: 'review uncategorised',
  theme: 'dark light theme mode',
  help: 'keys help',
}

/**
 * Settings and sheets Find can open when you type for them: what it says, where it lives, the route
 * (a `/setup#id` opens Plan on that section, ids in pages/setup/sections.ts) and words that also find it.
 */
export const PLACES = [
  { label: 'Budget plan', sub: 'Plan · Budget', to: '/setup#budget', words: 'plan planned amounts month ahead next' },
  { label: 'Rules', sub: 'Plan · Rules', to: '/setup#rules', words: 'rule pattern shop sort' },
  { label: 'Categories', sub: 'Plan · Categories', to: '/setup#categories', words: 'category needs wants savings' },
  { label: 'Set-asides', sub: 'Plan · Set-asides', to: '/setup#set-asides', words: 'set aside bills yearly' },
  {
    label: 'Target split',
    sub: 'Plan · Target split',
    to: '/setup#target-split',
    words: 'aim 50/30/20 needs wants savings percent',
  },
  {
    label: 'Your own accounts',
    sub: 'Plan · Own accounts',
    to: '/setup#own-accounts',
    words: 'personal names own',
  },
  {
    label: 'Financial month start day',
    sub: 'Plan · Start day',
    to: '/setup#month-start',
    words: 'payday salary period',
  },
  { label: 'Your data', sub: 'Plan · Your data', to: '/setup#your-data', words: 'export download csv backup' },
  { label: 'Tour', sub: 'Plan · Tour', to: '/setup#tour', words: 'replay tour help guide welcome' },
  { label: 'Month report', sub: 'Overview · Report', to: '/report', words: 'summary print pdf' },
  {
    label: 'Fixed bills',
    sub: 'Overview · Fixed bills',
    to: '/?open=recurring',
    words: 'recurring payments subscriptions regular',
  },
  { label: 'Savings goals', sub: 'Money · Trends', to: '/trends#goals', words: 'goal target saving' },
]

export const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘' : 'Ctrl'

/** What the keys do, as the palette's "Keyboard shortcuts" lists it; useShellTools.tsx is where they are handled. */
export const SHORTCUTS = [
  { keys: `${MOD} K`, does: 'Find a page, a payment or an action' },
  { keys: 'N', does: 'Add a payment' },
  ...PAGES.map((p) => ({ keys: `G then ${p.key.toUpperCase()}`, does: `Go to ${p.label}` })),
  { keys: `${MOD} Z`, does: 'Undo the last change, while Undo is on screen' },
  { keys: '?', does: 'Show these shortcuts' },
]

/** Single-letter shortcuts stay out of the way of someone typing. */
export function isTyping(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !!target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')
  )
}

/** A sheet, the palette or the chat over the page is open: only it takes keys. */
export function dialogOpen() {
  return !!document.querySelector('.scrim, [aria-modal="true"], dialog:modal')
}
