// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import type { EnglishPracticeAttempt } from '../../../service/englishPracticePersistence'
import './QuestionaireResultsPage'

const attempt: EnglishPracticeAttempt = {
  id: 'paragraph-1',
  practiceType: 'paragraph',
  promptId: 'custom-paragraph',
  prompt: 'Explain your position.',
  response: 'My paragraph.',
  feedback: {
    overallFeedback: 'Your position is clear.',
    strengths: ['Clear claim'],
    areasToImprove: ['Add explanation'],
    paragraphFeedback: [],
    needsReview: false
  },
  createdAt: '2026-12-30T10:00:00.000Z'
}

describe('Questionnaire results writing feedback', () => {
  it('offers the complete saved feedback for a paragraph attempt', async () => {
    const element = document.createElement('questionaire-results-page') as HTMLElement & {
      writingAttempts: EnglishPracticeAttempt[]
    }
    element.writingAttempts = [attempt]
    let detail: EnglishPracticeAttempt | undefined
    element.addEventListener('questionaire-home-open-english', event => {
      detail = (event as CustomEvent<EnglishPracticeAttempt>).detail
    })
    document.body.append(element)
    await (element as unknown as { updateComplete: Promise<boolean> }).updateComplete

    const button = element.shadowRoot?.querySelector<HTMLButtonElement>('.writing-result-detail-button')
    expect(button?.textContent).toContain('Review full feedback')
    button?.click()

    expect(detail).toEqual(attempt)
  })

  it('shows loading states for paragraphs and essays while writing attempts load', async () => {
    const element = document.createElement('questionaire-results-page') as HTMLElement & {
      loadingWritingPractice: boolean
    }
    element.loadingWritingPractice = true
    document.body.append(element)
    await (element as unknown as { updateComplete: Promise<boolean> }).updateComplete

    const sections = element.shadowRoot?.querySelectorAll('.writing-results-section')
    expect(sections).toHaveLength(2)
    expect(element.shadowRoot?.textContent).toContain('Loading saved paragraph feedback')
    expect(element.shadowRoot?.textContent).toContain('Loading saved essay feedback')
    expect(element.shadowRoot?.textContent).not.toContain('No saved paragraph attempts yet.')
    expect(element.shadowRoot?.textContent).not.toContain('No saved essay attempts yet.')
  })
})
