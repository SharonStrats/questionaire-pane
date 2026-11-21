// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { sym, type LiveStore } from 'rdflib'
import OrderingAnswer from './OrderingAnswer'
import MatchingAnswer from './MatchingAnswer'
import TakeOrdering from '../take/ordering/Ordering'
import TakeMatch from '../take/match/Match'

vi.mock('../../service/questionAccessors', () => ({
  readQuestionValue: () => 'Question',
  readQuestionValues: (_store: unknown, _question: unknown, key: string) => ({
    item: ['One', 'Two'],
    leftItem: ['One'],
    rightItem: ['Alpha']
  }[key] ?? [])
}))

afterEach(() => {
  document.body.replaceChildren()
})

describe('shared answer cards', () => {
  it('moves ordering items and prevents interaction when locked', async () => {
    const card = new OrderingAnswer()
    card.answer = ['First', 'Second', 'Third']
    const changed = vi.fn((event: Event) => { card.answer = (event as CustomEvent<{ answer: string[] }>).detail.answer })
    card.addEventListener('questionaire-card-answer-changed', changed)
    document.body.append(card)
    await card.updateComplete

    card.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Move First"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await card.updateComplete
    expect(card.answer).toEqual(['Second', 'First', 'Third'])
    expect(changed).toHaveBeenCalledTimes(1)

    card.disabled = true
    await card.updateComplete
    card.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Move First"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('selects, assigns, replaces and clears a match without a long press', async () => {
    const card = new MatchingAnswer()
    card.leftItems = ['One', 'Two']
    card.rightItems = ['Alpha', 'Beta']
    card.answer = ['One|||', 'Two|||']
    card.addEventListener('questionaire-card-answer-changed', event => {
      card.answer = (event as CustomEvent<{ answer: string[] }>).detail.answer
    })
    document.body.append(card)
    await card.updateComplete

    const definition = card.shadowRoot!.querySelectorAll<HTMLButtonElement>('.questionaire-pane-take-question-match-definition')
    definition[0].click()
    await card.updateComplete
    expect(definition[0].getAttribute('aria-pressed')).toBe('true')
    card.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-match-destination')!.click()
    await card.updateComplete
    expect(card.answer).toEqual(['One|||Alpha', 'Two|||'])

    definition[1].click()
    await card.updateComplete
    card.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-match-destination')!.click()
    await card.updateComplete
    expect(card.answer[0]).toBe('One|||Beta')
    card.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Remove match for One"]')!.click()
    await card.updateComplete
    expect(card.answer[0]).toBe('One|||')

    card.disabled = true
    await card.updateComplete
    definition[0].click()
    expect(definition[0].getAttribute('aria-pressed')).toBe('false')
  })

  it('adapts shared ordering and matching answers to Take-mode events', async () => {
    const question = sym('https://pod.example/quiz/question')
    const context = { store: {} as LiveStore, subject: question, acl: null }
    const ordering = new TakeOrdering()
    ordering.questionaire = context
    ordering.question = question
    const orderChanged = vi.fn()
    ordering.addEventListener('questionaire-answer-changed', orderChanged)
    document.body.append(ordering)
    await ordering.updateComplete
    const orderCard = ordering.shadowRoot!.querySelector('questionaire-ordering-answer') as OrderingAnswer
    await orderCard.updateComplete
    expect(orderChanged).toHaveBeenCalledWith(expect.objectContaining({
      detail: { questionUri: question.uri, answer: ['Two', 'One'] }
    }))
    orderCard.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Move Two"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(orderChanged).toHaveBeenLastCalledWith(expect.objectContaining({
      detail: { questionUri: question.uri, answer: ['One', 'Two'] }
    }))

    const matching = new TakeMatch()
    matching.questionaire = context
    matching.question = question
    const matchChanged = vi.fn()
    matching.addEventListener('questionaire-answer-changed', matchChanged)
    document.body.append(matching)
    await matching.updateComplete
    const matchCard = matching.shadowRoot!.querySelector('questionaire-matching-answer') as MatchingAnswer
    await matchCard.updateComplete
    matchCard.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-pane-take-question-match-definition')!.click()
    await matchCard.updateComplete
    matchCard.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-match-destination')!.click()
    expect(matchChanged).toHaveBeenCalledWith(expect.objectContaining({
      detail: { questionUri: question.uri, answer: ['One|||Alpha'] }
    }))
  })
})
