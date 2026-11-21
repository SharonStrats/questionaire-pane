// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { sym } from 'rdflib'
import QuestionnaireAccessSelectionDialog from './QuestionnaireAccessSelectionDialog'

function entries (count: number) {
  return Array.from({ length: count }, (_, index) => ({
    subject: sym(`https://pod.example/questionnaires/quiz-${index}.ttl#this`),
    title: `Quiz ${index + 1}`,
    description: '',
    kind: 'quiz' as const,
    questionCount: index + 1,
    indexes: { public: true, private: false }
  }))
}

afterEach(() => document.body.replaceChildren())

describe('questionnaire access selection dialog', () => {
  it('selects individual entries and reports NamedNode subjects', async () => {
    const dialog = new QuestionnaireAccessSelectionDialog()
    dialog.publishedEntries = entries(2)
    const onManageAccess = vi.fn()
    dialog.onManageAccess = onManageAccess
    const event = vi.fn()
    dialog.addEventListener('questionaire-manage-access', event)
    document.body.append(dialog)
    await dialog.updateComplete

    const checkboxes = dialog.shadowRoot!.querySelectorAll<HTMLInputElement>('.entry input')
    checkboxes[1].click()
    await dialog.updateComplete
    dialog.shadowRoot!.querySelector<HTMLElement>('solid-ui-button[variant="primary"]')!.click()

    expect(onManageAccess).toHaveBeenCalledWith({
      subjects: [dialog.publishedEntries[1].subject],
      studyDeckUris: []
    })
    expect(event).toHaveBeenCalledTimes(1)
    expect(event.mock.calls[0][0].detail.subjects).toEqual([dialog.publishedEntries[1].subject])
  })

  it('selects and reports every published entry with Select all', async () => {
    const dialog = new QuestionnaireAccessSelectionDialog()
    dialog.publishedEntries = entries(3)
    const onManageAccess = vi.fn()
    dialog.onManageAccess = onManageAccess
    document.body.append(dialog)
    await dialog.updateComplete

    dialog.shadowRoot!.querySelector<HTMLInputElement>('.select-all input')!.click()
    await dialog.updateComplete
    expect(dialog.shadowRoot!.querySelector('.selection-summary')?.textContent).toContain('3 selected')
    dialog.shadowRoot!.querySelector<HTMLElement>('solid-ui-button[variant="primary"]')!.click()

    expect(onManageAccess).toHaveBeenCalledWith({
      subjects: dialog.publishedEntries.map(entry => entry.subject),
      studyDeckUris: []
    })
  })

  it('does not invoke access management without a selection', async () => {
    const dialog = new QuestionnaireAccessSelectionDialog()
    dialog.publishedEntries = entries(1)
    const onManageAccess = vi.fn()
    dialog.onManageAccess = onManageAccess
    document.body.append(dialog)
    await dialog.updateComplete

    dialog.shadowRoot!.querySelector<HTMLElement>('solid-ui-button[variant="primary"]')!.click()
    expect(onManageAccess).not.toHaveBeenCalled()
  })

  it('keeps the same dialog selection when switching to study cards', async () => {
    const dialog = new QuestionnaireAccessSelectionDialog()
    dialog.publishedEntries = entries(1)
    dialog.studyDecks = [{ uri: 'https://pod.example/study-cards/biology', title: 'Biology', cardCount: 8 }]
    const onManageAccess = vi.fn()
    dialog.onManageAccess = onManageAccess
    document.body.append(dialog)
    await dialog.updateComplete

    dialog.shadowRoot!.querySelector<HTMLInputElement>('.entry input')!.click()
    await dialog.updateComplete
    dialog.shadowRoot!.querySelector<HTMLButtonElement>('.tab:nth-child(3)')!.click()
    await dialog.updateComplete

    expect(dialog.shadowRoot!.querySelector('.selection-summary')?.textContent).toContain('1 selected')
    expect(dialog.shadowRoot!.querySelector('.entries')?.textContent).toContain('Biology')
    expect(dialog.shadowRoot!.querySelector<HTMLElement>('solid-ui-button[variant="primary"]')?.hasAttribute('disabled')).toBe(false)
  })

  it('shows an empty study-card tab in the same list without clearing selections', async () => {
    const dialog = new QuestionnaireAccessSelectionDialog()
    dialog.publishedEntries = entries(1)
    document.body.append(dialog)
    await dialog.updateComplete

    const root = dialog.shadowRoot!
    const list = root.querySelector('.entries')!
    const selectAll = root.querySelector<HTMLInputElement>('.select-all input')!
    selectAll.click()
    await dialog.updateComplete

    const tabs = root.querySelectorAll<HTMLButtonElement>('.tab')
    tabs[2].click()
    await dialog.updateComplete

    expect(root.querySelector('.entries')).toBe(list)
    expect(list.querySelector('[role="status"]')?.textContent).toContain('No items')
    expect(selectAll.disabled).toBe(true)
    expect(root.querySelector('.selection-summary')?.textContent).toContain('1 selected')

    tabs[1].click()
    await dialog.updateComplete
    expect(selectAll.disabled).toBe(false)
    expect(list.querySelector<HTMLInputElement>('.entry input')?.checked).toBe(true)
  })
})
