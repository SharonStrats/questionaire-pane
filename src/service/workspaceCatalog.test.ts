import { beforeEach, describe, expect, it, vi } from 'vitest'
import { graph, LiveStore, Namespace, parse, sym } from 'rdflib'
import { solidLogicSingleton } from 'solid-logic'
import { deleteCatalogResource, readWorkspaceCatalog, recordWorkspaceCatalogChange, updateCatalogResource, writeWorkspaceCatalog } from './workspaceCatalog'

const workspace = 'https://pod.example/Questionnaires/'
const catalog = `${workspace}catalog.ttl`
const setACLUserPublic = vi.fn(async () => sym(`${catalog}.acl`))
const user = sym('https://pod.example/profile/card#me')
const schema = Namespace('https://schema.org/')
const source = sym('https://pod.example/older-quiz/index.ttl#this')
const published = sym('https://pod.example/older-quiz/published/v2/index.ttl#this')
const result = sym('https://pod.example/questionnaire-results/example/')
const entry = {
  subject: source, title: 'Example', description: 'Description', kind: 'quiz' as const,
  questionCount: 7, indexes: { private: true, public: false }
}
const lists = {
  entries: [entry],
  publishedEntries: [{ ...entry, subject: published, indexes: { private: false, public: false } }],
  writingPractice: []
}

function setup (store = new LiveStore(undefined)) {
  const fetcher = store.fetcher
  const load = vi.fn<typeof fetcher.webOperation>()
  const create = vi.fn<typeof fetcher.webOperation>().mockResolvedValue(new Response(null, { status: 201 }))
  const put = vi.fn<typeof fetcher.webOperation>().mockResolvedValue(new Response(null, { status: 200 }))
  const request = vi.spyOn(fetcher, 'webOperation').mockImplementation((method, uri, options) =>
    method === 'GET' ? load(method, uri, options)
      : options?.data === ' ' ? create(method, uri, options) : put(method, uri, options))
  return { store, load, create, put, request }
}

function catalogResponse (responseText = ' ', etag = '"empty"') {
  return Object.assign(new Response(null, { headers: { ETag: etag } }), { responseText })
}

describe('workspace catalog', () => {
  beforeEach(() => { setACLUserPublic.mockClear() })

  it('loads a single catalog document and does not treat access denied as missing', async () => {
    const { store, load } = setup()
    load.mockRejectedValueOnce({ response: { status: 404 } })
      .mockRejectedValueOnce(Object.assign(new Error('HTTP 403'), { response: { status: 403 } }))
    await expect(readWorkspaceCatalog(store, user, workspace)).resolves.toEqual({ exists: false })
    await expect(readWorkspaceCatalog(store, user, workspace)).rejects.toThrow('HTTP 403')
    expect(load).toHaveBeenCalledWith('GET', catalog, { headers: { Accept: 'text/turtle' }, cache: 'no-cache' })
  })

  it('sets an owner-only ACL before writing and round-trips summaries and links without the full records', async () => {
    const { store, load, create, put } = setup()
    load.mockResolvedValue(catalogResponse())
    const fullDraft = { practiceType: 'paragraph' as const, promptId: 'practice-one', response: 'private writing', updatedAt: '2026-01-01' }
    await writeWorkspaceCatalog(store, user, workspace, { exists: false }, lists, {
      results: [{ container: result, questionnaire: published, title: 'Result', createdAt: '2026-01-01', earnedPoints: 5 }],
      attempts: [{ id: 'essay-one', practiceType: 'essay', createdAt: '2026-01-02' }],
      drafts: [fullDraft]
    }, { setACLUserPublic })
    expect(create).toHaveBeenCalledWith('PUT', catalog, expect.objectContaining({ data: ' ' }))
    expect(setACLUserPublic).toHaveBeenCalledWith(catalog, user, {})
    expect(setACLUserPublic.mock.invocationCallOrder[0]).toBeLessThan(put.mock.invocationCallOrder[0])
    const request = put.mock.calls[0][2]
    expect(request?.headers).toMatchObject({ 'If-Match': '"empty"' })
    expect(request?.data).not.toContain('private writing')
    load.mockResolvedValue(catalogResponse(String(request?.data), '"saved"'))
    await expect(readWorkspaceCatalog(store, user, workspace)).resolves.toMatchObject({ lists })
    expect(store.statementsMatching(undefined, undefined, undefined, sym(catalog))).toEqual([])
    const saved = graph()
    parse(String(request?.data), saved, catalog, 'text/turtle')
    expect(saved.holds(sym(`${catalog}#results`), schema('itemListElement'), sym(`${result.uri}index.ttl#this`), sym(catalog))).toBe(true)
    expect(saved.holds(sym(`${catalog}#paragraphs`), schema('itemListElement'), sym(`${workspace}english-practice/drafts/paragraph-practice-one.ttl#this`), sym(catalog))).toBe(true)
    expect(saved.holds(sym(`${catalog}#essays`), schema('itemListElement'), sym(`${workspace}english-practice/attempts/essay-essay-one.ttl`), sym(catalog))).toBe(true)
    await expect(readWorkspaceCatalog(store, sym('https://other.example/profile#me'), workspace)).rejects.toThrow('belongs to another user')

    const previous = await readWorkspaceCatalog(store, user, workspace)
    const survey = { ...entry, subject: sym(`${workspace}new-survey/index.ttl#this`), kind: 'survey' as const }
    const updated = { ...lists, entries: [entry, survey] }
    await writeWorkspaceCatalog(store, user, workspace, previous, updated, {}, { setACLUserPublic }, { entry: survey })
    const merged = put.mock.calls[1][2]
    expect(merged?.headers).toMatchObject({ 'If-Match': '"saved"' })
    load.mockResolvedValue(catalogResponse(String(merged?.data), '"merged"'))
    await expect(readWorkspaceCatalog(store, user, workspace)).resolves.toMatchObject({ lists: updated })
    expect(String(merged?.data)).toContain('essay-essay-one.ttl')
    expect(String(merged?.data)).toContain('questionnaire-results/example/index.ttl')
  })

  it('never writes summaries when the private ACL could not be set', async () => {
    const { store, load, put } = setup()
    load.mockResolvedValue(catalogResponse())
    setACLUserPublic.mockRejectedValueOnce(new Error('ACL denied'))
    await expect(writeWorkspaceCatalog(store, user, workspace, { exists: false }, lists, {}, { setACLUserPublic })).rejects.toThrow('ACL denied')
    expect(put).not.toHaveBeenCalled()
  })

  it('preserves Study Modules when refreshing the questionnaire catalog', async () => {
    const { store, load, put } = setup()
    const studyModule = { resource: sym(`${workspace}Themes/Essay/index.ttl`), title: 'Essay Study Module' }
    load.mockResolvedValue(catalogResponse(`
      <#this> a <https://schema.org/DataCatalog>;
        <http://purl.org/dc/terms/creator> <${user.uri}>.
      <#study-modules> <https://schema.org/itemListElement> <${studyModule.resource.uri}>.
      <${studyModule.resource.uri}> <http://purl.org/dc/terms/title> "${studyModule.title}".
    `, '"existing"'))
    const previous = await readWorkspaceCatalog(store, user, workspace)

    await writeWorkspaceCatalog(store, user, workspace, previous, lists, {}, { setACLUserPublic })

    load.mockResolvedValue(catalogResponse(String(put.mock.calls[0][2]?.data)))
    await expect(readWorkspaceCatalog(store, user, workspace)).resolves.toMatchObject({
      lists: { ...lists, studyModules: [studyModule] }
    })
  })

  it('backfills only missing modules without overwriting a catalogued title', async () => {
    const { store, load, put, request } = setup(solidLogicSingleton.store)
    const known = sym(`${workspace}Themes/Essay/index.ttl#this`)
    const discovered = sym(`${workspace}Themes/Legacy/index.ttl`)
    load.mockResolvedValue(catalogResponse(`
      <#this> a <https://schema.org/DataCatalog>;
        <http://purl.org/dc/terms/creator> <${user.uri}>.
      <#study-modules> <https://schema.org/itemListElement> <${known.uri}>.
      <${known.uri}> <http://purl.org/dc/terms/title> "Current title".
    `, '"existing"'))

    try {
      await expect(recordWorkspaceCatalogChange(store, user, {
        discoveredStudyModules: [
          { resource: known.doc(), title: 'Older title' },
          { resource: discovered, title: 'Legacy module' }
        ]
      }, workspace)).resolves.toBeUndefined()

      expect(put).toHaveBeenCalledTimes(1)
      load.mockResolvedValue(catalogResponse(String(put.mock.calls[0][2]?.data)))
      await expect(readWorkspaceCatalog(store, user, workspace)).resolves.toMatchObject({
        lists: { studyModules: expect.arrayContaining([
          { resource: known, title: 'Current title' },
          { resource: discovered, title: 'Legacy module' }
        ]) }
      })
      await recordWorkspaceCatalogChange(store, user, {
        discoveredStudyModules: [{ resource: discovered, title: 'Legacy module' }]
      }, workspace)
      expect(put).toHaveBeenCalledTimes(1)
    } finally {
      request.mockRestore()
    }
  })

  it('updates a catalog resource when its existing identifier has a fragment', async () => {
    const { store, load, put } = setup()
    const oldResource = 'https://pod.example/older-quiz/index.ttl#this'
    const newResource = 'https://pod.example/older-quiz/indexr.ttl'
    load.mockResolvedValue(catalogResponse(`
      <${catalog}#this> a <https://schema.org/DataCatalog>;
        <http://purl.org/dc/terms/creator> <${user.uri}>.
      <${catalog}#questionnaires> <https://schema.org/itemListElement> <${oldResource}>.
      <${oldResource}> <http://purl.org/dc/terms/title> "Example".
    `, '"catalog"'))

    await updateCatalogResource(store, user, workspace, oldResource, newResource, 'Example')

    expect(put).toHaveBeenCalledWith('PUT', catalog, expect.objectContaining({
      headers: { 'If-Match': '"catalog"' }
    }))
    const request = put.mock.calls[0][2]
    expect(String(request?.data)).toContain('indexr.ttl')
    expect(String(request?.data)).not.toContain('index.ttl#this')
  })

  it('deletes a catalog resource when its identifier has a fragment', async () => {
    const { store, load, put } = setup()
    load.mockResolvedValue(catalogResponse(`
      <${catalog}#this> a <https://schema.org/DataCatalog>;
        <http://purl.org/dc/terms/creator> <${user.uri}>.
      <${catalog}#study-modules> <https://schema.org/itemListElement> <${source.uri}>.
      <${source.uri}> <http://purl.org/dc/terms/title> "Example".
    `, '"catalog"'))

    await deleteCatalogResource(store, user, workspace, source.uri)

    const request = put.mock.calls[0][2]
    expect(String(request?.data)).not.toContain('older-quiz/index.ttl#this')
  })
})
