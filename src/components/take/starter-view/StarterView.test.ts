// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sym, type LiveStore } from 'rdflib'
import type { QuestionaireContext } from '../../../context'

const mocks = vi.hoisted(() => ({
  readQuestionValue: vi.fn()
}))

vi.mock('../../../service/questionAccessors', () => ({
  readQuestionValue: mocks.readQuestionValue
}))

import './StarterView'

type StarterViewElement = HTMLElement & {
  questionaire: QuestionaireContext
  updateComplete: Promise<unknown>
}

describe('questionnaire take starter view', () => {
  beforeEach(() => {
    mocks.readQuestionValue.mockImplementation((_store: LiveStore, _subject: unknown, field: string) => (
      field === 'title' ? 'Quiz title' : 'Read these instructions first.'
    ))
  })

  it('shows instructions before allowing the quiz to start', async () => {
    const load = vi.fn(async () => {})
    const element = document.createElement('questionaire-pane-take-starter-view') as StarterViewElement
    element.questionaire = {
      store: { fetcher: { load } } as unknown as LiveStore,
      subject: sym('https://pod.example/quiz/published/v1/index.ttl#this'),
      acl: null
    }
    document.body.append(element)

    await new Promise(resolve => setTimeout(resolve, 0))
    await element.updateComplete

    expect(load).toHaveBeenCalledWith(element.questionaire.subject?.doc())
    expect(element.shadowRoot?.querySelector('.questionaire-pane-take-starter-view-description')?.textContent)
      .toContain('Read these instructions first.')
    expect(element.shadowRoot?.querySelector<HTMLButtonElement>('.questionaire-pane-take-starter-view-start')?.disabled)
      .toBe(false)
    element.remove()
  })
})
