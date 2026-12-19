import { graph, literal, Namespace, parse, st, sym, type LiveStore, type NamedNode } from 'rdflib'
import { solidLogicSingleton } from 'solid-logic'
import { disco, quiz } from '../namespaces'
import { ensureQuestionnaireWorkspace, type QuestionnaireEntry } from '../standalone/library'
import type { EnglishPracticeAttempt, EnglishPracticeDraft } from './englishPracticePersistence'
import type { QuestionnaireResultSummary } from './questionnaireResults'
import { buildTurtleDocument, createDocumentIfMissing, ensureTrailingSlash } from './types'

const dct = Namespace('http://purl.org/dc/terms/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const schema = Namespace('https://schema.org/')
const space = Namespace('http://www.w3.org/ns/pim/space#')

type CatalogLists = {
  entries: QuestionnaireEntry[]
  publishedEntries: QuestionnaireEntry[]
}

type CatalogRead = {
  exists: boolean
  etag?: string
  lists?: CatalogLists
  snapshot?: ReturnType<typeof graph>
}

type CatalogHistories = {
  results?: QuestionnaireResultSummary[]
  attempts?: Array<Pick<EnglishPracticeAttempt, 'id' | 'practiceType' | 'createdAt'>>
  drafts?: Array<Pick<EnglishPracticeDraft, 'promptId' | 'practiceType' | 'updatedAt'>>
}

type CatalogChange =
  | { entry: QuestionnaireEntry, publishedFrom?: NamedNode }
  | { result: QuestionnaireResultSummary }
  | { attempt: NonNullable<CatalogHistories['attempts']>[number] }

function catalogDocument (workspace: string) {
  return sym(`${ensureTrailingSlash(workspace)}catalog.ttl`)
}

function httpStatus (error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const failure = error as { response?: { status?: number }, status?: number }
  return failure.response?.status ?? failure.status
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
  return { exists: true, etag, snapshot, lists: { entries: readEntries('questionnaires'), publishedEntries: readEntries('published') } }
}

export async function writeWorkspaceCatalog (
  store: LiveStore, user: NamedNode, workspace: string, previous: CatalogRead,
  lists: CatalogLists, histories: CatalogHistories, acl: Pick<typeof solidLogicSingleton.acl, 'setACLUserPublic'>,
  change?: CatalogChange
): Promise<boolean> {
  const fetcher = store.fetcher
  if (!fetcher) throw new Error('Unable to save the workspace catalog: no Pod fetcher.')
  const document = catalogDocument(workspace)
  const root = sym(`${document.uri}#this`)
  const base = ensureTrailingSlash(workspace)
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
    const preserve = (list: NamedNode, include: (item: NamedNode) => boolean) => {
      const snapshot = previous.snapshot
      if (!snapshot) return
      const items = snapshot.each(list, schema('itemListElement'), undefined, document)
        .flatMap(term => term.termType === 'NamedNode' ? [sym(term.value)] : [])
      for (const item of items.filter(include)) {
        add(list, schema('itemListElement'), item)
        for (const predicate of [dct('title'), dct('created'), dct('modified'), quiz('questionnaire'), quiz('score'), quiz('outOf'), quiz('practiceType')]) {
          for (const { object } of snapshot.statementsMatching(item, predicate, undefined, document)) {
            add(item, predicate, object)
          }
        }
      }
    }
    add(root, rdf('type'), schema('DataCatalog'))
    add(root, dct('creator'), user)
    const questionnaires = collection('questionnaires')
    const published = collection('published')
    add(published, dct('source'), sym(`${base}learning-library.ttl`))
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
    const results = collection('results')
    const storage = store.any(user, space('storage'), undefined, user.doc())
    if (storage?.termType === 'NamedNode') add(results, dct('source'), sym(`${ensureTrailingSlash(storage.value)}questionnaire-results/`))
    const english = { paragraph: collection('paragraphs'), essay: collection('essays') }
    for (const list of Object.values(english)) {
      add(list, dct('source'), sym(`${base}english-practice/attempts.ttl#this`))
      add(list, dct('source'), sym(`${base}english-practice/drafts/`))
    }
    for (const result of histories.results ?? []) {
      const item = sym(`${result.container.uri}index.ttl#this`)
      add(results, schema('itemListElement'), item)
      add(item, dct('title'), literal(result.title))
      add(item, dct('created'), literal(result.createdAt))
      add(item, quiz('questionnaire'), result.questionnaire)
      if (result.earnedPoints !== undefined) add(item, quiz('score'), literal(String(result.earnedPoints)))
      if (result.availablePoints !== undefined) add(item, quiz('outOf'), literal(String(result.availablePoints)))
    }
    for (const attempt of histories.attempts ?? []) {
      const item = sym(`${base}english-practice/attempts.ttl#attempt-${attempt.id}`)
      add(english[attempt.practiceType], schema('itemListElement'), item)
      add(item, dct('created'), literal(attempt.createdAt))
      add(item, quiz('practiceType'), literal(attempt.practiceType))
    }
    for (const draft of histories.drafts ?? []) {
      const item = sym(`${base}english-practice/drafts/${draft.practiceType}-${draft.promptId}.ttl#this`)
      add(english[draft.practiceType], schema('itemListElement'), item)
      add(item, dct('modified'), literal(draft.updatedAt))
      add(item, quiz('practiceType'), literal(draft.practiceType))
    }
    if (change || !histories.results) preserve(results, item =>
      !histories.results?.some(result => `${result.container.uri}index.ttl#this` === item.uri))
    for (const list of Object.values(english)) {
      if (change || !histories.attempts) preserve(list, item =>
        item.uri.startsWith(`${base}english-practice/attempts.ttl#attempt-`) &&
        !histories.attempts?.some(attempt => item.uri === `${base}english-practice/attempts.ttl#attempt-${attempt.id}`))
      if (!histories.drafts) preserve(list, item => item.uri.startsWith(`${base}english-practice/drafts/`))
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
      const lists = current.lists ?? { entries: [], publishedEntries: [] }
      if ('entry' in change) {
        if (change.publishedFrom) {
          const knownVersions = current.snapshot?.each(change.publishedFrom, dct('hasVersion'), undefined, document) ?? []
          lists.publishedEntries = lists.publishedEntries
            .filter(entry => !entry.subject.equals(change.entry.subject) && !knownVersions.some(version => version.equals(entry.subject)))
            .concat(change.entry)
        } else {
          lists.entries = lists.entries.filter(entry => !entry.subject.equals(change.entry.subject)).concat(change.entry)
        }
      }
      saved = await writeWorkspaceCatalog(store, user, workspace, current, lists, {
        ...('result' in change ? { results: [change.result] } : {}),
        ...('attempt' in change ? { attempts: [change.attempt] } : {})
      }, solidLogicSingleton.acl, change)
    }
    if (!saved) throw new Error('The catalog changed while saving. Refresh Home to try again.')
  } catch (error) {
    return `Saved to your Pod, but the workspace catalog could not be updated: ${error instanceof Error ? error.message : String(error)}`
  }
}
