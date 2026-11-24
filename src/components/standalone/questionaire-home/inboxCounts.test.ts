import { describe, expect, it } from 'vitest'
import { sym } from 'rdflib'
import type { SharedQuestionnaireEntry, SharedStudyDeckEntry } from '../../../standalone/library'
import { getInboxCounts } from './inboxCounts'

describe('getInboxCounts', () => {
  it('uses the same notification sources for message totals and unread counts', () => {
    const counts = getInboxCounts({
      chatInboxNotifications: [
        { uri: 'chat-1', conversationId: 'one', sender: 'alice', created: '', message: '', notificationId: 'one', read: false },
        { uri: 'chat-2', conversationId: 'two', sender: 'bob', created: '', message: '', notificationId: 'two', read: true }
      ],
      sharedEntries: [{
        subject: sym('https://pod.example/quiz-1'),
        title: 'Quiz',
        description: '',
        kind: 'quiz',
        questionCount: 1,
        indexes: { public: false, private: false },
        notification: sym('https://pod.example/share-1'),
        stored: false,
        read: false,
        sharedBy: { uri: 'alice', label: 'Alice' }
      } satisfies SharedQuestionnaireEntry],
      sharedStudyDecks: [{
        uri: 'deck-1',
        title: 'Deck',
        cardCount: 1,
        stored: false,
        read: true,
        notification: sym('https://pod.example/deck-share-1'),
        sharedBy: { uri: 'alice', label: 'Alice' }
      } satisfies SharedStudyDeckEntry],
      accessRequestNotifications: [{
        uri: 'access-1',
        requesterWebId: 'alice',
        resourceKey: 'quiz-1',
        resourceLabel: 'Quiz',
        notificationId: 'access-1',
        created: '',
        read: false
      }]
    })

    expect(counts).toEqual({ messageTotal: 2, unreadTotal: 3 })
  })
})
