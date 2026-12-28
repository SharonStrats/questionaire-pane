import type { ChatInboxNotification } from '../../../service/chatNotifications'
import type { StudyTaskAssignment } from '../../../service/studyTaskNotifications'
import type {
  QuestionnaireAccessRequestNotification,
  SharedQuestionnaireEntry,
  SharedStudyDeckEntry
} from '../../../standalone/library'

export type InboxCountSources = {
  chatInboxNotifications: ChatInboxNotification[]
  sharedEntries: SharedQuestionnaireEntry[]
  sharedStudyDecks: SharedStudyDeckEntry[]
  accessRequestNotifications: QuestionnaireAccessRequestNotification[]
  studyTaskNotifications?: StudyTaskAssignment[]
}

export type InboxCounts = {
  messageTotal: number
  unreadTotal: number
}

export function getInboxCounts ({
  chatInboxNotifications,
  sharedEntries,
  sharedStudyDecks,
  accessRequestNotifications
  , studyTaskNotifications = []
}: InboxCountSources): InboxCounts {
  return {
    messageTotal: chatInboxNotifications.length,
    unreadTotal:
      chatInboxNotifications.filter(notification => !notification.read).length +
      sharedEntries.filter(entry => entry.notification && !entry.stored && !entry.read).length +
      sharedStudyDecks.filter(entry => !entry.stored && !entry.read).length +
      accessRequestNotifications.filter(notification => !notification.read).length
      + studyTaskNotifications.filter(notification => !notification.read).length
  }
}
