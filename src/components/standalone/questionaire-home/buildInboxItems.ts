import type { ChatInboxNotification } from '../../../service/chatNotifications'
import type { StudyTaskAssignment } from '../../../service/studyTaskNotifications'
import type {
  QuestionnaireAccessRequestNotification,
  SharedQuestionnaireEntry,
  SharedStudyDeckEntry
} from '../../../standalone/library'
import type { WorkspaceDocument } from '../../../service/workspaceDocuments'
import type { InboxItem } from './inboxTypes'

type DispatchAction = (name: string, detail?: unknown) => void

type BuildInboxItemsOptions = {
  chatInboxNotifications: ChatInboxNotification[]
  entries: SharedQuestionnaireEntry[]
  sharedStudyDecks: SharedStudyDeckEntry[]
  sharedDocuments?: WorkspaceDocument[]
  accessRequestNotifications: QuestionnaireAccessRequestNotification[]
  studyTaskNotifications?: StudyTaskAssignment[]
  dispatchAction: DispatchAction
}

export function buildInboxItems ({
  chatInboxNotifications,
  entries,
  sharedStudyDecks,
  sharedDocuments = [],
  accessRequestNotifications,
  studyTaskNotifications = [],
  dispatchAction
}: BuildInboxItemsOptions): InboxItem[] {
  const items: InboxItem[] = [
    ...chatInboxNotifications.map(notification => ({
      key: `chat:${notification.notificationId}`,
      kind: 'message' as const,
      created: notification.created,
      title: notification.message,
      detail: notification.sender,
      description: 'New chat message',
      notificationUri: notification.uri,
      read: notification.read,
      action: () => dispatchAction('questionaire-home-open-chat-invitation', notification),
      listAction: () => dispatchAction('questionaire-home-open-chat-invitation', notification),
      actionLabel: 'Open chat',
      actionIcon: 'mail-open' as const
    })),
    ...entries.filter(entry => entry.notification).map(entry => ({
      key: `share:${entry.notificationId ?? entry.notification!.uri}`,
      kind: 'quiz' as const,
      created: entry.created ?? '',
      title: entry.title,
      detail: entry.unavailableReason ?? (entry.description || 'Someone shared a quiz with you.'),
      description: entry.unavailableReason ? 'Unavailable share' : 'Shared quiz',
      notificationUri: entry.notification!.uri,
      read: entry.read ?? false,
      unavailableReason: entry.unavailableReason,
      entry,
      action: () => {
        if (!entry.unavailableReason) dispatchAction('questionaire-home-open', entry.subject)
      },
      listAction: () => {
        if (entry.stored) {
          if (!entry.unavailableReason) dispatchAction('questionaire-home-open', entry.subject)
        } else if (!entry.unavailableReason) {
          dispatchAction('questionaire-home-store', entry)
        }
      },
      actionLabel: entry.stored ? 'Open quiz' : 'Add quiz to My quizzes',
      actionIcon: entry.stored ? 'mail-open' as const : 'list-plus' as const
    })),
    ...sharedStudyDecks.filter(entry => entry.notification).map(deck => ({
      key: `study-deck:${deck.notificationId ?? deck.notification.uri}`,
      kind: 'study-deck' as const,
      created: deck.created ?? '',
      title: deck.title,
      detail: deck.unavailableReason ?? `${deck.cardCount} cards · Shared by ${deck.sharedBy.label}`,
      description: deck.unavailableReason ? 'Unavailable share' : 'Shared study cards',
      notificationUri: deck.notification.uri,
      read: deck.read ?? false,
      unavailableReason: deck.unavailableReason,
      deck,
      action: () => {
        if (!deck.unavailableReason) dispatchAction('questionaire-home-open-study-deck', deck.uri)
      },
      listAction: () => {
        if (deck.stored) {
          if (!deck.unavailableReason) dispatchAction('questionaire-home-open-study-deck', deck.uri)
        } else if (!deck.unavailableReason) {
          dispatchAction('questionaire-home-store-study-deck', deck)
        }
      },
      actionLabel: deck.stored ? 'Open study cards' : 'Save study cards',
      actionIcon: deck.stored ? 'mail-open' as const : 'list-plus' as const
    })),
    ...sharedDocuments.filter(document => document.notification).map(document => ({
      key: `document:${document.notification!.uri}`,
      kind: 'document' as const,
      created: '',
      title: document.title,
      detail: 'Someone shared a document with you.',
      description: 'Shared document',
      notificationUri: document.notification!.uri,
      read: false,
      document,
      action: () => dispatchAction('questionaire-home-open', document.resource),
      listAction: () => dispatchAction('questionaire-home-store-document', document),
      actionLabel: 'Add document to My Documents',
      actionIcon: 'list-plus' as const
    })),
    ...accessRequestNotifications.map(notification => ({
      key: `access-request:${notification.notificationId}`,
      kind: 'access-request' as const,
      created: notification.created,
      title: `${notification.resourceLabel} access request`,
      detail: notification.requesterWebId,
      description: notification.resourceLabel,
      notificationUri: notification.uri,
      read: notification.read,
      action: () => dispatchAction('questionaire-home-copy-webid', notification.requesterWebId),
      listAction: () => dispatchAction('questionaire-home-copy-webid', notification.requesterWebId),
      actionLabel: 'Copy WebID',
      actionIcon: 'clipboard-plus' as const
    })),
    ...studyTaskNotifications.map(notification => ({
      key: `study-task:${notification.notificationId}`,
      kind: 'study-task' as const,
      created: notification.created,
      title: notification.title,
      detail: notification.subject ? `${notification.subject} · Due ${notification.date}` : `Due ${notification.date}`,
      description: 'Study task assignment',
      notificationUri: notification.uri,
      read: notification.read,
      studyTask: notification,
      action: () => dispatchAction(notification.kind === 'study-module'
        ? 'questionaire-home-store-study-module'
        : 'questionaire-home-open-study-task', notification),
      listAction: () => dispatchAction(notification.kind === 'study-module'
        ? 'questionaire-home-store-study-module'
        : 'questionaire-home-open-study-task', notification),
      actionLabel: notification.kind === 'study-module' ? 'Add module to My Study Modules' : 'Open activity',
      actionIcon: 'list-plus' as const
    }))
  ]
  items.sort((left, right) => {
    const leftTime = Date.parse(left.created)
    const rightTime = Date.parse(right.created)
    if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) return rightTime - leftTime
    if (Number.isFinite(rightTime)) return 1
    if (Number.isFinite(leftTime)) return -1
    return right.created.localeCompare(left.created)
  })
  return items
}
