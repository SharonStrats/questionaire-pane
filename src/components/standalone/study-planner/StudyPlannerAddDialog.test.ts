// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sym } from 'rdflib'
import StudyPlannerAddDialog from './StudyPlannerAddDialog'
import { loadStudyTracker, saveStudyTracker } from '../../../service/studyTrackerPersistence'

vi.mock('../../../service/studyTrackerPersistence', () => ({
  loadStudyTracker: vi.fn().mockResolvedValue({
    document: { uri: 'https://pod.example/questionaire/study-tracker/index.ttl' },
    tasks: []
  }),
  saveStudyTracker: vi.fn().mockResolvedValue({
    document: { uri: 'https://pod.example/questionaire/study-tracker/index.ttl' },
    tasks: []
  })
}))

afterEach(() => {
  document.body.replaceChildren()
  vi.clearAllMocks()
})

describe('questionnaire tracker add dialog', () => {
  it('adds a named study task with subject and planner-only reminder time', async () => {
    const dialog = new StudyPlannerAddDialog()
    dialog.taskMode = true
    dialog.store = {} as never
    dialog.user = sym('https://pod.example/profile/card#me')
    document.body.append(dialog)
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    const taskName = root.querySelector<HTMLInputElement>('#study-planner-task-name')!
    taskName.value = 'Review my science cards'
    taskName.dispatchEvent(new Event('input', { bubbles: true }))
    const subject = root.querySelector<HTMLInputElement>('#study-planner-task-subject')!
    subject.value = 'Science'
    subject.dispatchEvent(new Event('input', { bubbles: true }))
    const date = root.querySelector<HTMLInputElement>('#study-planner-task-date')!
    date.value = '2026-12-26'
    date.dispatchEvent(new Event('change', { bubbles: true }))
    const reminder = root.querySelector<HTMLInputElement>('#study-planner-task-reminder')!
    reminder.value = '09:00'
    reminder.dispatchEvent(new Event('change', { bubbles: true }))
    root.querySelector<HTMLElement>('solid-ui-dialog-footer solid-ui-button[variant="primary"]')!.click()
    await vi.waitFor(() => expect(saveStudyTracker).toHaveBeenCalled())

    expect(vi.mocked(saveStudyTracker).mock.calls[0][3]).toEqual([
      expect.objectContaining({
        date: '2026-12-26',
        text: 'Review my science cards',
        subject: 'Science',
        reminderTime: '09:00',
        completed: false
      })
    ])
  })

  it('adds the selected quiz to the chosen day', async () => {
    const dialog = new StudyPlannerAddDialog()
    dialog.entry = {
      subject: sym('https://pod.example/quizzes/quiz.ttl#this'),
      title: 'Vocabulary review',
      description: '',
      kind: 'quiz',
      questionCount: 5,
      indexes: { public: false, private: true }
    }
    dialog.store = {} as never
    dialog.user = sym('https://pod.example/profile/card#me')
    document.body.append(dialog)
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    const date = root.querySelector<HTMLInputElement>('#study-planner-quiz-date')!
    date.value = '2026-12-20'
    date.dispatchEvent(new Event('change', { bubbles: true }))
    root.querySelector<HTMLElement>('solid-ui-dialog-footer solid-ui-button[variant="primary"]')!.click()
    await vi.waitFor(() => expect(saveStudyTracker).toHaveBeenCalled())

    const tasks = vi.mocked(saveStudyTracker).mock.calls[0][3]
    expect(tasks).toEqual([expect.objectContaining({
      date: '2026-12-20',
      text: 'Complete quiz: Vocabulary review',
      completed: false,
      resource: expect.objectContaining({ uri: 'https://pod.example/quizzes/quiz.ttl#this' })
    })])
    expect(loadStudyTracker).toHaveBeenCalled()
  })

  it('prefills quiz task details and defaults assignment to me', async () => {
    const dialog = new StudyPlannerAddDialog()
    dialog.entry = {
      subject: sym('https://pod.example/quizzes/quiz.ttl#this'),
      title: 'Vocabulary review',
      description: '',
      kind: 'quiz',
      questionCount: 5,
      indexes: { public: false, private: true }
    }
    dialog.store = {} as never
    dialog.user = sym('https://pod.example/profile/card#me')
    document.body.append(dialog)
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    expect(root.querySelector<HTMLInputElement>('#study-planner-task-name')?.value).toBe('Vocabulary review')
    expect(root.querySelector<HTMLInputElement>('#study-planner-task-subject')).not.toBeNull()
  })

  it('assigns an English activity with a human-readable title and relation', async () => {
    const dialog = new StudyPlannerAddDialog()
    dialog.activityLabel = 'English paragraph'
    dialog.activityTitle = 'Explain how the setting affects the character.'
    dialog.activityResource = sym('https://pod.example/questionaire/english-practice/drafts/paragraph-setting.ttl')
    dialog.store = {} as never
    dialog.user = sym('https://pod.example/profile/card#me')
    document.body.append(dialog)
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    const date = root.querySelector<HTMLInputElement>('#study-planner-quiz-date')!
    date.value = '2026-12-21'
    date.dispatchEvent(new Event('change', { bubbles: true }))
    root.querySelector<HTMLElement>('solid-ui-dialog-footer solid-ui-button[variant="primary"]')!.click()
    await vi.waitFor(() => expect(saveStudyTracker).toHaveBeenCalled())

    expect(vi.mocked(saveStudyTracker).mock.calls[0][3]).toEqual([expect.objectContaining({
      date: '2026-12-21',
      text: 'Complete English paragraph: Explain how the setting affects the character.',
      resource: expect.objectContaining({ uri: 'https://pod.example/questionaire/english-practice/drafts/paragraph-setting.ttl' })
    })])
  })
})
