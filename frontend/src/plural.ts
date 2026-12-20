/** A count and its noun: `plural(1, 'row')` is "1 row", `plural(2, 'row')` "2 rows"; `many` is for any count but 1 (default `one` plus s). */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
