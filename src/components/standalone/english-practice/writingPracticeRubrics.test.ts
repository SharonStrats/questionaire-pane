import { describe, expect, it } from 'vitest'
import {
  essayWeightedCriteria,
  essayWeightedScore,
  writingPracticeRubric
} from './writingPracticeRubrics'

describe('writing practice rubrics', () => {
  it('keeps the existing essay feedback criteria and adds the weighted criteria', () => {
    const rubric = writingPracticeRubric('essay', false, '')
    expect(rubric.map(item => item.criterion)).toEqual([
      ...essayWeightedCriteria.map(item => item.criterion),
      'Ideas and content: a clear, thoughtful contention that responds directly to the task',
      'Structure: a logical introduction, developed body paragraphs and effective conclusion',
      'Evidence and examples: relevant evidence is integrated, explained and connected to the argument',
      'Vocabulary: precise, varied language appropriate to the audience and purpose',
      'Sentence construction: clear, controlled and appropriately varied sentences',
      'Grammar and punctuation: accurate spelling, grammar, punctuation and sentence conventions',
      'Critical thinking: insightful explanation, analysis and evaluation of the topic or text'
    ])
  })

  it('calculates the essay score from the five weighted criteria', () => {
    expect(essayWeightedScore(essayWeightedCriteria.map(item => ({
      criterion: item.criterion,
      score: 5
    })))).toBe(100)
    expect(essayWeightedScore(essayWeightedCriteria.map(item => ({
      criterion: item.criterion,
      score: item.criterion === 'Explanation and literary analysis' ? 3 : 4
    })))).toBe(75)
  })

  it('does not calculate a weighted score until every weighted area is assessed', () => {
    expect(essayWeightedScore([{ criterion: essayWeightedCriteria[0].criterion, score: 5 }]))
      .toBeUndefined()
  })
})
