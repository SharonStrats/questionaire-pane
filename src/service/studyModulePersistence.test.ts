import { describe, expect, it, vi } from 'vitest'
import { LiveStore, parse, sym } from 'rdflib'
import { loadStudyModule, loadStudyModules, publishStudyModule } from './studyModulePersistence'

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
