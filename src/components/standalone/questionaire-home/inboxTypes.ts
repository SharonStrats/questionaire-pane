import type { QuestionnaireAccessRequestNotification, SharedQuestionnaireEntry, SharedStudyDeckEntry } from '../../../standalone/library'

export type InboxItem = {
  key: string
  kind: 'message' | 'quiz' | 'study-deck' | 'access-request'
  created: string
  title: string
  detail: string
  description: string
  action: () => void
  listAction: () => void
  actionLabel: string
  actionIcon: 'mail-open' | 'list-plus' | 'clipboard-plus'
  notificationUri: string
  read: boolean
  unavailableReason?: string
  entry?: SharedQuestionnaireEntry
  deck?: SharedStudyDeckEntry
}

export type InboxDetailAction = {
  notificationUri: string
}

export type InboxAccessRequest = QuestionnaireAccessRequestNotification
