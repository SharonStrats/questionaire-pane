// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sym } from 'rdflib'
import QuestionaireHome from './QuestionaireHome'

const styleText = readFileSync(resolve(process.cwd(), 'src/components/standalone/questionaire-home/QuestionaireHome.styles.css'), 'utf8')

afterEach(() => { document.body.replaceChildren() })

function entries (count: number) {
  return Array.from({ length: count }, (_, index) => ({
    subject: sym(`https://pod.example/questionnaires/quiz-${index}.ttl`),
    title: `Quiz ${index + 1}`,
    description: '',
    kind: 'quiz' as const,
    questionCount: 3,
    indexes: { public: false, private: false }
  }))
}

describe('questionnaire home quiz list', () => {
  it('uses ghost Solid UI buttons for mobile header icon actions', async () => {
    const element = new QuestionaireHome()
    document.body.append(element)
    await element.updateComplete

    const iconButtons = element.shadowRoot!.querySelectorAll('solid-ui-button.questionaire-home-header-icon, solid-ui-button.questionaire-home-pod-button')
    expect(iconButtons).toHaveLength(4)
    expect(Array.from(iconButtons).every(button => button.getAttribute('variant') === 'ghost')).toBe(true)
    expect(styleText).toMatch(/\.questionaire-home-header-icon\s*\{[^}]*width:\s*42px;[^}]*height:\s*42px/s)
    expect(styleText).toMatch(/\.questionaire-home-pod-button\s*\{[^}]*width:\s*42px;[^}]*height:\s*42px/s)
  })

  it('shows all quizzes when See all is selected', async () => {
    const element = new QuestionaireHome()
    element.entries = entries(8)
    element.publishedEntries = element.entries
    document.body.append(element)
    await element.updateComplete

    expect(element.shadowRoot!.querySelectorAll('.questionaire-home-take-card')).toHaveLength(6)
    const seeAll = Array.from(element.shadowRoot!.querySelectorAll('button'))
      .find(button => button.textContent?.includes('See all'))
    expect(seeAll).toBeDefined()

    seeAll!.click()
    await element.updateComplete

    expect(element.shadowRoot!.querySelectorAll('.questionaire-home-take-card')).toHaveLength(8)
    expect(element.shadowRoot!.textContent).not.toContain('See all')
  })

  it('shows the Grade 9 access request when no quizzes are available', async () => {
    const element = new QuestionaireHome()
    document.body.append(element)
    await element.updateComplete
    Array.from(element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.questionaire-home-sidebar-item'))
      .find(button => button.textContent?.includes('My quizzes'))?.click()
    await element.updateComplete

    expect(element.shadowRoot!.textContent).toContain('Need access to Grade 9 Chemistry quizzes?')
    expect(element.shadowRoot!.querySelector('icon-lucide-user-round-check')).toBeTruthy()
    expect(element.shadowRoot!.querySelector('.questionaire-home-access-request button')?.textContent?.trim()).toBe('Request')
  })

  it('uses row actions to open chats and save quiz or study-card shares', async () => {
    const element = new QuestionaireHome()
    element.section = 'shared'
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat',
      conversationId: 'conversation-1',
      sender: 'Alice',
      created: '2026-01-01T00:00:00Z',
      message: 'Hello',
      notificationId: 'chat-1',
      read: false
    }]
    element.sharedEntries = [{
      ...entries(1)[0],
      notification: sym('https://pod.example/inbox/quiz'),
      notificationId: 'quiz-1',
      sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
      read: false,
      stored: false
    }]
    element.sharedStudyDecks = [{
      uri: 'https://pod.example/study-deck',
      title: 'Biology cards',
      cardCount: 12,
      notification: sym('https://pod.example/inbox/study-deck'),
      notificationId: 'deck-1',
      sharedBy: { uri: 'https://pod.example/profile#me', label: 'Alice' },
      read: false,
      stored: false
    }]
    document.body.append(element)
    await element.updateComplete

    const actions = element.shadowRoot!.querySelectorAll('.questionaire-home-inbox-item-action')
    expect(Array.from(actions).map(action => action.getAttribute('aria-label'))).toEqual([
      'Open chat',
      'Add quiz to My quizzes',
      'Save study cards'
    ])
    expect(element.shadowRoot!.querySelectorAll('icon-lucide-mail-open')).toHaveLength(1)
    expect(element.shadowRoot!.querySelectorAll('icon-lucide-list-plus')).toHaveLength(2)
  })

  it('shows sharing actions only for owned quizzes and study cards', async () => {
    const element = new QuestionaireHome()
    const ownedQuiz = entries(1)[0]
    element.entries = [ownedQuiz]
    element.publishedEntries = [ownedQuiz]
    element.studyDecks = [{
      uri: 'https://pod.example/study-decks/owned/index.ttl',
      title: 'Owned cards',
      cardCount: 4,
      completedCardCount: 0,
      owned: true
    }]
    document.body.append(element)
    await element.updateComplete

    expect(element.shadowRoot!.querySelector('[aria-label="Share Quiz 1"]')).toBeTruthy()
    expect(element.shadowRoot!.querySelector('[aria-label="Share Owned cards"]')).toBeTruthy()
  })

  it('uses the same text close control for the Inbox panel as Friends', async () => {
    const element = new QuestionaireHome()
    element.chatInboxNotifications = [{
      uri: 'https://pod.example/inbox/chat',
      conversationId: 'conversation-1',
      sender: 'https://pod.example/profile#alice',
      created: '2026-01-01T00:00:00Z',
      message: 'You have been invited to a chat.',
      notificationId: 'chat-1',
      read: false
    }]
    element.chatConversations = [{
      id: 'conversation-1',
      title: 'Study chat',
      creatorWebId: 'https://pod.example/profile#alice',
      participantWebIds: ['https://pod.example/profile#alice'],
      participantNames: ['Maya'],
      messages: [{
        id: 'message-1',
        senderWebId: 'https://pod.example/profile#alice',
        recipientWebId: 'https://pod.example/profile#sharon',
        senderName: 'Maya',
        content: 'Want to try Planet power together?',
        timestamp: 1
      }],
      updatedAt: 1
    }]
    document.body.append(element)
    await element.updateComplete

    const inboxButton = element.shadowRoot!.querySelector<HTMLElement>('solid-ui-button[aria-label="Open inbox"]')
    inboxButton!.click()
    await element.updateComplete

    const close = element.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Close inbox"]')
    expect(close?.textContent?.trim()).toBe('×')
    expect(element.shadowRoot!.textContent).toContain('Maya invited you to chat')
    expect(element.shadowRoot!.textContent).toContain('Want to try Planet power together?')
  })
})
