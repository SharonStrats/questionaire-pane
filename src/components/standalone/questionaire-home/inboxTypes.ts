import type { QuestionnaireAccessRequestNotification, SharedQuestionnaireEntry, SharedStudyDeckEntry } from '../../../standalone/library'
import type { StudyTaskAssignment } from '../../../service/studyTaskNotifications'
import type { WorkspaceDocument } from '../../../service/workspaceDocuments'

export type InboxItem = {
  key: string
  kind: 'message' | 'quiz' | 'document' | 'study-deck' | 'access-request' | 'study-task'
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
  document?: WorkspaceDocument
}

export type InboxDetailAction = {
  notificationUri: string
}

export type InboxAccessRequest = QuestionnaireAccessRequestNotification
