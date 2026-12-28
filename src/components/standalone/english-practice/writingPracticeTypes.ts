import type { EnglishPracticeType } from '../../../service/englishPracticePersistence'

export type EnglishSourceFocus = 'generic' | 'animal-farm'

export type PracticePrompt = {
  id: string
  category: string
  title?: string
  prompt: string
  suggestedWordRange: string
  suggestedMinutes: string
  requiresSourceText: boolean
  readingId?: 'the-open-window' | 'the-telltale-heart'
  theme?: string
}

export type WritingPracticeConfig = {
  practiceType: EnglishPracticeType
  label: string
  promptLabel: string
}
