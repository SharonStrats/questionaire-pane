import type { QuestionnaireAccessRequestNotification, SharedQuestionnaireEntry, SharedStudyDeckEntry } from '../../../standalone/library'
import type { StudyTaskAssignment } from '../../../service/studyTaskNotifications'

export type InboxItem = {
  key: string
  kind: 'message' | 'quiz' | 'study-deck' | 'access-request' | 'study-task'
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
  studyTask?: StudyTaskAssignment
}

export type InboxDetailAction = {
  notificationUri: string
}

export type InboxAccessRequest = QuestionnaireAccessRequestNotification
