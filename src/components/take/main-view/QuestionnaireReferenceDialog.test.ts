// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, UpdateManager, graph } from 'rdflib'
import QuestionnaireReferenceDialog from './QuestionnaireReferenceDialog'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('quiz reference dialog', () => {
  it('fetches a document with authentication, offers a named download and cleans up its object URL', async () => {
    const NativeURL = URL
    const revoke = vi.fn()
    vi.stubGlobal('URL', class extends NativeURL {
      static createObjectURL = () => 'blob:reference'
      static revokeObjectURL = revoke
    })
    const store = graph()
    const fetcher = new Fetcher(store)
    const liveStore = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    const fetch = vi.spyOn(fetcher, '_fetch').mockResolvedValue(new Response('notes', { headers: { 'Content-Type': 'text/plain' } }))
    const dialog = new QuestionnaireReferenceDialog()
    dialog.store = liveStore
    dialog.references = [{ url: 'https://pod.example/notes.txt', name: 'Study notes.txt', mediaType: 'text/plain' }]
    document.body.append(dialog)
    await dialog.updateComplete
    dialog.shadowRoot!.querySelector<HTMLElement>('nav solid-ui-button')!.click()
    await vi.waitFor(() => expect(dialog.shadowRoot?.querySelector('a[download]')?.getAttribute('href')).toBe('blob:reference'))
    expect(fetch).toHaveBeenCalledWith('https://pod.example/notes.txt', { method: 'GET', credentials: 'include' })
    expect(dialog.shadowRoot?.querySelector('a[download]')?.getAttribute('download')).toBe('Study notes.txt')
    dialog.remove()
    expect(revoke).toHaveBeenCalledWith('blob:reference')
  })

  it('shows a visible access error when a reference cannot be fetched', async () => {
    const store = graph()
    const fetcher = new Fetcher(store)
    const liveStore = Object.assign(store, { fetcher, updater: new UpdateManager(store) })
    vi.spyOn(fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 403 }))
    const dialog = new QuestionnaireReferenceDialog()
    dialog.store = liveStore
    dialog.references = [{ url: 'https://pod.example/notes.pdf', name: 'Notes', mediaType: 'application/pdf' }]
    document.body.append(dialog)
    await dialog.updateComplete
    dialog.shadowRoot!.querySelector<HTMLElement>('nav solid-ui-button')!.click()
    await vi.waitFor(() => expect(dialog.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain('HTTP 403'))
    expect(dialog.shadowRoot?.querySelector('iframe')).toBeNull()
  })

})
