// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { graph, literal, sym, type LiveStore } from 'rdflib'
import QuestionairePaneCreateHeader from './Header'

afterEach(() => { document.body.replaceChildren() })

describe('questionnaire create header', () => {
  it('does not show Share for an unpublished questionnaire draft', async () => {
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

    expect(element.shadowRoot!.querySelector('.questionaire-pane-create-header-share-menu')).toBeFalsy()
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
    const store = graph() as LiveStore
    store.add(subject, sym('http://www.w3.org/1999/02/22-rdf-syntax-ns#type'), sym('https://schema.org/Quiz'))
    store.add(subject, sym('https://schema.org/creativeWorkStatus'), literal('Published'))
    element.questionaire = { store, subject, acl: null }
    document.body.append(element)
    await element.updateComplete

    expect(element.shadowRoot!.querySelector('.questionaire-pane-create-header-share-menu')).toBeTruthy()
  })
})
