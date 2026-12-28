// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { graph, literal, sym, type LiveStore } from 'rdflib'
import QuestionairePaneCreateHeader from './Header'

afterEach(() => { document.body.replaceChildren() })

describe('questionnaire create header', () => {
  it('shows Share for an unpublished questionnaire draft', async () => {
    if (!('attachInternals' in HTMLElement.prototype)) {
      Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
        configurable: true,
        value: () => ({
          setFormValue: () => {},
          setValidity: () => {},
          form: null
        })
      })
    }
    const element = new QuestionairePaneCreateHeader()
    const subject = sym('https://pod.example/Questionnaires/draft/index.ttl#this')
    element.questionaire = {
      store: graph() as LiveStore,
      subject,
      acl: null
    }
    document.body.append(element)
    await element.updateComplete

    expect(element.shadowRoot!.querySelector('.questionaire-pane-create-header-share-menu')).toBeTruthy()
  })

  it('shows Share for a published questionnaire', async () => {
    if (!('attachInternals' in HTMLElement.prototype)) {
      Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
        configurable: true,
        value: () => ({
          setFormValue: () => {},
          setValidity: () => {},
          form: null
        })
      })
    }
    const element = new QuestionairePaneCreateHeader()
    const subject = sym('https://pod.example/Questionnaires/published/index.ttl#this')
    const snapshot = sym('https://pod.example/Questionnaires/published/published/v1/index.ttl#this')
    const store = graph() as LiveStore
    store.add(subject, sym('http://purl.org/dc/terms/hasVersion'), snapshot, subject.doc())
    store.add(snapshot, sym('http://www.w3.org/1999/02/22-rdf-syntax-ns#type'), sym('https://schema.org/Quiz'), snapshot.doc())
    store.add(snapshot, sym('https://schema.org/creativeWorkStatus'), literal('Published'), snapshot.doc())
    element.questionaire = { store, subject, acl: null }
    document.body.append(element)
    await element.updateComplete

    expect(element.shadowRoot!.querySelector('.questionaire-pane-create-header-share-menu')).toBeTruthy()
    const publishButton = element.shadowRoot!.querySelector<HTMLButtonElement>('.questionaire-pane-create-header-action--primary')
    expect(publishButton?.disabled).toBe(false)
    expect(publishButton?.textContent).toContain('Publish new version')
  })

  it('keeps Publish available when a linked version is still a draft', async () => {
    if (!('attachInternals' in HTMLElement.prototype)) {
      Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
        configurable: true,
        value: () => ({
          setFormValue: () => {},
          setValidity: () => {},
          form: null
        })
      })
    }
    const element = new QuestionairePaneCreateHeader()
    const subject = sym('https://pod.example/Questionnaires/draft/index.ttl#this')
    const linkedDraft = sym('https://pod.example/Questionnaires/draft/versions/1/index.ttl#this')
    const store = graph() as LiveStore
    store.add(subject, sym('http://purl.org/dc/terms/hasVersion'), linkedDraft, subject.doc())
    store.add(linkedDraft, sym('http://www.w3.org/1999/02/22-rdf-syntax-ns#type'), sym('https://schema.org/Quiz'), linkedDraft.doc())
    store.add(linkedDraft, sym('https://schema.org/creativeWorkStatus'), literal('Draft'), linkedDraft.doc())
    element.questionaire = { store, subject, acl: null }
    document.body.append(element)
    await element.updateComplete

    expect(element.shadowRoot!.querySelector('.questionaire-pane-create-header-action--primary')?.textContent).toContain('Publish')
    expect(element.shadowRoot!.querySelector('.questionaire-pane-create-header-preview-menu')).toBeNull()
  })

  it('does not report an expected access failure while discovering published versions', async () => {
    if (!('attachInternals' in HTMLElement.prototype)) {
      Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
        configurable: true,
        value: () => ({
          setFormValue: () => {},
          setValidity: () => {},
          form: null
        })
      })
    }
    const element = new QuestionairePaneCreateHeader()
    const subject = sym('https://pod.example/Questionnaires/Chemistry/index.ttl#this')
    const store = graph() as LiveStore
    const load = vi.fn(async (resource: { uri: string }) => {
      if (resource.uri.endsWith('/published/')) {
        const error = new Error('Unauthorized') as Error & { status: number }
        error.status = 401
        throw error
      }
    })
    store.fetcher = { load } as unknown as LiveStore['fetcher']
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    element.questionaire = { store, subject, acl: null }
    document.body.append(element)
    await element.updateComplete
    await vi.waitFor(() => expect(load).toHaveBeenCalledWith(sym('https://pod.example/Questionnaires/Chemistry/published/')))

    expect(error).not.toHaveBeenCalledWith('Unable to discover published questionnaire versions', expect.anything())
    error.mockRestore()
  })
})
