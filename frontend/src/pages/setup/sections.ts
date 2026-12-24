/** The longest category name the app takes (the backend refuses more). */
export const MAX_CATEGORY_NAME = 40

/**
 * The sections of Plan in order; Setup.tsx says which column of setup.css each one is in. Find links to them
 * as `/setup#id` (components/shell/keys.ts).
 */
export const SETUP_SECTIONS = [
  { id: 'budget', label: 'Budget' },
  { id: 'rules', label: 'Rules' },
  { id: 'categories', label: 'Categories' },
  { id: 'set-asides', label: 'Set-asides' },
  { id: 'target-split', label: 'Target split' },
  { id: 'own-accounts', label: 'Own accounts' },
  { id: 'month-start', label: 'Start day' },
  { id: 'tour', label: 'Tour' },
  { id: 'your-data', label: 'Your data' },
]
