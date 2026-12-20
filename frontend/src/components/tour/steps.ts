/** One stop of the first-run tour. A step with `at` points at the elements marked `data-tour="<at>"` that are
 * on screen; with none on screen it is passed over. A step without `at` is the welcome or the last one. */
export interface TourStep {
  at?: string
  title: string
  body: string
}

export const TOUR_STEPS: TourStep[] = [
  {
    title: 'Welcome to Finances',
    body: 'This shows what the two of you can still spend until the next payday, and where the money went. The tour takes about two minutes; skip it any time.',
  },
  {
    at: 'month',
    title: 'One month, payday to payday',
    body: 'A month here runs from one payday to the next, not from the 1st. Use the arrows to look at earlier months.',
  },
  {
    at: 'free',
    title: 'Free to spend',
    body: "The money that is really free until payday: what came in, minus what's spent, saved and still to pay. Under it, what that means per day.",
  },
  {
    at: 'strip',
    title: 'How it adds up',
    body: 'The four parts behind the big amount: money in, spent, saved, and bills still to pay.',
  },
  {
    at: 'pace',
    title: 'Are we on track?',
    body: "The dashed line is the plan; the solid line is what you've spent so far. Green means under the plan, amber means a little over.",
  },
  {
    at: 'needs',
    title: 'Needs you',
    body: 'Things only you can sort out, like payments that need a category. Tap a line to deal with it.',
  },
  {
    at: 'topay',
    title: 'Still to pay',
    body: "Fixed bills, such as energy and insurance, that will still go out before payday. They're already taken off, so you don't spend that money twice.",
  },
  {
    at: 'split',
    title: 'Needs, wants and savings',
    body: "How this month's money splits into what you need, what you'd like and what you put away, each against its plan.",
  },
  {
    at: 'every',
    title: 'Every category',
    body: 'Open this to see each category, like groceries or eating out, and how much is left in it.',
  },
  {
    at: 'import',
    title: 'Bring in your bank payments',
    body: 'Download a file from the ING app or website and import it here. Each payment is sorted into a category for you; anything unclear is asked about.',
  },
  { at: 'add', title: 'Add one by hand', body: "For cash, or anything the bank file doesn't show." },
  {
    at: 'nav',
    title: 'Three places',
    body: 'Overview is this page. Money lists every payment and shows trends over the months. Plan is where you set how much each category may cost.',
  },
  {
    at: 'chat',
    title: 'Ask in your own words',
    body: 'Ask things like “what did we spend on groceries in November?”. It can also make changes for you; you always confirm them first.',
  },
  {
    title: "You're ready",
    body: "A good first step: import this month's bank file. To see this tour again, open Plan and choose Replay tour.",
  },
]
