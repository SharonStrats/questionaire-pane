// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { sym } from 'rdflib'
import QuestionaireQuizRow from './QuestionaireQuizRow'
import type { SharedQuestionnaireEntry } from '../../../standalone/library'

afterEach(() => { document.body.replaceChildren() })

const entry = {
  subject: sym('https://pod.example/questionnaires/shared.ttl'),
  title: 'Shared quiz',
  description: 'A shared quiz',
  kind: 'quiz' as const,
  questionCount: 5,
  indexes: { public: false, private: false }
}

describe('questionnaire quiz row', () => {
  it('dispatches the store action for an unowned shared entry', async () => {
    const element = new QuestionaireQuizRow()
    element.entry = { ...entry, stored: false } as SharedQuestionnaireEntry
    element.showingShared = true
    document.body.append(element)
    await element.updateComplete

    const event = new Promise<CustomEvent>(resolve =>
      element.addEventListener('questionaire-home-store', resolve as EventListener, { once: true })
    )
    element.querySelector<HTMLButtonElement>('.questionaire-home-store-button')!.click()

    expect((await event).detail.title).toBe('Shared quiz')
  })

  it('only shows sharing for an owned quiz', async () => {
    const element = new QuestionaireQuizRow()
    element.entry = entry
    element.publishedEntries = [entry]
    document.body.append(element)
    await element.updateComplete

    expect(element.querySelector('[aria-label="Share Shared quiz"]')).toBeTruthy()
  })

  it('shows a print action for quiz entries', async () => {
    const element = new QuestionaireQuizRow()
    element.entry = entry
    document.body.append(element)
    await element.updateComplete

    const print = element.querySelector<HTMLButtonElement>('[aria-label="Print Shared quiz"]')
    expect(print).toBeTruthy()
    const event = new Promise<CustomEvent>(resolve =>
      element.addEventListener('questionaire-home-print-resource', resolve as EventListener, { once: true })
    )
    print!.click()

    expect((await event).detail.kind).toBe('quiz')
  })
})
