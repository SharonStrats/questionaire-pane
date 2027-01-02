import { describe, expect, it } from 'vitest'
import { classifyFluency, recordAttempt, selectRetryFacts, selectRound, timesTablesFacts } from './timesTables'

describe('times tables facts', () => {
  it('contains each ordered pair from 1 to 12 with the correct product', () => {
    const pairs = new Map(timesTablesFacts.map(fact => [`${fact.table}:${fact.multiplier}`, fact.product]))
    expect(timesTablesFacts).toHaveLength(144)
    expect(pairs.size).toBe(144)
    for (let table = 1; table <= 12; table += 1) {
      for (let multiplier = 1; multiplier <= 12; multiplier += 1) {
        expect(pairs.get(`${table}:${multiplier}`)).toBe(table * multiplier)
      }
    }
  })

  it('samples 10 distinct ordered facts only from the selected tables', () => {
    const oneTable = selectRound([2], () => 0)
    expect(oneTable).toHaveLength(10)
    expect(oneTable.every(fact => fact.table === 2)).toBe(true)
    expect(new Set(oneTable.map(fact => fact.multiplier)).size).toBe(10)
    expect(selectRound([2], () => 0.99)).not.toEqual(oneTable)
    const twoTables = selectRound([2, 9], () => 0.99)
    expect(twoTables.every(fact => fact.table === 2 || fact.table === 9)).toBe(true)
    expect(twoTables.some(fact => fact.table === 9)).toBe(true)
    expect(selectRound([])).toEqual([])
  })
})

describe('recall timing', () => {
  it.each([
    [5999.9, 'excellent'], [6000, 'good'], [6999.9, 'good'], [7000, 'developing'],
    [8999.9, 'developing'], [9000, 'working-it-out'], [12000, 'working-it-out'], [12000.1, 'not-automatic']
  ])('classifies %s ms as %s without rounding', (elapsedMs, band) => {
    expect(classifyFluency(elapsedMs).id).toBe(band)
  })

  it('retries wrong facts at any speed and correct facts starting at 7000 ms, once per ordered fact', () => {
    const fact = { table: 2, multiplier: 3, product: 6 }
    const reversed = { table: 3, multiplier: 2, product: 6 }
    const fastCorrect = recordAttempt(fact, 6, 2999.9)
    const slowCorrect = recordAttempt(fact, 6, 7000)
    const slowWrong = recordAttempt({ ...fact }, 9, 7000)
    const fastWrong = recordAttempt(reversed, 9, 1200)

    expect(fastCorrect).toMatchObject({ correct: true, elapsedMs: 2999.9 })
    expect(slowWrong).toMatchObject({ correct: false, elapsedMs: 7000 })
    expect(fastCorrect.needsFurtherPractice).toBe(false)
    expect(slowCorrect.needsFurtherPractice).toBe(true)
    expect(fastWrong.needsFurtherPractice).toBe(true)
    expect(selectRetryFacts([fastCorrect, slowCorrect, slowWrong, fastWrong])).toEqual([fact, reversed])
  })
})
