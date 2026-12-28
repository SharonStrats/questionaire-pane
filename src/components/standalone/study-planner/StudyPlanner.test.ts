// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import StudyPlanner from './StudyPlanner'
import { sym } from 'rdflib'
import { loadStudyTracker, saveStudyTracker, type StudyTrackerData } from '../../../service/studyTrackerPersistence'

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
  vi.clearAllMocks()
})

describe('Study Planner', () => {
  const dateForOffset = (offset: number): string => {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }

  const mountWithTask = async (): Promise<StudyPlanner> => {
    const tracker = new StudyPlanner()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete
    const input = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!.querySelector<HTMLInputElement>('#study-planner-task')!
    input.value = 'Review vocabulary'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }))
    await tracker.updateComplete
    return tracker
  }

  it('adds and completes a task for the selected day', async () => {
    const tracker = new StudyPlanner()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    const dailyElement = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!
    const daily = dailyElement.shadowRoot!
    const input = daily.querySelector<HTMLInputElement>('#study-planner-task')!
    input.value = 'Review vocabulary'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    daily.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }))
    await tracker.updateComplete

    expect(daily.textContent).toContain('Review vocabulary')
    const checkbox = daily.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    checkbox.checked = true
    checkbox.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete

    expect(daily.querySelector('.task')?.className).toContain('task--complete')
    const calls = vi.mocked(saveStudyTracker).mock.calls
    expect(calls[calls.length - 1]?.[3]).toEqual([
      expect.objectContaining({ text: 'Review vocabulary', completed: true, date: expect.any(String) })
    ])
  })

  it('shows the shared spinner while tracker data is loading', async () => {
    let resolveLoad!: (data: StudyTrackerData) => void
    const pendingLoad = new Promise<StudyTrackerData>(resolve => {
      resolveLoad = resolve
    })
    vi.mocked(loadStudyTracker).mockReturnValue(pendingLoad)

    const tracker = new StudyPlanner()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete

    expect(tracker.shadowRoot!.querySelector('[role="status"]')?.textContent).toContain('Loading your Study Planner')
    expect(tracker.shadowRoot!.querySelector('solid-ui-spinner')).not.toBeNull()

    resolveLoad({ document: sym(trackerTestData.document.uri), tasks: [] })
    await pendingLoad
    await tracker.updateComplete
    expect(tracker.shadowRoot!.querySelector('solid-ui-spinner')).toBeNull()
  })

  it('renders the weekly selector and supports selecting multiple days', async () => {
    const tracker = new StudyPlanner()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    const week = tracker.shadowRoot!.querySelector<HTMLElement & { selectedDates: string[] }>('study-planner-week')!
    expect(week.shadowRoot!.textContent).toContain('This week')
    const days = week.shadowRoot!.querySelectorAll<HTMLButtonElement>('.day')
    expect(days).toHaveLength(7)
    days[1]!.click()
    await tracker.updateComplete
    expect(week.selectedDates).toHaveLength(2)
  })

  it('renders selected days chronologically in the daily plan', async () => {
    const tracker = new StudyPlanner()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    const week = tracker.shadowRoot!.querySelector<HTMLElement>('study-planner-week')!
    const days = week.shadowRoot!.querySelectorAll<HTMLButtonElement>('.day')
    const dates = Array.from(days).map(day => {
      const number = day.querySelector('strong')?.textContent
      return number
    })
    days[1]!.click()
    await tracker.updateComplete
    const updatedDays = tracker.shadowRoot!.querySelector('study-planner-week')!.shadowRoot!.querySelectorAll<HTMLButtonElement>('.day')
    updatedDays[4]!.click()
    await tracker.updateComplete
    await tracker.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<void> }>('study-planner-daily-plan')!.updateComplete

    const selectedCards = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!.querySelectorAll<HTMLElement>('.selected-day-card')
    expect(selectedCards).toHaveLength(3)
    expect(Array.from(selectedCards).map(card => card.dataset.date)).toEqual(
      [...Array.from(selectedCards).map(card => card.dataset.date)].sort()
    )
    expect(dates).toHaveLength(7)
  })

  it('keeps tasks separate for different days', async () => {
    const tracker = new StudyPlanner()
    tracker.user = sym('https://pod.example/profile/card#me')
    tracker.store = {} as never
    document.body.append(tracker)
    await tracker.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete
    const dailyElement = tracker.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<void> }>('study-planner-daily-plan')!
    const daily = dailyElement.shadowRoot!
    const input = daily.querySelector<HTMLInputElement>('#study-planner-task')!
    input.value = 'Read'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    daily.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }))
    await tracker.updateComplete

    const date = daily.querySelector<HTMLInputElement>('#study-planner-date')!
    date.value = dateForOffset(1)
    date.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete
    await dailyElement.updateComplete

    expect(daily.textContent).toContain('Add your first study task for this day.')
    expect(daily.querySelector('#study-planner-list-heading')?.textContent).toBe('Tomorrow’s list')

    date.value = dateForOffset(-1)
    date.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete
    await dailyElement.updateComplete
    expect(daily.querySelector('#study-planner-list-heading')?.textContent).toBe('Yesterday’s list')
  })

  it('enters task editing and saves with the explicit save action', async () => {
    const tracker = await mountWithTask()
    const daily = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!
    daily.querySelector<HTMLButtonElement>('.task-text')!.click()
    await tracker.updateComplete

    const input = daily.querySelector<HTMLInputElement>('.task-edit')!
    expect(input.getAttribute('aria-label')).toBe('Edit Review vocabulary')
    input.value = 'Review grammar'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    daily.querySelector<HTMLButtonElement>('button[aria-label="Save task"]')!.click()
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    expect(daily.textContent).toContain('Review grammar')
    expect(daily.querySelector('.task-edit')).toBeNull()
    const calls = vi.mocked(saveStudyTracker).mock.calls
    expect(calls[calls.length - 1]?.[3]).toEqual([
      expect.objectContaining({ text: 'Review grammar' })
    ])
  })

  it('saves edited task text with Enter and cancels with Escape', async () => {
    const tracker = await mountWithTask()
    const daily = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!
    daily.querySelector<HTMLButtonElement>('.task-text')!.click()
    await tracker.updateComplete
    const input = daily.querySelector<HTMLInputElement>('.task-edit')!
    input.value = 'Updated task'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete
    expect(daily.textContent).toContain('Updated task')

    daily.querySelector<HTMLButtonElement>('.task-text')!.click()
    await tracker.updateComplete
    const cancelInput = daily.querySelector<HTMLInputElement>('.task-edit')!
    cancelInput.value = 'Discarded task'
    cancelInput.dispatchEvent(new Event('input', { bubbles: true }))
    cancelInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await tracker.updateComplete
    expect(daily.textContent).toContain('Updated task')
    expect(daily.textContent).not.toContain('Discarded task')
  })

  it('moves a task to a new due date and updates both tracker views', async () => {
    const tracker = await mountWithTask()
    const callsBeforeMove = vi.mocked(saveStudyTracker).mock.calls
    const original = callsBeforeMove[callsBeforeMove.length - 1]?.[3][0]
    const destination = dateForOffset(2)

    const daily = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!
    daily.querySelector<HTMLButtonElement>('.task-text')!.click()
    await tracker.updateComplete
    const dueDate = daily.querySelector<HTMLInputElement>('[aria-label="Due date for Review vocabulary"]')!
    dueDate.value = destination
    dueDate.dispatchEvent(new Event('change', { bubbles: true }))
    daily.querySelector<HTMLButtonElement>('button[aria-label="Save task"]')!.click()
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    const callsAfterMove = vi.mocked(saveStudyTracker).mock.calls
    const moved = callsAfterMove[callsAfterMove.length - 1]?.[3][0]
    expect(moved).toEqual(expect.objectContaining({
      id: original?.id,
      text: 'Review vocabulary',
      date: destination,
      completed: false
    }))

    const dailyDate = daily.querySelector<HTMLInputElement>('#study-planner-date')!
    dailyDate.value = destination
    dailyDate.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete
    expect(daily.textContent).toContain('Review vocabulary')

    tracker.shadowRoot!.querySelector<HTMLButtonElement>('#study-planner-progress-tab')!.click()
    await tracker.updateComplete
    const progress = tracker.shadowRoot!.querySelector('study-planner-progress')!.shadowRoot!
    const rangeEnd = progress.querySelector<HTMLInputElement>('#study-planner-range-end')!
    rangeEnd.value = destination
    rangeEnd.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete
    expect(progress.textContent).toContain('Review vocabulary')
  })

  it('drags a task to another day in the progress view', async () => {
    const tracker = await mountWithTask()
    const destination = dateForOffset(1)
    tracker.shadowRoot!.querySelector<HTMLButtonElement>('#study-planner-progress-tab')!.click()
    await tracker.updateComplete
    const progress = tracker.shadowRoot!.querySelector('study-planner-progress')!.shadowRoot!
    const rangeEnd = progress.querySelector<HTMLInputElement>('#study-planner-range-end')!
    rangeEnd.value = destination
    rangeEnd.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete

    const cardFor = (date: string) => Array.from(progress.querySelectorAll('.day-row'))
      .find(card => card.querySelector('strong')?.textContent === date)!
    const task = cardFor(dateForOffset(0)).querySelector<HTMLLIElement>('.progress-task')!
    expect(task.getAttribute('draggable')).toBe('true')

    task.dispatchEvent(new Event('dragstart', { bubbles: true }))
    const dragOver = new Event('dragover', { bubbles: true, cancelable: true })
    cardFor(destination).dispatchEvent(dragOver)
    expect(dragOver.defaultPrevented).toBe(true)
    await tracker.updateComplete
    expect(cardFor(destination).classList.contains('day-card--drop-target')).toBe(true)
    cardFor(destination).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    const calls = vi.mocked(saveStudyTracker).mock.calls
    expect(calls[calls.length - 1]?.[3]).toEqual([
      expect.objectContaining({ text: 'Review vocabulary', date: destination })
    ])
    expect(cardFor(destination).textContent).toContain('Review vocabulary')
    expect(cardFor(dateForOffset(0)).textContent).not.toContain('Review vocabulary')
    expect(cardFor(destination).classList.contains('day-card--drop-target')).toBe(false)
  })

  it('rejects an invalid due date and can cancel the date edit', async () => {
    const tracker = await mountWithTask()
    const daily = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!
    daily.querySelector<HTMLButtonElement>('.task-text')!.click()
    await tracker.updateComplete
    const dueDate = daily.querySelector<HTMLInputElement>('[aria-label="Due date for Review vocabulary"]')!
    dueDate.value = 'not-a-date'
    dueDate.dispatchEvent(new Event('change', { bubbles: true }))
    const saveCalls = vi.mocked(saveStudyTracker).mock.calls.length
    daily.querySelector<HTMLButtonElement>('button[aria-label="Save task"]')!.click()
    await tracker.updateComplete

    expect(vi.mocked(saveStudyTracker).mock.calls).toHaveLength(saveCalls)
    expect(tracker.shadowRoot!.querySelector('[role="status"]')?.textContent).toContain('valid due date')
    daily.querySelector<HTMLButtonElement>('button[aria-label="Cancel editing task"]')!.click()
    await tracker.updateComplete
    expect(daily.textContent).toContain('Review vocabulary')
    expect(daily.querySelector('[aria-label="Due date for Review vocabulary"]')).toBeNull()
  })

  it('keeps editing and reports a persistence failure', async () => {
    const tracker = await mountWithTask()
    const saveError = new Error('Pod is offline')
    vi.mocked(saveStudyTracker).mockRejectedValueOnce(saveError)

    const daily = tracker.shadowRoot!.querySelector('study-planner-daily-plan')!.shadowRoot!
    daily.querySelector<HTMLButtonElement>('.task-text')!.click()
    await tracker.updateComplete
    const input = daily.querySelector<HTMLInputElement>('.task-edit')!
    input.value = 'Not saved'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    daily.querySelector<HTMLButtonElement>('button[aria-label="Save task"]')!.click()
    await new Promise(resolve => setTimeout(resolve, 0))
    await tracker.updateComplete

    expect(daily.querySelector('.task-edit')).not.toBeNull()
    expect(tracker.shadowRoot!.querySelector('[role="status"]')?.textContent).toContain('Pod is offline')
  })

  it('shows a five-day progress view and supports opening a day', async () => {
    const tracker = new StudyPlanner()
    document.body.append(tracker)
    await tracker.updateComplete

    tracker.shadowRoot!.querySelector<HTMLButtonElement>('#study-planner-progress-tab')!.click()
    await tracker.updateComplete

    const progress = tracker.shadowRoot!.querySelector('study-planner-progress')!.shadowRoot!
    expect(progress.querySelectorAll('.day-row')).toHaveLength(5)
    expect(progress.querySelector('.progress-summary')?.textContent).toContain('5 days')

    progress.querySelector<HTMLButtonElement>('.view-day')!.click()
    await tracker.updateComplete

    expect(tracker.shadowRoot!.querySelector<HTMLButtonElement>('#study-planner-daily-tab')?.getAttribute('aria-selected')).toBe('true')
  })

  it('renders every day in a selected date range', async () => {
    const tracker = new StudyPlanner()
    document.body.append(tracker)
    await tracker.updateComplete
    tracker.shadowRoot!.querySelector<HTMLButtonElement>('#study-planner-progress-tab')!.click()
    await tracker.updateComplete

    const progress = tracker.shadowRoot!.querySelector('study-planner-progress')!.shadowRoot!
    const start = progress.querySelector<HTMLInputElement>('#study-planner-range-start')!
    const end = progress.querySelector<HTMLInputElement>('#study-planner-range-end')!
    start.value = '2026-12-01'
    start.dispatchEvent(new Event('change', { bubbles: true }))
    end.value = '2026-12-07'
    end.dispatchEvent(new Event('change', { bubbles: true }))
    await tracker.updateComplete

    expect(progress.querySelectorAll('.day-row')).toHaveLength(7)
  })
})
