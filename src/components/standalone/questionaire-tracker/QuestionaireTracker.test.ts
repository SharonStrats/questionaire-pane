// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import QuestionaireTracker from './QuestionaireTracker'
import { sym } from 'rdflib'
import { saveStudyTracker } from '../../../service/studyTrackerPersistence'

const trackerTestData = vi.hoisted(() => ({
  document: { uri: 'https://pod.example/questionaire/study-tracker/index.ttl' },
  tasks: []
}))

vi.mock('../../../service/studyTrackerPersistence', () => ({
  loadStudyTracker: vi.fn().mockResolvedValue(trackerTestData),
  saveStudyTracker: vi.fn(async (_store, _user, data, tasks) => ({ ...data, tasks }))
}))

afterEach(() => {
  localStorage.clear()
  document.body.replaceChildren()
})

describe('questionnaire tracker', () => {
  const dateForOffset = (offset: number): string => {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }

  it('adds and completes a task for the selected day', async () => {
    const tracker = new QuestionaireTracker()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    const input = tracker.shadowRoot!.querySelector<HTMLInputElement>('#tracker-task')!
    input.value = 'Review vocabulary'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    tracker.shadowRoot!.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }))
    await tracker.updateComplete

    expect(tracker.shadowRoot!.textContent).toContain('Review vocabulary')
    const checkbox = tracker.shadowRoot!.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    checkbox.checked = true
    checkbox.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete

    expect(tracker.shadowRoot!.querySelector('.tracker-task')?.className).toContain('tracker-task--complete')
    const calls = vi.mocked(saveStudyTracker).mock.calls
    expect(calls[calls.length - 1]?.[3]).toEqual([
      expect.objectContaining({ text: 'Review vocabulary', completed: true, date: expect.any(String) })
    ])
  })

  it('keeps tasks separate for different days', async () => {
    const tracker = new QuestionaireTracker()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete
    const input = tracker.shadowRoot!.querySelector<HTMLInputElement>('#tracker-task')!
    input.value = 'Read'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    tracker.shadowRoot!.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }))
    await tracker.updateComplete

    const date = tracker.shadowRoot!.querySelector<HTMLInputElement>('#tracker-date')!
    date.value = dateForOffset(1)
    date.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete

    expect(tracker.shadowRoot!.textContent).toContain('Add your first study task for this day.')
    expect(tracker.shadowRoot!.querySelector('#tracker-list-heading')?.textContent).toBe('Tomorrow’s list')

    date.value = dateForOffset(-1)
    date.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete
    expect(tracker.shadowRoot!.querySelector('#tracker-list-heading')?.textContent).toBe('Yesterday’s list')
  })

  it('shows a five-day progress view and supports opening a day', async () => {
    const tracker = new QuestionaireTracker()
    document.body.append(tracker)
    await tracker.updateComplete

    tracker.shadowRoot!.querySelector<HTMLButtonElement>('#tracker-progress-tab')!.click()
    await tracker.updateComplete

    expect(tracker.shadowRoot!.querySelectorAll('.tracker-day-card')).toHaveLength(5)
    expect(tracker.shadowRoot!.querySelector('.tracker-progress-summary')?.textContent).toContain('5 days')

    tracker.shadowRoot!.querySelector<HTMLButtonElement>('.tracker-view-day')!.click()
    await tracker.updateComplete

    expect(tracker.shadowRoot!.querySelector<HTMLButtonElement>('#tracker-daily-tab')?.getAttribute('aria-selected')).toBe('true')
  })

  it('renders every day in a selected date range', async () => {
    const tracker = new QuestionaireTracker()
    document.body.append(tracker)
    await tracker.updateComplete
    tracker.shadowRoot!.querySelector<HTMLButtonElement>('#tracker-progress-tab')!.click()
    await tracker.updateComplete

    const start = tracker.shadowRoot!.querySelector<HTMLInputElement>('#tracker-range-start')!
    const end = tracker.shadowRoot!.querySelector<HTMLInputElement>('#tracker-range-end')!
    start.value = '2026-12-01'
    start.dispatchEvent(new Event('change', { bubbles: true }))
    end.value = '2026-12-07'
    end.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete

    expect(tracker.shadowRoot!.querySelectorAll('.tracker-day-card')).toHaveLength(7)
  })
})
