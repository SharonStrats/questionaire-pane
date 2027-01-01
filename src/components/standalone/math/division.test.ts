import { describe, expect, it } from 'vitest'
import { divisionProblems, recordDivisionAttempt, selectDivisionRound, selectRetryDivisionProblems } from './division'

describe('long division practice', () => {
  it('creates valid non-exact problems for each difficulty', () => {
    for (const difficulty of ['two-by-one', 'three-by-one', 'three-by-two'] as const) {
      const problem = divisionProblems.find(item => item.difficulty === difficulty)!
      expect(problem.dividend).toBe(problem.divisor * problem.quotient + problem.remainder)
      expect(problem.remainder).toBeGreaterThan(0)
      expect(problem.remainder).toBeLessThan(problem.divisor)
    }
  })

  it('selects a distinct round and retries wrong or slow problems once', () => {
    const round = selectDivisionRound('two-by-one', () => 0)
    expect(round).toHaveLength(10)
    expect(new Set(round.map(problem => problem.id)).size).toBe(10)
    const attempts = [
      recordDivisionAttempt(round[0], 0, 0, 1000),
      recordDivisionAttempt(round[1], round[1].quotient, round[1].remainder, 5000),
      recordDivisionAttempt(round[2], round[2].quotient, round[2].remainder, 1000)
    ]
    expect(selectRetryDivisionProblems(attempts)).toEqual([round[0], round[1]])
  })
})
