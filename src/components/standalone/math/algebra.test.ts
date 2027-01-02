import { describe, expect, it } from 'vitest'
import { algebraAnswerIsCorrect, algebraDifficultyForCorrect, selectAlgebraRound } from './algebra'

describe('algebra practice', () => {
  it('creates a ten-question mixed round from the selected skills', () => {
    let randomValue = 0
    const questions = selectAlgebraRound(
      ['expand-binomial'],
      () => {
        const value = (randomValue % 9) / 10
        randomValue += 1
        return value
      },
      10
    )

    expect(questions).toHaveLength(10)
    expect(new Set(questions.map(question => question.skill))).toEqual(new Set(['expand-binomial']))
    expect(questions.every(question => question.prompt && question.answer)).toBe(true)
    expect(new Set(questions.map(question => question.prompt)).size).toBeGreaterThan(1)
  })

  it('accepts equivalent typography in an algebra answer', () => {
    const [question] = selectAlgebraRound(['index-laws'], () => 0, 1)

    expect(algebraAnswerIsCorrect(question, ' x^3 ')).toBe(true)
    expect(algebraAnswerIsCorrect(question, 'x^4')).toBe(false)
  })

  it('stores equation answers as the value of x', () => {
    const [question] = selectAlgebraRound(['solve-equations'], () => 0, 1)

    expect(question.answer).toBe('3')
    expect(algebraAnswerIsCorrect(question, '3')).toBe(true)
    expect(algebraAnswerIsCorrect(question, 'x = 3')).toBe(false)
  })

  it('advances difficulty every 100 correct answers and changes generated ranges', () => {
    expect(algebraDifficultyForCorrect(0)).toBe(1)
    expect(algebraDifficultyForCorrect(100)).toBe(2)
    expect(algebraDifficultyForCorrect(399)).toBe(4)

    const easy = selectAlgebraRound(['index-laws'], () => 0, 1, { 'index-laws': 1 })[0]
    const advanced = selectAlgebraRound(['index-laws'], () => 0, 1, { 'index-laws': 4 })[0]
    expect(advanced.answer).not.toBe(easy.answer)
  })
})
