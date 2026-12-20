import { describe, expect, it } from 'vitest'
import { plural } from '../plural'

describe('plural', () => {
  it('writes the count and the noun, singular only for 1', () => {
    expect(plural(1, 'row')).toBe('1 row')
    expect(plural(0, 'row')).toBe('0 rows')
    expect(plural(2, 'row')).toBe('2 rows')
  })

  it('takes the plural form for irregular nouns', () => {
    expect(plural(1, 'category', 'categories')).toBe('1 category')
    expect(plural(3, 'category', 'categories')).toBe('3 categories')
  })
})
