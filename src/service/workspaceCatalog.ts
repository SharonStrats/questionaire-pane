import { graph, literal, Namespace, parse, st, sym, type LiveStore, type NamedNode } from 'rdflib'
import { solidLogicSingleton } from 'solid-logic'
import { disco, quiz } from '../namespaces'
import { ensureQuestionnaireWorkspace, type QuestionnaireEntry } from '../standalone/library'
import type { WritingPracticeEntry } from './englishPracticePersistence'
import { buildTurtleDocument, createDocumentIfMissing, ensureTrailingSlash } from './types'

const dct = Namespace('http://purl.org/dc/terms/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const schema = Namespace('https://schema.org/')

type CatalogLists = {
  entries: QuestionnaireEntry[]
  publishedEntries: QuestionnaireEntry[]
  writingPractice: WritingPracticeEntry[]
  studyModules?: Array<{ resource: NamedNode, title: string }>
  documents?: Array<{ resource: NamedNode, title: string }>
  studyDecks?: Array<{ resource: NamedNode, title: string }>
}

type CatalogRead = {
  exists: boolean
  etag?: string
  lists?: CatalogLists
  snapshot?: ReturnType<typeof graph>
}

type StudyModuleSummary = NonNullable<CatalogLists['studyModules']>[number]

type CatalogChange =
  | { entry: QuestionnaireEntry, publishedFrom?: NamedNode }
  | { writingPractice: NonNullable<CatalogLists['writingPractice']>[number] }
  | { studyModule: StudyModuleSummary }
  | { discoveredStudyModules: StudyModuleSummary[] }
  | { document: NonNullable<CatalogLists['documents']>[number] }
  | { studyDeck: NonNullable<CatalogLists['studyDecks']>[number] }

export interface CatalogResourceEntry {
  resource: NamedNode
  title: string
  collection: string
  exists: boolean
  error?: string
}

export type CatalogCollection = 'questionnaires' | 'published' | 'paragraphs' | 'essays' | 'study-modules' | 'documents' | 'study-decks'

function catalogDocument (workspace: string) {
  return sym(`${ensureTrailingSlash(workspace)}catalog.ttl`)
}

function httpStatus (error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const failure = error as { response?: { status?: number }, status?: number }
  return failure.response?.status ?? failure.status
}

function documentUri (uri: string): string {
  return uri.split('#', 1)[0]!
}

function validateCatalogResourceUri (uri: string): NamedNode {
  const parsed = new URL(uri)
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Catalog resource paths must be absolute HTTP(S) URLs without credentials, queries, or fragments.')
  }
  return sym(parsed.href)
}

export async function loadCatalogResourceEntries (
  store: LiveStore, user: NamedNode, workspace: string
): Promise<CatalogResourceEntry[]> {
  const catalog = await readWorkspaceCatalog(store, user, workspace)
  const snapshot = catalog.snapshot
  if (!snapshot || !store.fetcher) return []
  const document = catalogDocument(workspace)
  const collections = ['questionnaires', 'published', 'paragraphs', 'essays', 'study-modules', 'documents', 'study-decks']
  const resources = new Map<string, { resource: NamedNode, collection: string }>()
  for (const collection of collections) {
    for (const term of snapshot.each(sym(`${document.uri}#${collection}`), schema('itemListElement'), undefined, document)) {
      if (term.termType === 'NamedNode') resources.set(term.value, { resource: sym(term.value), collection })
    }
  }
  return await Promise.all([...resources.values()].map(async ({ resource, collection }) => {
    const uri = documentUri(resource.uri)
    const title = snapshot.anyValue(resource, dct('title'), undefined, document) ??
      decodeURIComponent(uri.split('/').filter(Boolean).pop() ?? uri)
    try {
      await store.fetcher!.load(sym(uri), { force: true, clearPreviousData: true })
      return { resource, title, collection, exists: true }
    } catch {
      return {
        resource,
        title,
        collection,
        exists: false,
        error: 'Resource could not be loaded.'
      }
    }
  }))
}

async function mutateCatalog (
  store: LiveStore, user: NamedNode, workspace: string,
  mutate: (catalog: ReturnType<typeof graph>, document: NamedNode) => void
): Promise<void> {
  if (!store.fetcher) throw new Error('Unable to update the workspace catalog: no Pod fetcher.')
  const document = catalogDocument(workspace)
  const response = await store.fetcher.webOperation('GET', document.uri, {
    headers: { Accept: 'text/turtle' }, cache: 'no-cache'
  })
  const etag = response.headers.get('etag')
  if (!etag || response.responseText === undefined) throw new Error('The catalog did not provide safe update metadata.')
  const snapshot = graph()
  parse(response.responseText, snapshot, document.uri, 'text/turtle')
  const root = sym(`${document.uri}#this`)
  const owners = snapshot.each(root, dct('creator'), undefined, document)
  if (!snapshot.holds(root, rdf('type'), schema('DataCatalog'), document) ||
      owners.length !== 1 || !owners[0].equals(user)) {
    throw new Error('The workspace catalog is invalid or belongs to another user.')
  }
  mutate(snapshot, document)
  const result = await store.fetcher.webOperation('PUT', document.uri, {
    headers: { 'If-Match': etag },
    contentType: 'text/turtle',
    data: buildTurtleDocument(document, target => snapshot.statements.forEach(statement =>
      target.add(st(statement.subject, statement.predicate, statement.object, document))))
  })
  if (!result.ok) throw new Error(`Unable to update the workspace catalog: HTTP ${result.status}`)
}

export async function updateCatalogResource (
  store: LiveStore, user: NamedNode, workspace: string,
  oldUri: string, newUri: string, title: string
): Promise<void> {
  validateCatalogResourceUri(documentUri(oldUri))
  const newResource = validateCatalogResourceUri(newUri)
  const trimmedTitle = title.trim()
  if (!trimmedTitle) throw new Error('Catalog entries require a title.')
  await mutateCatalog(store, user, workspace, (catalog, document) => {
    const oldSubject = sym(oldUri)
    const newSubject = sym(newResource.uri)
    for (const statement of [...catalog.statementsMatching(undefined, schema('itemListElement'), oldSubject, document)]) {
      catalog.remove(statement)
      catalog.add(st(statement.subject, statement.predicate, newSubject, document))
    }
    for (const statement of [...catalog.statementsMatching(oldSubject, undefined, undefined, document)]) {
      catalog.remove(statement)
      catalog.add(st(newSubject, statement.predicate, statement.object, document))
    }
    catalog.removeMatches(newSubject, dct('title'), undefined, document)
    catalog.add(newSubject, dct('title'), literal(trimmedTitle), document)
  })
}

export async function deleteCatalogResource (
  store: LiveStore, user: NamedNode, workspace: string, resourceUri: string
): Promise<void> {
  const resource = validateCatalogResourceUri(documentUri(resourceUri))
  const subjects = Array.from(new Set([resourceUri, resource.uri])).map(uri => sym(uri))
  await mutateCatalog(store, user, workspace, (catalog, document) => {
    for (const subject of subjects) {
      for (const statement of [...catalog.statementsMatching(undefined, schema('itemListElement'), subject, document)]) {
        catalog.remove(statement)
      }

      catalog.removeMatches(subject, undefined, undefined, document)
    }

  })
}

export async function addCatalogResource (
  store: LiveStore, user: NamedNode, workspace: string,
  resourceUri: string, title: string, collection: CatalogCollection
): Promise<void> {
  const resource = validateCatalogResourceUri(documentUri(resourceUri))
  const trimmedTitle = title.trim()
  if (!trimmedTitle) throw new Error('Catalog entries require a title.')
  const current = await readWorkspaceCatalog(store, user, workspace)
  const lists = current.lists ?? { entries: [], publishedEntries: [], writingPractice: [], studyModules: [], documents: [], studyDecks: [] }
  if (collection === 'questionnaires' || collection === 'published') {
    const entry = {
      subject: resource, title: trimmedTitle, description: '', kind: 'quiz' as const,
      questionCount: 0, indexes: { public: false, private: false }
    }
    const target = collection === 'published' ? lists.publishedEntries : lists.entries
    if (collection === 'published') lists.publishedEntries = target.filter(item => !item.subject.equals(resource)).concat(entry)
    else lists.entries = target.filter(item => !item.subject.equals(resource)).concat(entry)
  } else if (collection === 'paragraphs' || collection === 'essays') {
    const practiceType = collection === 'paragraphs' ? 'paragraph' as const : 'essay' as const
    lists.writingPractice = lists.writingPractice
      .filter(item => !item.resource.equals(resource))
      .concat({ resource, title: trimmedTitle, practiceType })
  } else if (collection === 'study-modules') {
    lists.studyModules = (lists.studyModules ?? [])
      .filter(item => !item.resource.equals(resource))
      .concat({ resource, title: trimmedTitle })
  } else if (collection === 'documents') {
    lists.documents = (lists.documents ?? [])
      .filter(item => !item.resource.equals(resource))
      .concat({ resource, title: trimmedTitle })
  } else {
    lists.studyDecks = (lists.studyDecks ?? [])
      .filter(item => !item.resource.equals(resource))
      .concat({ resource, title: trimmedTitle })
  }
  if (!await writeWorkspaceCatalog(store, user, workspace, current, lists, solidLogicSingleton.acl)) {
    throw new Error('The catalog changed while saving. Refresh Manage Catalog and try again.')
  }
}

export async function readWorkspaceCatalog (store: LiveStore, user: NamedNode, workspace: string): Promise<CatalogRead> {
  if (!store.fetcher) throw new Error('Unable to read the workspace catalog: no Pod fetcher.')
  const document = catalogDocument(workspace)
  let response
  try {
    response = await store.fetcher.webOperation('GET', document.uri, {
      headers: { Accept: 'text/turtle' }, cache: 'no-cache'
    })
  } catch (error) {
    if (httpStatus(error) === 404) return { exists: false }
    throw error
  }
  const etag = response.headers.get('etag') ?? undefined
  const root = sym(`${document.uri}#this`)
  const snapshot = graph()
  if (response.responseText === undefined) throw new Error('The Pod did not return catalog text.')
  parse(response.responseText, snapshot, document.uri, 'text/turtle')
  // A new catalog is empty until its owner-only ACL has been written.
  if (!snapshot.statements.length) return { exists: true, etag }
  const owners = snapshot.each(root, dct('creator'), undefined, document)
  if (!snapshot.holds(root, rdf('type'), schema('DataCatalog'), document) ||
      owners.length !== 1 || !owners[0].equals(user)) {
    throw new Error('The workspace catalog is invalid or belongs to another user.')
  }
  const list = (name: string) => snapshot.each(sym(`${document.uri}#${name}`), schema('itemListElement'), undefined, document)
    .flatMap(term => term.termType === 'NamedNode' ? [sym(term.value)] : [])
  const indexed = (name: string) => new Set(list(name).map(node => node.uri))
  const publicIndex = indexed('public-indexed')
  const privateIndex = indexed('private-indexed')
  const readEntries = (name: string) => list(name).map((subject): QuestionnaireEntry => {
    const title = snapshot.anyValue(subject, dct('title'), undefined, document)
    const questionCount = Number(snapshot.anyValue(subject, schema('numberOfItems'), undefined, document))
    if (!title || !Number.isSafeInteger(questionCount) || questionCount < 0 || !/^https?:\/\//.test(subject.uri)) {
      throw new Error('The workspace catalog contains an invalid questionnaire summary.')
    }
    return {
      subject, title, questionCount,
      description: snapshot.anyValue(subject, dct('description'), undefined, document) ?? '',
      kind: snapshot.holds(subject, rdf('type'), schema('Quiz'), document) ? 'quiz' : 'survey',
      indexes: { public: publicIndex.has(subject.uri), private: privateIndex.has(subject.uri) }
    }
  }).sort((left, right) => left.title.localeCompare(right.title))
  const readWritingPractice = (name: 'paragraphs' | 'essays', practiceType: WritingPracticeEntry['practiceType']) =>
    list(name).flatMap((resource): WritingPracticeEntry[] => {
      const title = snapshot.anyValue(resource, dct('title'), undefined, document)
      return title ? [{ resource, title, practiceType }] : []
    })
  return {
    exists: true,
    etag,
    snapshot,
    lists: {
      entries: readEntries('questionnaires'),
      publishedEntries: readEntries('published'),
      studyModules: list('study-modules').flatMap(resource => {
        const title = snapshot.anyValue(resource, dct('title'), undefined, document)
        return title ? [{ resource, title }] : []
      }),
      documents: list('documents').flatMap(resource => {
        const title = snapshot.anyValue(resource, dct('title'), undefined, document)
        return title ? [{ resource, title }] : []
      }),
      studyDecks: list('study-decks').flatMap(resource => {
        const title = snapshot.anyValue(resource, dct('title'), undefined, document)
        return title ? [{ resource, title }] : []
      }),
      writingPractice: [
        ...readWritingPractice('paragraphs', 'paragraph'),
        ...readWritingPractice('essays', 'essay')
      ]
    }
  }
}

export async function writeWorkspaceCatalog (
  store: LiveStore, user: NamedNode, workspace: string, previous: CatalogRead,
  lists: CatalogLists, acl: Pick<typeof solidLogicSingleton.acl, 'setACLUserPublic'>,
  change?: CatalogChange
): Promise<boolean> {
  const fetcher = store.fetcher
  if (!fetcher) throw new Error('Unable to save the workspace catalog: no Pod fetcher.')
  const document = catalogDocument(workspace)
  const root = sym(`${document.uri}#this`)
  let unchanged = false
  const data = buildTurtleDocument(document, graph => {
    const add = (subject: NamedNode, predicate: Parameters<typeof st>[1], object: Parameters<typeof st>[2]) =>
      graph.add(st(subject, predicate, object, document))
    const collection = (name: string) => {
      const node = sym(`${document.uri}#${name}`)
      add(root, dct('hasPart'), node)
      add(node, rdf('type'), schema('ItemList'))
      return node
    }
    add(root, rdf('type'), schema('DataCatalog'))
    add(root, dct('creator'), user)
    const questionnaires = collection('questionnaires')
    const published = collection('published')
    const publicIndex = collection('public-indexed')
    const privateIndex = collection('private-indexed')
    for (const [entries, list] of [[lists.publishedEntries, published], [lists.entries, questionnaires]] as const) {
      for (const entry of entries) {
        add(list, schema('itemListElement'), entry.subject)
        add(entry.subject, rdf('type'), entry.kind === 'quiz' ? schema('Quiz') : disco('Questionnaire'))
        // A legacy document may be both a questionnaire and a published quiz.
        graph.removeMatches(entry.subject, dct('title'), undefined, document)
        graph.removeMatches(entry.subject, dct('description'), undefined, document)
        graph.removeMatches(entry.subject, schema('numberOfItems'), undefined, document)
        add(entry.subject, dct('title'), literal(entry.title))
        add(entry.subject, dct('description'), literal(entry.description))
        add(entry.subject, schema('numberOfItems'), literal(String(entry.questionCount)))
        if (entry.indexes.public) add(publicIndex, schema('itemListElement'), entry.subject)
        if (entry.indexes.private) add(privateIndex, schema('itemListElement'), entry.subject)
      }
    }
    for (const entry of lists.entries) {
      if (change && previous.snapshot) {
        for (const { object } of previous.snapshot.statementsMatching(entry.subject, dct('hasVersion'), undefined, document)) {
          if (object.termType === 'NamedNode') add(entry.subject, dct('hasVersion'), object)
        }
      }
      for (const { object } of store.statementsMatching(entry.subject, dct('hasVersion'), undefined, entry.subject.doc())) {
        if (object.termType === 'NamedNode') add(entry.subject, dct('hasVersion'), object)
      }
    }
    if (change && 'entry' in change && change.publishedFrom) add(change.publishedFrom, dct('hasVersion'), change.entry.subject)
    const studyModules = collection('study-modules')
    const documents = collection('documents')
    const studyDecks = collection('study-decks')
    const english = { paragraph: collection('paragraphs'), essay: collection('essays') }
    for (const practice of lists.writingPractice) {
      const list = english[practice.practiceType]
      add(list, schema('itemListElement'), practice.resource)
      add(practice.resource, rdf('type'), quiz('WritingPractice'))
      add(practice.resource, dct('title'), literal(practice.title))
      add(practice.resource, quiz('practiceType'), literal(practice.practiceType))
    }
    for (const documentEntry of (lists.documents ?? [])
    ) {
      add(documents, schema('itemListElement'), documentEntry.resource)
      add(documentEntry.resource, dct('title'), literal(documentEntry.title))
    }
    for (const deck of (lists.studyDecks ?? [])
    ) {
      add(studyDecks, schema('itemListElement'), deck.resource)
      add(deck.resource, dct('title'), literal(deck.title))
    }
    for (const module of (lists.studyModules ?? previous.lists?.studyModules ?? [])
    ) {
      add(studyModules, schema('itemListElement'), module.resource)
      add(module.resource, rdf('type'), quiz('StudyModule'))
      add(module.resource, dct('title'), literal(module.title))
    }
    const snapshot = previous.snapshot
    unchanged = Boolean(snapshot && graph.statements.length === snapshot.statements.length &&
      graph.statements.every(({ subject, predicate, object }) => snapshot.holds(subject, predicate, object, document)))
  })
  if (unchanged) return true

  let current = previous
  if (!current.exists) {
    if (!await createDocumentIfMissing(store, document, ' ')) return false
    current = await readWorkspaceCatalog(store, user, workspace)
  }
  if (!current.etag) throw new Error('The Pod did not provide an ETag for a safe catalog update.')
  if (!current.lists) await acl.setACLUserPublic(document.uri, user, {})
  try {
    await fetcher.webOperation('PUT', document.uri, {
      headers: { 'If-Match': current.etag },
      contentType: 'text/turtle',
      data
    })
  } catch (error) {
    if (httpStatus(error) === 412) return false
    throw error
  }
  return true
}

export async function recordWorkspaceCatalogChange (
  store: LiveStore, user: NamedNode, change: CatalogChange, workspaceUrl?: string
): Promise<string | undefined> {
  // The standalone app owns this catalog, not arbitrary pane host stores.
  if (store !== solidLogicSingleton?.store) return
  try {
    const workspace = workspaceUrl ?? await ensureQuestionnaireWorkspace(store, user)
    const document = catalogDocument(workspace)
    let saved = false
    for (let retry = 0; !saved && retry < 3; retry++) {
      const current = await readWorkspaceCatalog(store, user, workspace)
      const lists = current.lists ?? {
        entries: [], publishedEntries: [], writingPractice: [], studyModules: [], documents: [], studyDecks: []
      }
      if ('entry' in change) {
        if (change.publishedFrom) {
          const knownVersions = current.snapshot?.each(change.publishedFrom, dct('hasVersion'), undefined, document) ?? []
          lists.publishedEntries = lists.publishedEntries
            .filter(entry => !entry.subject.equals(change.entry.subject) && !knownVersions.some(version => version.equals(entry.subject)))
            .concat(change.entry)
        } else {
          lists.entries = lists.entries.filter(entry => !entry.subject.equals(change.entry.subject)).concat(change.entry)
        }
      } else if ('studyModule' in change) {
        lists.studyModules = (lists.studyModules ?? [])
          .filter(module => !module.resource.doc().equals(change.studyModule.resource.doc()))
          .concat(change.studyModule)
      } else if ('discoveredStudyModules' in change) {
        const modules = lists.studyModules ?? []
        const known = new Set(modules.map(module => module.resource.doc().uri))
        const missing = change.discoveredStudyModules.filter(module => !known.has(module.resource.doc().uri))
        if (!missing.length) return
        lists.studyModules = [...modules, ...missing]
      } else if ('document' in change) {
        lists.documents = (lists.documents ?? [])
          .filter(document => !document.resource.equals(change.document.resource))
          .concat(change.document)
      } else if ('studyDeck' in change) {
        lists.studyDecks = (lists.studyDecks ?? [])
          .filter(deck => !deck.resource.equals(change.studyDeck.resource))
          .concat(change.studyDeck)
      } else if ('writingPractice' in change) {
        lists.writingPractice = lists.writingPractice
          .filter(practice => !practice.resource.equals(change.writingPractice.resource))
          .concat(change.writingPractice)
      }
      saved = await writeWorkspaceCatalog(store, user, workspace, current, lists, solidLogicSingleton.acl, change)
    }
    if (!saved) throw new Error('The catalog changed while saving. Refresh Home to try again.')
  } catch (error) {
    return `Saved to your Pod, but the workspace catalog could not be updated: ${error instanceof Error ? error.message : String(error)}`
  }
}
