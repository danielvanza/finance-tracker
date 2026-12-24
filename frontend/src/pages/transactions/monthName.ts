/** A financial month ('2026-11') in words: "November", or with `year` "November 2026". */
export const monthName = (label: string, { short = false, year = false } = {}) =>
  new Date(`${label}-15T12:00:00`).toLocaleDateString('en-GB', {
    month: short ? 'short' : 'long',
    year: year ? 'numeric' : undefined,
  })
