// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import { html, render } from 'lit'
import './ImageUpload'
import type { LiveStore } from 'rdflib'

describe('question image upload', () => {
  it('explains how to attach a Messages drop that contains only a link', async () => {
    const uploader = document.createElement('questionaire-pane-create-question-image-upload') as HTMLElement & {
      updateComplete: Promise<void>
    }
    document.body.append(uploader)
    await uploader.updateComplete
    const onError = vi.fn()
    uploader.addEventListener('questionaire-question-image-error', onError)
    const transfer = new DataTransfer()
    transfer.setData('text/uri-list', 'file:///Messages/IMG_8202.heic')
    uploader.shadowRoot!.querySelector('label.questionaire-pane-create-question-image-upload-control')!
      .dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, cancelable: true }))
    await uploader.updateComplete
    expect(uploader.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain('Save the image from Messages')
    expect(onError).toHaveBeenCalledOnce()
    uploader.remove()
  })

  it('renders an existing image in the card preview', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    render(html`<questionaire-pane-create-question-image-upload image="https://pod.example/image.png"></questionaire-pane-create-question-image-upload>`, container)

    const uploader = container.firstElementChild as HTMLElement & { updateComplete: Promise<void> }
    await uploader.updateComplete
    const root = uploader.shadowRoot!

    expect((root.querySelector('questionaire-pane-take-question-image') as HTMLElement & { src: string })?.src)
      .toBe('https://pod.example/image.png')
    expect(root.querySelector('.questionaire-pane-question-image-preview span')).toBeNull()
    container.remove()
  })

  it('loads an existing Pod image through the authenticated fetcher', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const uploader = document.createElement('questionaire-pane-create-question-image-upload') as HTMLElement & {
      updateComplete: Promise<void>
      questionaire: { store: LiveStore }
    }
    const fetch = vi.fn(async () => new Response(new Blob(['image'], { type: 'image/png' })))
    uploader.questionaire = { store: { fetcher: { _fetch: fetch } } as unknown as LiveStore }
    uploader.setAttribute('image', 'https://pod.example/image.png')
    container.append(uploader)

    await uploader.updateComplete
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith(
      'https://pod.example/image.png',
      { method: 'GET', credentials: 'include' }
    ))
    container.remove()
  })
})
