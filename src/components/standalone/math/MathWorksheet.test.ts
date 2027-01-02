import { describe, expect, it } from 'vitest'
import { mathWorksheetMarkdown } from './MathWorksheet'

describe('math worksheet output', () => {
  it('renders multiplication questions with a name and date line', () => {
    const markdown = mathWorksheetMarkdown({
      kind: 'multiplication',
      title: 'Times Tables Worksheet',
      questions: [{ table: 7, multiplier: 8, product: 56 }]
    })
    expect(markdown).toContain('# Times Tables Worksheet')
    expect(markdown).toContain('Name:')
    expect(markdown).toContain('1. 7 × 8 = __________')
  })

  it('renders fraction and division answer spaces', () => {
    expect(mathWorksheetMarkdown({
      kind: 'fractions',
      title: 'Fractions Worksheet',
      questions: [{
        id: 'fraction-1',
        category: 'same-denominator',
        operation: 'addition',
        left: { numerator: 1, denominator: 4 },
        right: { numerator: 2, denominator: 4 },
        answer: { numerator: 3, denominator: 4 },
        timeLimitMs: 10000
      }]
    })).toContain('1/4 + 2/4 = __________')
    expect(mathWorksheetMarkdown({
      kind: 'division',
      title: 'Long Division Worksheet',
      questions: [{
        id: 'division-1',
        difficulty: 'two-by-one',
        dividend: 79,
        divisor: 3,
        quotient: 26,
        remainder: 1
      }]
    })).toContain('79 ÷ 3 = __________ remainder __________')
  })
})
