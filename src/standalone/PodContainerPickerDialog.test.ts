// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import PodContainerPickerDialog from './PodContainerPickerDialog'

afterEach(() => { document.body.replaceChildren() })

describe('PodContainerPickerDialog', () => {
  it('validates the name and submits the selected format only once while creation is pending', async () => {
    let finishCreation!: () => void
    const creation = new Promise<void>(resolve => { finishCreation = resolve })
    const onCreate = vi.fn(() => creation)
    const dialog = new PodContainerPickerDialog()
    dialog.store = { fetcher: { load: vi.fn().mockResolvedValue(undefined) }, each: () => [] } as never
    dialog.storageUrl = 'https://pod.example/Questionnaires/'
    dialog.format = 'survey'
    dialog.onCreate = onCreate
    document.body.append(dialog)
    await vi.waitFor(() => {
      expect(dialog.shadowRoot?.querySelector('.status')?.textContent).toContain('No folders')
    })

    const button = () => Array.from(dialog.shadowRoot!.querySelectorAll<HTMLElement>('solid-ui-button'))
      .find(element => element.textContent?.trim() === 'Create')!
    button().click()
    await dialog.updateComplete
    expect(dialog.shadowRoot?.querySelector('solid-ui-error-state')?.getAttribute('message')).toBe('Enter a name.')
    expect(onCreate).not.toHaveBeenCalled()

    const input = dialog.shadowRoot!.querySelector('input')!
    input.value = 'My Survey'
    button().click()
    button().click()
    await dialog.updateComplete
    expect(onCreate).toHaveBeenCalledOnce()
    expect(onCreate).toHaveBeenCalledWith('https://pod.example/Questionnaires/', 'My Survey', 'survey')
    expect(button().hasAttribute('disabled')).toBe(true)
    finishCreation()
    await creation
  })

  it('allows Study Modules to use the current folder without entering a second name', async () => {
    const onSelectLocation = vi.fn().mockResolvedValue(undefined)
    const dialog = new PodContainerPickerDialog()
    dialog.store = { fetcher: { load: vi.fn().mockResolvedValue(undefined) }, each: () => [] } as never
    dialog.storageUrl = 'https://pod.example/Questionnaires/'
    dialog.format = 'study-module'
    dialog.onSelectLocation = onSelectLocation
    document.body.append(dialog)
    await vi.waitFor(() => {
      expect(dialog.shadowRoot?.querySelector('.status')?.textContent).toContain('No folders')
    })

    const input = dialog.shadowRoot!.querySelector('input')!
    input.value = 'My Study Module'
    await (dialog as unknown as { create: () => Promise<void> }).create()

    expect(onSelectLocation).toHaveBeenCalledOnce()
    expect(onSelectLocation).toHaveBeenCalledWith('https://pod.example/Questionnaires/', 'My Study Module')
  })
})
