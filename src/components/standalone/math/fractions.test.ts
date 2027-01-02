import { describe, expect, it } from 'vitest'
import {
  fractionAnswerIsCorrect, fractionExamples, fractionRequiresMixedNumber,
  fractionIsReduced, mixedFractionAnswerIsCorrect, recordFractionAttempt, selectFractionRound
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

  it('requires and validates a second mixed-number step for improper positive answers', () => {
    const example = fractionExamples.find(item => item.answer.numerator === 23 && item.answer.denominator === 18)
    expect(example).toBeDefined()
    expect(fractionRequiresMixedNumber(example!)).toBe(true)
    expect(mixedFractionAnswerIsCorrect(example!, 1, 5, 18)).toBe(true)
    expect(mixedFractionAnswerIsCorrect(example!, 1, 23, 18)).toBe(false)
    expect(mixedFractionAnswerIsCorrect(example!, 1, 10, 36)).toBe(false)
  })

  it('identifies fractions that still need reducing', () => {
    expect(fractionIsReduced(23, 18)).toBe(true)
    expect(fractionIsReduced(46, 36)).toBe(false)
  })

  it('accepts a negative reduced answer', () => {
    const example = fractionExamples.find(item => item.answer.numerator === -1 && item.answer.denominator === 4)
    expect(example).toBeDefined()
    expect(fractionAnswerIsCorrect(example!, -1, 4)).toBe(true)
  })

  it('stores the mathematically correct answer for every fraction example', () => {
    fractionExamples.forEach(example => {
      const left = example.left.numerator * example.right.denominator
      const right = example.right.numerator * example.left.denominator
      const commonDenominator = example.left.denominator * example.right.denominator
      const expectedNumerator = example.operation === 'addition' ? left + right : left - right
      expect(expectedNumerator * example.answer.denominator)
        .toBe(example.answer.numerator * commonDenominator)
    })
  })
})
