// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sym } from 'rdflib'
import QuestionaireTrackerAddDialog from './QuestionaireTrackerAddDialog'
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
  it('adds the selected quiz to the chosen day', async () => {
    const dialog = new QuestionaireTrackerAddDialog()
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
    const date = root.querySelector<HTMLInputElement>('#tracker-quiz-date')!
    date.value = '2026-12-20'
    date.dispatchEvent(new Event('change', { bubbles: true }))
    root.querySelector<HTMLElement>('.tracker-dialog-actions solid-ui-button[variant="primary"]')!.click()
    await vi.waitFor(() => expect(saveStudyTracker).toHaveBeenCalled())

    const tasks = vi.mocked(saveStudyTracker).mock.calls[0][3]
    expect(tasks).toEqual([expect.objectContaining({
      date: '2026-12-20',
      text: 'Complete quiz: Vocabulary review',
      completed: false
    })])
    expect(loadStudyTracker).toHaveBeenCalled()
  })
})
