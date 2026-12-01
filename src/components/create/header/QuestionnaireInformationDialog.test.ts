// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, UpdateManager, graph, sym } from 'rdflib'
import QuestionnaireInformationDialog from './QuestionnaireInformationDialog'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('questionnaire information dialog', () => {
  it('keeps Save disabled after a load failure and offers a retry', async () => {
    const store = graph()
    const fetcher = new Fetcher(store)
    const liveStore = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    vi.spyOn(fetcher, 'load').mockRejectedValue(new Error('Access denied'))
    const dialog = new QuestionnaireInformationDialog()
    dialog.store = liveStore
    dialog.subject = sym('https://pod.example/quiz/index.ttl#this')
    document.body.append(dialog)
    await vi.waitFor(() => {
      expect(dialog.shadowRoot?.querySelector('[role="alert"]')?.textContent).toBe('Access denied')
    })
    const save = Array.from(dialog.shadowRoot!.querySelectorAll('solid-ui-button')).find(button => button.textContent?.includes('Save information'))
    expect(save?.hasAttribute('disabled')).toBe(true)
    expect(dialog.shadowRoot?.textContent).toContain('Retry loading information')
  })

  it('shows an unsupported-file error without modifying the questionnaire', async () => {
    const store = graph()
    const fetcher = new Fetcher(store)
    const liveStore = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    vi.spyOn(fetcher, 'load').mockResolvedValue(new Response())
    const update = vi.spyOn(liveStore.updater, 'update')
    const upload = vi.spyOn(fetcher, '_fetch')
    const dialog = new QuestionnaireInformationDialog()
    dialog.store = liveStore
    dialog.subject = sym('https://pod.example/quiz/index.ttl#this')
    document.body.append(dialog)
    await vi.waitFor(() => expect(dialog.shadowRoot?.querySelector('input[type="file"]')?.hasAttribute('disabled')).toBe(false))
    const input = dialog.shadowRoot!.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(input, 'files', { value: [new File(['script'], 'script.js')] })
    input.dispatchEvent(new Event('change'))
    await dialog.updateComplete
    const save = Array.from(dialog.shadowRoot!.querySelectorAll<HTMLElement>('solid-ui-button')).find(button => button.textContent?.includes('Save information'))!
    save.click()
    await vi.waitFor(() => expect(dialog.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain('Choose an image'))
    expect(update).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
  })
})
