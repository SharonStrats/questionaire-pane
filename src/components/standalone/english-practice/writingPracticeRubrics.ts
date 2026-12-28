import type { EnglishPracticeType } from '../../../service/englishPracticePersistence'

export type WritingRubricCriterion = { criterion: string, points: number }

export function writingPracticeRubric (
  practiceType: EnglishPracticeType,
  isAnimalFarmParagraph: boolean,
  animalFarmParagraphStructureCriterion: string
): WritingRubricCriterion[] {
  if (practiceType === 'essay') {
    return [
      { criterion: 'Ideas and content: a clear, thoughtful contention that responds directly to the task', points: 5 },
      { criterion: 'Structure: a logical introduction, developed body paragraphs and effective conclusion', points: 5 },
      { criterion: 'Evidence and examples: relevant evidence is integrated, explained and connected to the argument', points: 5 },
      { criterion: 'Vocabulary: precise, varied language appropriate to the audience and purpose', points: 5 },
      { criterion: 'Sentence construction: clear, controlled and appropriately varied sentences', points: 5 },
      { criterion: 'Grammar and punctuation: accurate spelling, grammar, punctuation and sentence conventions', points: 5 },
      { criterion: 'Critical thinking: insightful explanation, analysis and evaluation of the topic or text', points: 5 }
    ]
  }
  return [
    { criterion: 'Ideas and content: relevant, clear and sufficiently developed ideas', points: 5 },
    isAnimalFarmParagraph
      ? { criterion: animalFarmParagraphStructureCriterion, points: 5 }
      : { criterion: 'Structure: logical organisation appropriate to the requested writing format', points: 5 },
    { criterion: 'Evidence and examples: relevant support that is specific and explained', points: 5 },
    { criterion: 'Vocabulary: appropriate, precise and varied language', points: 5 },
    { criterion: 'Sentence construction: clear, effective and appropriately varied sentences', points: 5 },
    { criterion: 'Grammar and punctuation: accurate spelling, grammar, punctuation and sentence conventions', points: 5 },
    { criterion: 'Critical thinking: explanation, analysis and evaluation appropriate to the task', points: 5 }
  ]
}
