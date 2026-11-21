// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { sym } from 'rdflib'
import PodFileDialog from './PodFileDialog'

afterEach(() => { document.body.replaceChildren() })

describe('PodFileDialog', () => {
  it('keeps Pod entries left-aligned inside Solid UI buttons', async () => {
    const dialog = new PodFileDialog()
    dialog.store = {
      fetcher: { load: async () => undefined },
      each: () => [sym('https://pod.example/inbox/')]
    } as never
    dialog.storageUrl = 'https://pod.example/'
    document.body.append(dialog)
    await dialog.updateComplete
    await dialog.updateComplete

    const label = dialog.shadowRoot?.querySelector('.item-label')
    expect(label?.textContent).toBe('inbox')
    expect(label && getComputedStyle(label).textAlign).toBe('left')
  })
})
