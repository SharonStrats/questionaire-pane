import { describe, expect, it } from 'vitest'
import {
  fractionAnswerIsCorrect, fractionExamples, recordFractionAttempt, selectFractionRound
} from './fractions'

describe('fraction examples', () => {
  it('provides at least 100 examples for every denominator category', () => {
    for (const category of ['same-denominator', 'different-denominators', 'mixed-denominators']) {
      const count = category === 'mixed-denominators'
        ? fractionExamples.length
        : fractionExamples.filter(example => example.category === category).length
      expect(count).toBeGreaterThanOrEqual(100)
    }
    expect(fractionExamples.every(example => example.timeLimitMs > 0)).toBe(true)
  })

  it('filters rounds by operation and denominator category without duplicates', () => {
    const round = selectFractionRound('subtraction', 'different-denominators', () => 0, 10)
    expect(round).toHaveLength(10)
    expect(round.every(example => example.operation === 'subtraction' && example.category === 'different-denominators')).toBe(true)
    expect(new Set(round.map(example => example.id)).size).toBe(10)
  })

  it('accepts equivalent answers and records elapsed time', () => {
    const example = fractionExamples[0]
    expect(fractionAnswerIsCorrect(example, example.answer.numerator * 2, example.answer.denominator * 2)).toBe(true)
    expect(recordFractionAttempt(example, example.answer.numerator, example.answer.denominator, 1234)).toMatchObject({
      correct: true, elapsedMs: 1234
    })
  })
})
