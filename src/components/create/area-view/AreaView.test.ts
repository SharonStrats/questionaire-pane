// @vitest-environment happy-dom

import { graph, literal, parse, sym, type LiveStore, type Statement } from 'rdflib'
import { describe, expect, it, vi } from 'vitest'
import { questionairePredicates } from '../../../service/predicates'
import AreaView from './AreaView'
import type QuestionDispatcher from '../question-cards/dispatcher/Dispatcher'
import type LearningModulePassageSetup from '../learning-module-passage-setup/LearningModulePassageSetup'

describe('learning-module passage creation', () => {
  it.each([false, true])('adds a passage after a deleted section (unlinked file collision: %s)', async collision => {
    const store = graph() as LiveStore
    const base = 'https://pod.example/module/'
    const subject = sym(`${base}index.ttl#this`)
    const draft = sym(`${base}draft.ttl`)
    const sections = `${base}draft/sections/`
    const existing = sym(`${sections}s2.ttl`)
    const question = sym(`${base}draft/questions/q2.ttl`)
    const predicates = questionairePredicates.questionnaire
    const update = vi.fn(async (deleted: Statement[], inserted: Statement[]) => {
      store.removeStatements(deleted)
      inserted.forEach(statement => store.add(statement.subject, statement.predicate, statement.object, statement.graph))
    })
    const put = vi.fn(async (_method: string, uri: string, options: { data: string }) => {
      if (uri === existing.uri || (collision && uri === `${sections}s3.ttl`)) throw { status: 412 }
      parse(options.data, store, uri, 'text/turtle')
    })
    Object.defineProperty(store, 'fetcher', {
      value: { load: vi.fn().mockResolvedValue(undefined), _fetch: vi.fn().mockResolvedValue({ status: 409 }), webOperation: put }
    })
    Object.defineProperty(store, 'updater', { value: { update } })
    store.add(subject, questionairePredicates.question.rdfType, predicates.learningModuleType, subject.doc())
    store.add(draft, predicates.section, existing, draft)
    store.add(existing, predicates.title, literal('Existing passage'), existing)
    store.add(existing, predicates.question, question, existing)
    store.add(question, questionairePredicates.question.isPartOf, existing, question)
    store.add(question, questionairePredicates.question.title, literal('Existing question'), question)

    const area = new AreaView()
    area.questionaire = { store, subject, acl: null }
    const computedStyle = vi.spyOn(window, 'getComputedStyle').mockImplementation(element =>
      element instanceof HTMLElement ? element.style : area.style
    )
    document.body.append(area)
    try {
      const sidebar = () => area.shadowRoot!.querySelector('questionaire-pane-create-learning-module-sidebar')!.shadowRoot!
      await vi.waitFor(() => expect(sidebar().textContent).toContain('Existing question'))
      expect(area.shadowRoot!.querySelector('questionaire-pane-create-question-dispatcher')).not.toBeNull()
      sidebar().querySelector<HTMLButtonElement>('.questionaire-pane-create-sidebar-passage-add')!.click()
      await area.updateComplete
      const form = area.shadowRoot!.querySelector<LearningModulePassageSetup>('questionaire-pane-create-learning-module-passage-setup')!
      await form.updateComplete
      const title = form.shadowRoot!.querySelector('input')!
      const passage = form.shadowRoot!.querySelector('textarea')!
      title.value = 'New passage'
      title.dispatchEvent(new Event('input'))
      passage.value = 'Read this next.'
      passage.dispatchEvent(new Event('input'))
      await area.updateComplete
      await form.updateComplete
      form.shadowRoot!.querySelector('button')!.click()

      await vi.waitFor(() => expect(sidebar().textContent).toContain('New passage'))
      expect(sidebar().textContent).toContain('Existing question')
      expect(area.shadowRoot!.querySelector('questionaire-pane-create-question-dispatcher')).toBeNull()
      expect(area.shadowRoot!.textContent).toContain('Use Add question')
      const created = sym(`${sections}s${collision ? 4 : 3}.ttl`)
      expect(store.each(draft, predicates.section, undefined, draft)).toEqual([existing, created])
      expect(store.anyValue(created, predicates.information, undefined, created)).toBe('Read this next.')
    } finally {
      area.remove()
      computedStyle.mockRestore()
    }
  })
})

it.each(['select', 'add'] as const)('opens the question editor when you %s a question while editing a passage', async action => {
  const store = graph() as LiveStore
  const base = 'https://pod.example/module/'
  const subject = sym(`${base}index.ttl#this`)
  const draft = sym(`${base}draft.ttl`)
  const section = sym(`${base}draft/sections/s1.ttl`)
  const questionUri = (number: number) => `${base}draft/questions/q${number}.ttl`
  const predicates = questionairePredicates.questionnaire
  const questionPredicates = questionairePredicates.question
  const put = vi.fn(async (_method: string, uri: string, options: { data: string }) => {
    parse(options.data, store, uri, 'text/turtle')
  })
  const update = vi.fn(async (_deleted: Statement[], inserted: Statement[]) => {
    inserted.forEach(statement => store.add(statement.subject, statement.predicate, statement.object, statement.graph))
  })
  Object.defineProperty(store, 'fetcher', {
    value: { load: vi.fn().mockResolvedValue(undefined), _fetch: vi.fn().mockResolvedValue({ status: 409 }), webOperation: put }
  })
  Object.defineProperty(store, 'updater', { value: { update } })
  store.add(subject, questionPredicates.rdfType, predicates.learningModuleType, subject.doc())
  store.add(draft, predicates.section, section, draft)
  store.add(section, predicates.title, literal('Passage'), section)
  for (const number of [1, 2]) {
    const question = sym(questionUri(number))
    store.add(draft, predicates.question, question, draft)
    store.add(section, predicates.question, question, section)
    store.add(question, questionPredicates.isPartOf, section, question)
    store.add(question, questionPredicates.title, literal(`Question ${number}`), question)
    store.add(question, questionPredicates.eduQuestionType, literal('Short answer'), question)
  }

  const area = new AreaView()
  area.questionaire = { store, subject, acl: null }
  const computedStyle = vi.spyOn(window, 'getComputedStyle').mockImplementation(element =>
    element instanceof HTMLElement ? element.style : area.style
  )
  document.body.append(area)
  try {
    const sidebar = () => area.shadowRoot!.querySelector('questionaire-pane-create-learning-module-sidebar')!.shadowRoot!
    const editor = () => area.shadowRoot!.querySelector<QuestionDispatcher>('questionaire-pane-create-question-dispatcher')
    const passageForm = () => area.shadowRoot!.querySelector('questionaire-pane-create-learning-module-passage-setup')
    await vi.waitFor(() => expect(editor()?.question?.uri).toBe(questionUri(1)))
    sidebar().querySelector<HTMLElement>('.questionaire-pane-create-sidebar-section-title')!.click()
    await area.updateComplete
    expect(passageForm()).not.toBeNull()

    if (action === 'select') {
      sidebar().querySelectorAll<HTMLButtonElement>('.questionaire-pane-create-sidebar-question')[1].click()
    } else {
      const shortAnswerItem = Array.from(sidebar().querySelectorAll('solid-ui-menu-item'))
        .find(item => item.textContent?.includes('Short Answer'))!
      shortAnswerItem.dispatchEvent(new CustomEvent('solid-ui-select'))
    }

    const expectedNumber = action === 'select' ? 2 : 3
    await vi.waitFor(() => expect(editor()?.question?.uri).toBe(questionUri(expectedNumber)))
    expect(passageForm()).toBeNull()
    expect(sidebar().querySelector('.questionaire-pane-create-sidebar-question--selected')?.textContent)
      .toContain(action === 'select' ? 'Question 2' : 'Untitled question')
  } finally {
    area.remove()
    computedStyle.mockRestore()
  }
})

it('saves a title-only passage edit and updates the sidebar', async () => {
  const store = graph() as LiveStore
  const subject = sym('https://pod.example/module/index.ttl#this')
  const draft = sym('https://pod.example/module/draft.ttl')
  const section = sym('https://pod.example/module/draft/sections/s1.ttl')
  const predicates = questionairePredicates.questionnaire
  const update = vi.fn(async (deleted: Statement[], inserted: Statement[]) => {
    store.removeStatements(deleted)
    inserted.forEach(statement => store.add(statement.subject, statement.predicate, statement.object, statement.graph))
  })
  Object.defineProperty(store, 'fetcher', { value: { load: vi.fn().mockResolvedValue(undefined) } })
  Object.defineProperty(store, 'updater', { value: { update } })
  store.add(subject, questionairePredicates.question.rdfType, predicates.learningModuleType, subject.doc())
  store.add(draft, predicates.section, section, draft)
  store.add(section, predicates.title, literal('Original title'), section)
  store.add(section, predicates.information, literal('Keep this passage text.'), section)

  const area = new AreaView()
  area.questionaire = { store, subject, acl: null }
  const computedStyle = vi.spyOn(window, 'getComputedStyle').mockImplementation(element =>
    element instanceof HTMLElement ? element.style : area.style
  )
  document.body.append(area)
  try {
    const sidebar = () => area.shadowRoot!.querySelector('questionaire-pane-create-learning-module-sidebar')!.shadowRoot!
    await vi.waitFor(() => expect(sidebar().textContent).toContain('Original title'))
    sidebar().querySelector<HTMLElement>('.questionaire-pane-create-sidebar-section-title')!.click()
    await area.updateComplete
    const form = area.shadowRoot!.querySelector<LearningModulePassageSetup>('questionaire-pane-create-learning-module-passage-setup')!
    await form.updateComplete
    const title = form.shadowRoot!.querySelector('input')!
    title.value = 'Updated title'
    title.dispatchEvent(new Event('input'))
    await area.updateComplete
    await form.updateComplete
    form.shadowRoot!.querySelector('button')!.click()

    await vi.waitFor(() => expect(sidebar().textContent).toContain('Updated title'))
    expect(sidebar().textContent).not.toContain('Original title')
    expect(sidebar().textContent).toContain('Keep this passage text.')
    expect(store.anyValue(section, predicates.title, undefined, section)).toBe('Updated title')
  } finally {
    area.remove()
    computedStyle.mockRestore()
  }
})
