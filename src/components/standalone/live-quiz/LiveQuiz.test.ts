// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import type { LiveQuizState } from '../../../service/liveQuizClient'
import type { LiveQuizClientLike } from './LiveQuiz'
import type { LiveStore } from 'rdflib'
import { sym } from 'rdflib'
import { loadQuestionaireQuestionSummaries } from '../../../service/questionQueries'
import './LiveQuiz'

vi.mock('../../../service/questionQueries', () => ({
  loadQuestionaireQuestionSummaries: vi.fn(async () => [{
    title: 'First question',
    typeUri: 'https://example.test/types#multipleChoice',
    options: ['Correct answer'],
    correctOptions: ['Correct answer'],
    hint: 'Think carefully.'
  }])
}))

const state: LiveQuizState = {
  lobbyId: 'ABC123',
  quizUri: 'https://pod.example/quiz',
  questionCount: 4,
  currentQuestionIndex: null,
  status: 'waiting',
  hostPlayerId: 'host',
  players: [{ id: 'host', name: 'Alice', score: 0, answered: 0, connected: true }]
}

function clientFixture () {
  let stateListener: ((state: LiveQuizState) => void) | undefined
  const client: LiveQuizClientLike = {
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(),
    onState: vi.fn(listener => { stateListener = listener; return () => {} }),
    onError: vi.fn(() => () => {}),
    onChatMessage: vi.fn(() => () => {}),
    onGameCancelled: vi.fn(() => () => {}),
    sendChatMessage: vi.fn(),
    createGame: vi.fn(),
    joinGame: vi.fn(),
    startGame: vi.fn(),
    advanceQuestion: vi.fn(),
    submitAnswer: vi.fn(),
    finishGame: vi.fn(),
    cancelGame: vi.fn(),
    leaveGame: vi.fn()
  }
  return { client, emitState: (nextState: LiveQuizState = state) => stateListener?.(nextState) }
}

describe('questionnaire live quiz component', () => {
  it('creates a game and renders its lobby state', async () => {
    const fixture = clientFixture()
    const element = document.createElement('questionaire-live-quiz') as HTMLElement & {
      endpoint: string
      clientFactory: () => LiveQuizClientLike
      store: LiveStore
      updateComplete: Promise<void>
    }
    element.endpoint = 'https://game.example.test'
    element.clientFactory = () => fixture.client
    element.store = {} as LiveStore
    document.body.append(element)
    await element.updateComplete

    const root = element.shadowRoot!
    ;(root.querySelector('[name="name"]') as HTMLInputElement).value = 'Alice'
    ;(root.querySelector('[name="quizUri"]') as HTMLInputElement).value = 'https://pod.example/quiz'
    ;(root.querySelector('[name="questionCount"]') as HTMLInputElement).value = '4'
    root.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    await element.updateComplete

    expect(fixture.client.createGame).toHaveBeenCalledWith({
      name: 'Alice', quizUri: 'https://pod.example/quiz', questionCount: 4
    })
    fixture.emitState({
      ...state,
      status: 'playing',
      currentQuestionIndex: 0
    })
    await element.updateComplete
    expect(element.shadowRoot?.textContent).not.toContain('ABC123')
    expect(element.shadowRoot?.textContent).not.toContain('Realtime game endpoint')
    expect(element.shadowRoot?.textContent).toContain('Question 1 of 4')
    expect(loadQuestionaireQuestionSummaries).toHaveBeenCalledWith(
      element.store,
      expect.objectContaining({ uri: 'https://pod.example/quiz' })
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    await element.updateComplete
    expect(element.shadowRoot?.textContent).toContain('First question')
    expect(element.shadowRoot?.textContent).toContain('Record answer')
    expect(element.shadowRoot?.textContent).not.toContain('Think carefully.')
    ;(element.shadowRoot?.querySelector('.live-quiz-hint-toggle') as HTMLButtonElement).click()
    await element.updateComplete
    expect(element.shadowRoot?.textContent).toContain('Think carefully.')
    const option = element.shadowRoot?.querySelector('input[type="radio"]') as HTMLInputElement
    option.click()
    element.shadowRoot?.querySelector('.live-quiz-answer-form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await element.updateComplete
    expect(element.shadowRoot?.querySelector('fieldset')?.hasAttribute('disabled')).toBe(true)
    expect(element.shadowRoot?.textContent).toContain('Cancel game')
    element.remove()
  })

  it('shows validation errors and allows them to be cleared', async () => {
    const fixture = clientFixture()
    const element = document.createElement('questionaire-live-quiz') as HTMLElement & {
      clientFactory: () => LiveQuizClientLike
      updateComplete: Promise<void>
    }
    element.clientFactory = () => fixture.client
    document.body.append(element)
    await element.updateComplete
    element.shadowRoot?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    await element.updateComplete
    expect(element.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain('name')
    ;(element.shadowRoot?.querySelector('.live-quiz-tabs button:nth-child(2)') as HTMLButtonElement)
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    await element.updateComplete
    expect(element.shadowRoot?.querySelector('[role="alert"]')).toBeNull()
    element.remove()
  })

  it.each([
    { type: 'OrderingQuestion', values: { items: ['One', 'Two'] }, tag: 'questionaire-ordering-answer' },
    { type: 'MatchQuestion', values: { leftItems: ['One'], rightItems: ['Alpha'] }, tag: 'questionaire-matching-answer' }
  ])('uses the shared $type card and locks it after scoring', async ({ type, values, tag }) => {
    vi.mocked(loadQuestionaireQuestionSummaries).mockResolvedValueOnce([{
      question: sym('https://pod.example/quiz/question'),
      title: 'Question',
      typeUri: `https://example.test/types#${type}`,
      options: [],
      correctOptions: [],
      ...values
    }])
    const fixture = clientFixture()
    const element = document.createElement('questionaire-live-quiz') as HTMLElement & {
      endpoint: string
      clientFactory: () => LiveQuizClientLike
      store: LiveStore
      updateComplete: Promise<void>
    }
    element.endpoint = 'https://game.example.test'
    element.clientFactory = () => fixture.client
    element.store = {} as LiveStore
    document.body.append(element)
    await element.updateComplete
    const root = element.shadowRoot!
    ;(root.querySelector('[name="name"]') as HTMLInputElement).value = 'Alice'
    ;(root.querySelector('[name="quizUri"]') as HTMLInputElement).value = 'https://pod.example/quiz'
    ;(root.querySelector('[name="questionCount"]') as HTMLInputElement).value = '4'
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    fixture.emitState({ ...state, status: 'playing', currentQuestionIndex: 0 })
    await element.updateComplete
    const card = root.querySelector(tag) as HTMLElement & { updateComplete: Promise<unknown>, disabled: boolean }
    expect(card).toBeTruthy()
    await card.updateComplete
    if (type === 'MatchQuestion') {
      card.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-pane-take-question-match-definition')!.click()
      await card.updateComplete
      card.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-match-destination')!.click()
      await element.updateComplete
    }
    root.querySelector('.live-quiz-answer-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await element.updateComplete
    await card.updateComplete
    expect(fixture.client.submitAnswer).toHaveBeenCalledWith(0, 100)
    expect(card.disabled).toBe(true)
    expect(Array.from(card.shadowRoot!.querySelectorAll('button')).every(button => button.disabled)).toBe(true)
    element.remove()
  })
})
