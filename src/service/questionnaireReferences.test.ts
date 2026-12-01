// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, UpdateManager, graph, sym, literal, parse } from 'rdflib'
import {
  publishQuestionnaireReferences,
  questionnaireReferenceStatements,
  readQuestionnaireReferences,
  uploadQuestionnaireReference,
  validateQuestionnaireReferences
} from './questionnaireReferences'
import { createQuestionaireLogic } from './questionaireLogic'
import { questionairePredicates } from './predicates'

afterEach(() => vi.restoreAllMocks())

function makeStore () {
  const store = graph()
  return Object.assign(store, { fetcher: new Fetcher(store), updater: new UpdateManager(store) })
}

const reference = { url: 'https://pod.example/quiz/references/notes.pdf', name: 'Reference notes', mediaType: 'application/pdf' }

describe('questionnaire references', () => {
  it('persists names, URLs and media types in the questionnaire document', () => {
    const store = makeStore()
    const draft = sym('https://pod.example/quiz/draft.ttl')
    for (const statement of questionnaireReferenceStatements(draft, [reference])) {
      store.add(statement.subject, statement.predicate, statement.object, statement.why)
    }
    expect(readQuestionnaireReferences(store, draft)).toEqual([reference])
  })

  it('rejects more than two references, duplicates and unsafe links', () => {
    expect(() => validateQuestionnaireReferences([reference, reference, reference])).toThrow('up to two')
    expect(() => validateQuestionnaireReferences([reference, reference])).toThrow('already attached')
    expect(() => validateQuestionnaireReferences([{ ...reference, url: 'javascript:alert(1)' }])).toThrow('HTTP')
  })

  it('uploads binary documents to a separate unique reference resource', async () => {
    const store = makeStore()
    const fetch = vi.spyOn(store.fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 201 }))
    const source = new File(['document'], 'notes.pdf')
    const result = await uploadQuestionnaireReference(store, sym('https://pod.example/quiz/index.ttl#this'), source)
    expect(result.url).toMatch(/^https:\/\/pod.example\/quiz\/references\/.+-notes.pdf$/)
    expect(result.mediaType).toBe('application/pdf')
    expect(fetch.mock.calls[1][1]?.body).toBeInstanceOf(File)
    expect(fetch.mock.calls[1][1]?.headers).toEqual({ 'Content-Type': 'application/pdf', 'If-None-Match': '*' })
  })

  it('copies uploaded references into a published version but leaves external links unchanged', async () => {
    const store = makeStore()
    const fetch = vi.spyOn(store.fetcher, '_fetch').mockImplementation(async (_url, options) => {
      return options?.method === 'GET'
        ? new Response('pdf', { headers: { 'Content-Type': 'application/pdf' } })
        : new Response(null, { status: 201 })
    })
    const link = { url: 'https://example.org/reading', name: 'External reading', mediaType: '' }
    const result = await publishQuestionnaireReferences(store, 'https://pod.example/quiz/',
      'https://pod.example/quiz/published/v1/', [reference, link])
    expect(result).toEqual([{ ...reference, url: 'https://pod.example/quiz/published/v1/references/notes.pdf' }, link])
    expect(fetch).not.toHaveBeenCalledWith(link.url, expect.anything())
    expect(fetch).toHaveBeenCalledWith(result[0].url, expect.objectContaining({ method: 'PUT', body: expect.any(Blob) }))
  })

  it('surfaces reference publication failures', async () => {
    const store = makeStore()
    vi.spyOn(store.fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 403 }))
    await expect(publishQuestionnaireReferences(store, 'https://pod.example/quiz/',
      'https://pod.example/quiz/published/v1/', [reference])).rejects.toThrow()
  })

  it('includes copied reference metadata in the published snapshot', async () => {
    const store = makeStore()
    const subject = sym('https://pod.example/quiz/index.ttl#this')
    const draft = sym('https://pod.example/quiz/draft.ttl')
    for (const statement of questionnaireReferenceStatements(draft, [reference])) {
      store.add(statement.subject, statement.predicate, statement.object, statement.why)
    }
    vi.spyOn(store.fetcher, 'load').mockResolvedValue(new Response())
    vi.spyOn(store.fetcher, '_fetch').mockImplementation(async (_url, options) => options?.method === 'GET'
      ? new Response('pdf', { headers: { 'Content-Type': 'application/pdf' } })
      : new Response(null, { status: 201 }))
    const write = vi.spyOn(store.fetcher, 'webOperation').mockResolvedValue(new Response(null, { status: 201 }))
    vi.spyOn(store.updater, 'update').mockResolvedValue(undefined)
    const { snapshot } = await createQuestionaireLogic(store).publishQuestionnaire({ subject })
    const snapshotWrite = write.mock.calls.find(call => call[1] === snapshot.doc().uri)
    const turtle = snapshotWrite?.[2]?.data
    expect(turtle).toBeTypeOf('string')
    const published = graph()
    parse(turtle!, published, snapshot.doc().uri, 'text/turtle')
    expect(readQuestionnaireReferences(published, snapshot)).toEqual([
      { ...reference, url: `${snapshot.doc().uri.replace(/index\.ttl$/, '')}references/notes.pdf` }
    ])
  })

  it('replaces references with instructions in the same update, and preserves them for instructions-only updates', async () => {
    const store = makeStore()
    const draft = sym('https://pod.example/quiz/draft.ttl')
    for (const statement of questionnaireReferenceStatements(draft, [reference])) {
      store.add(statement.subject, statement.predicate, statement.object, statement.why)
    }
    vi.spyOn(store.fetcher, 'load').mockResolvedValue(new Response())
    const update = vi.spyOn(store.updater, 'update').mockResolvedValue(undefined)
    await createQuestionaireLogic(store).updateQuestionnaireDescription({
      baseUrl: 'https://pod.example/quiz/', description: 'Read the material first.', references: []
    })
    const [deleted, inserted] = update.mock.calls[0]
    expect(deleted).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: questionairePredicates.questionnaire.references })
    ]))
    expect(inserted).toEqual([expect.objectContaining({
      predicate: questionairePredicates.questionnaire.description,
      object: literal('Read the material first.')
    })])
    await createQuestionaireLogic(store).updateQuestionnaireDescription({ baseUrl: 'https://pod.example/quiz/', description: 'New instructions' })
    expect(update.mock.calls[1][0]).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: questionairePredicates.questionnaire.references })
    ]))
  })
})
