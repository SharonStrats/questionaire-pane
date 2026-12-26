// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import StudyPlannerPrintDialog from './StudyPlannerPrintDialog'

afterEach(() => {
  document.body.replaceChildren()
})

describe('Study Planner print dialog', () => {
  it('previews selected days in chronological order with task completion', async () => {
    const dialog = new StudyPlannerPrintDialog()
    dialog.days = [
      {
        date: '2026-12-26',
        tasks: [
          { text: 'Read a chapter', completed: true },
          { text: 'Write a paragraph', completed: false }
        ]
      },
      {
        date: '2026-12-27',
        tasks: []
      }
    ]
    document.body.append(dialog)
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    const days = root.querySelectorAll('.study-planner-print-day')
    expect(days).toHaveLength(2)
    expect(days[0]?.textContent).toContain('Saturday, December 26, 2026')
    expect(days[0]?.textContent).toContain('Read a chapter')
    expect(days[0]?.textContent).toContain('Write a paragraph')
    expect(days[0]?.querySelector('.study-planner-print-task--complete')).not.toBeNull()
    expect(days[1]?.textContent).toContain('Nothing planned for this day yet.')
  })

  it('provides download and print actions', async () => {
    const dialog = new StudyPlannerPrintDialog()
    dialog.days = [{ date: '2026-12-26', tasks: [] }]
    document.body.append(dialog)
    await dialog.updateComplete

    const buttons = dialog.shadowRoot!.querySelectorAll('solid-ui-dialog-footer solid-ui-button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]?.textContent).toContain('Download')
    expect(buttons[1]?.textContent).toContain('Print')
  })

  it('prints the task document instead of opening a popup', async () => {
    const dialog = new StudyPlannerPrintDialog()
    dialog.days = [{ date: '2026-12-26', tasks: [{ text: 'Read <chapter>', completed: false }] }]
    document.body.append(dialog)
    await dialog.updateComplete

    const frame = dialog.shadowRoot!.querySelector('iframe')!
    expect(frame.srcdoc).toContain('Read &lt;chapter&gt;')
    const print = vi.fn()
    const open = vi.spyOn(window, 'open')
    try {
      const button = dialog.shadowRoot!.querySelector<HTMLElement>('solid-ui-dialog-footer solid-ui-button[variant="primary"]')!
      Object.defineProperty(frame, 'contentDocument', { value: { readyState: 'loading' }, configurable: true })
      Object.defineProperty(frame, 'contentWindow', { value: { print }, configurable: true })
      button.click()
      await dialog.updateComplete
      expect(print).not.toHaveBeenCalled()
      expect(dialog.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain('not ready')

      Object.defineProperty(frame, 'contentDocument', {
        value: { readyState: 'complete', title: 'Study Planner tasks' }
      })
      button.click()
      await dialog.updateComplete
      expect(print).toHaveBeenCalledOnce()
      expect(open).not.toHaveBeenCalled()
      expect(dialog.shadowRoot!.querySelector('[role="alert"]')).toBeNull()
    } finally {
      open.mockRestore()
    }
  })
})
