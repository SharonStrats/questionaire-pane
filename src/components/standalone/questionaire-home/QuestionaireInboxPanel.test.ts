// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { sym } from 'rdflib'
import QuestionaireInboxPanel from './QuestionaireInboxPanel'
import type { InboxItem } from './inboxTypes'

afterEach(() => { document.body.replaceChildren() })

const item: InboxItem = {
  key: 'quiz:one',
  kind: 'quiz',
  created: '2026-01-01T00:00:00Z',
  title: 'Biology quiz',
  detail: 'Five questions',
  description: 'Shared quiz',
  notificationUri: sym('https://pod.example/inbox/one').value,
  read: false,
  action: () => {},
  listAction: () => {},
  actionLabel: 'Add quiz to My quizzes',
  actionIcon: 'list-plus'
}

describe('questionnaire inbox panel', () => {
  it('renders only the newest three unread items', async () => {
    const element = new QuestionaireInboxPanel()
    element.items = [item, { ...item, key: 'quiz:two', title: 'Second quiz' },
      { ...item, key: 'quiz:three', title: 'Third quiz' },
      { ...item, key: 'quiz:four', title: 'Fourth quiz' }]
    document.body.append(element)
    await element.updateComplete

    expect(element.querySelectorAll('.questionaire-home-inbox-row')).toHaveLength(3)
    expect(element.textContent).not.toContain('Fourth quiz')
  })

  it('dispatches close and full-inbox events', async () => {
    const element = new QuestionaireInboxPanel()
    element.items = [item]
    document.body.append(element)
    await element.updateComplete
    const events: string[] = []
    element.addEventListener('questionaire-home-close-inbox', () => events.push('close'))
    element.addEventListener('questionaire-home-open-full-inbox', () => events.push('full'))

    element.querySelector<HTMLButtonElement>('.questionaire-home-inbox-full')!.click()

    expect(events).toEqual(['close', 'full'])
  })
})
