import { describe, expect, it } from 'vitest'
import {
  mathTopicDefinitions,
  mathTopicDifficultyForCorrect,
  mathTopics,
  selectMathTopicRound
} from './mathTopics'

describe('Math topic practice', () => {
  it('provides four skills and at least 100 generated questions for every topic', () => {
    mathTopics.forEach(topic => {
      expect(mathTopicDefinitions[topic].skills).toHaveLength(4)
      expect(selectMathTopicRound(topic, mathTopicDefinitions[topic].skills, () => 0.25, 100)).toHaveLength(100)
    })
  })

  it('uses the same 100-correct progression thresholds as Algebra', () => {
    expect(mathTopicDifficultyForCorrect(0)).toBe(1)
    expect(mathTopicDifficultyForCorrect(99)).toBe(1)
    expect(mathTopicDifficultyForCorrect(100)).toBe(2)
    expect(mathTopicDifficultyForCorrect(300)).toBe(4)
  })
})
