import { describe, expect, it, vi } from 'vitest'
import { LiveStore, parse, sym } from 'rdflib'
import { deduplicateStudyModules, loadStudyModule, loadStudyModules, publishStudyModule } from './studyModulePersistence'

const workspace = 'https://pod.example/Questionnaires/'
const catalogued = `${workspace}Themes/Essay/index.ttl`
const uncatalogued = `${workspace}Themes/Legacy/index.ttl`
const user = sym('https://pod.example/profile/card#me')
const quizFolder = `${workspace}How%20does%20Orwell%20explore%20the%20dangers%20of%20ignorance/`

function setup () {
  const store = new LiveStore(undefined)
  const module = `
    @prefix dct: <http://purl.org/dc/terms/> .
    @prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
    <#this> a quiz:StudyModule; dct:creator <${user.uri}>; dct:title "Essay"; quiz:step <#step> .
    <#step> dct:title "${quizFolder}"; dct:references <${quizFolder}> .
  `
  const themes = `${workspace}Themes/`
  const essayFolder = `${themes}Essay/`
  const legacyFolder = `${themes}Legacy/`
  const contains = (...urls: string[]) => `<> <http://www.w3.org/ns/ldp#contains> ${urls.map(url => `<${url}>`).join(', ')}.`
  const documents = new Map([
    [workspace, contains(themes)],
    [themes, contains(essayFolder, legacyFolder)],
    [essayFolder, contains(catalogued)],
    [legacyFolder, contains(uncatalogued)],
    [catalogued, module],
    [uncatalogued, module]
  ])
  const load = vi.spyOn(store.fetcher, 'load').mockImplementation(async resource => {
    if (Array.isArray(resource)) throw new Error('Expected a single resource')
    const uri = typeof resource === 'string' ? resource : resource.value
    const turtle = documents.get(uri)
    if (!turtle) throw new Error(`Unexpected request for ${uri}`)
    parse(turtle, store, uri, 'text/turtle')
    return new Response()
  })
  return { store, load }
}

describe('Study Module discovery', () => {
  it('repairs an assigned copy whose steps are in a stale order', async () => {
    const store = new LiveStore(undefined)
    const assigned = `${workspace}study-modules/essay-1/index.ttl`
    const source = `${workspace}published/essay/index.ttl`
    const assignedData = `
      @prefix dct: <http://purl.org/dc/terms/> .
      @prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
      @prefix schema: <https://schema.org/> .
      <${assigned}#this> a quiz:StudyModule; dct:creator <${user.uri}>; dct:source <${source}>; quiz:status "Assigned"; quiz:step <${assigned}#step-1>, <${assigned}#step-2> .
      <${assigned}#step-1> dct:references <https://pod.example/two>; schema:position 1 .
      <${assigned}#step-2> dct:references <https://pod.example/one>; schema:position 2 .
    `
    const sourceData = `
      @prefix dct: <http://purl.org/dc/terms/> .
      @prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
      @prefix schema: <https://schema.org/> .
      <${source}#this> a quiz:StudyModule; dct:creator <${user.uri}>; quiz:step <${source}#step-1>, <${source}#step-2> .
      <${source}#step-1> dct:references <https://pod.example/one>; schema:position 1 .
      <${source}#step-2> dct:references <https://pod.example/two>; schema:position 2 .
    `
    const documents = new Map([[assigned, assignedData], [source, sourceData]])
    vi.spyOn(store.fetcher, 'load').mockImplementation(async resource => {
      if (Array.isArray(resource)) throw new Error('Expected a single resource')
      const uri = typeof resource === 'string' ? resource : resource.value
      const data = documents.get(uri)
      if (!data) throw new Error(`Unexpected request for ${uri}`)
      parse(data, store, uri, 'text/turtle')
      return new Response()
    })
    const put = vi.spyOn(store.fetcher, 'webOperation').mockResolvedValue(new Response(null, { status: 200 }))

    const module = await loadStudyModule(store, user, sym(assigned))

    expect(module?.steps.map(step => step.resource.uri)).toEqual([
      'https://pod.example/one',
      'https://pod.example/two'
    ])
    expect(put).toHaveBeenCalledWith('PUT', assigned, expect.objectContaining({ data: expect.any(String) }))
  })

  it('deduplicates a creator draft and its published snapshot', () => {
    const draft = { resource: sym(`${workspace}Themes/Essay/index.ttl`), folderUrl: `${workspace}Themes/Essay/`, title: 'Essay', description: '', status: 'Published', requireOrder: true, steps: [] }
    const published = { ...draft, resource: sym(`${workspace}Themes/Essay/published/v2/index.ttl`), source: draft.resource }

    expect(deduplicateStudyModules([published, draft])).toEqual([draft])
  })

  it('keeps only the latest assigned copy for a recipient', () => {
    const source = sym(`${workspace}Themes/Essay/published/v2/index.ttl`)
    const older = { resource: sym(`${workspace}study-modules/essay-100/index.ttl`), folderUrl: `${workspace}study-modules/essay-100/`, title: 'Essay', description: '', status: 'Assigned', requireOrder: true, steps: [], source }
    const newer = { ...older, resource: sym(`${workspace}study-modules/essay-200/index.ttl`), folderUrl: `${workspace}study-modules/essay-200/` }

    expect(deduplicateStudyModules([older, newer])).toEqual([newer])
  })

  it('loads a catalogued module directly and displays a readable title for a saved URL-only step', async () => {
    const { store, load } = setup()

    await expect(loadStudyModule(store, user, sym(`${catalogued}#this`))).resolves.toMatchObject({
      resource: sym(catalogued),
      steps: [{ title: 'How does Orwell explore the dangers of ignorance', resource: sym(quizFolder) }]
    })
    expect(load.mock.calls.map(([resource]) => resource)).toEqual([sym(catalogued)])
  })

  it('discovers additional modules without refetching a catalogued module document', async () => {
    const { store, load } = setup()

    const modules = await loadStudyModules(store, user, workspace, new Set([catalogued]))

    expect(modules.map(module => module.resource.uri)).toEqual([uncatalogued])
    expect(load.mock.calls.map(([resource]) => resource)).not.toContainEqual(sym(catalogued))
  })

  it('publishes an immutable snapshot and links it from the editable draft', async () => {
    const { store } = setup()
    const module = await loadStudyModule(store, user, sym(catalogued))
    if (!module) throw new Error('Expected the fixture Study Module to load.')
    const webOperation = vi.spyOn(store.fetcher, 'webOperation').mockResolvedValue(new Response(null, { status: 201 }))
    vi.spyOn(store.fetcher, '_fetch').mockResolvedValue(new Response(null, { status: 201 }))

    const published = await publishStudyModule(store, user, module)

    expect(published.publishedResource?.uri).toMatch(/\/published\/v\d+\/index\.ttl$/)
    expect(published.status).toBe('Published')
    expect(webOperation).toHaveBeenCalledWith(
      'PUT',
      published.publishedResource?.uri,
      expect.objectContaining({ headers: { 'If-None-Match': '*' } })
    )
    expect(webOperation).toHaveBeenCalledWith(
      'PUT',
      module.resource.uri,
      expect.objectContaining({ data: expect.stringContaining('publishedVersion') })
    )
  })
})
