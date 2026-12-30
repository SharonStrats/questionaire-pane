import { Namespace, literal, st, sym, type LiveStore, type NamedNode } from 'rdflib'
import { disco } from '../namespaces'
import { createContainerIfMissing, createDocumentIfMissing } from '../service/types'
import { questionairePredicates } from '../service/predicates'
import { createNotificationId, isInboxNotificationRead } from '../service/inboxNotifications'

const pim = Namespace('http://www.w3.org/ns/pim/space#')
const solid = Namespace('http://www.w3.org/ns/solid/terms#')
const space = Namespace('http://www.w3.org/ns/pim/space#')
const dct = Namespace('http://purl.org/dc/terms/')
const rdfs = Namespace('http://www.w3.org/2000/01/rdf-schema#')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const schema = Namespace('https://schema.org/')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const vcard = Namespace('http://www.w3.org/2006/vcard/ns#')
const foaf = Namespace('http://xmlns.com/foaf/0.1/')

export interface QuestionnaireIndexStatus {
  public: boolean
  private: boolean
}

export interface QuestionnaireEntry {
  subject: NamedNode
  title: string
  description: string
  kind: 'quiz' | 'survey' | 'learning-module'
  questionCount: number
  indexes: QuestionnaireIndexStatus
}

export interface SharedQuestionnaireEntry extends QuestionnaireEntry {
  notification?: NamedNode
  notificationId?: string
  created?: string
  read?: boolean
  unavailableReason?: string
  stored?: boolean
  sharedBy: {
    uri: string
    label: string
  }
}

export interface SharedStudyDeckEntry {
  uri: string
  title: string
  cardCount: number
  notification: NamedNode
  notificationId?: string
  created?: string
  read?: boolean
  unavailableReason?: string
  stored?: boolean
  sharedBy: {
    uri: string
    label: string
  }
}

export function questionnaireAccessContainerUri (uri: string): string {
  return uri.split('#', 1)[0].replace(/index\.ttl$/, '')
}

export interface QuestionnaireAccessRequestNotification {
  uri: string
  requesterWebId: string
  resourceKey: string
  resourceLabel: string
  notificationId: string
  created: string
  read: boolean
}

export interface KnownPerson {
  kind: 'person' | 'group'
  uri: string
  label: string
}

export interface CrawlResult {
  subjects: NamedNode[]
  warnings: string[]
  scanned: number
}

export const questionnaireClass = disco('Questionnaire')

function trailingSlash (url: string): string {
  return url.endsWith('/') ? url : `${url}/`
}

function namedNodes (terms: unknown[]): NamedNode[] {
  return terms.filter(term => (term as { termType?: string }).termType === 'NamedNode') as NamedNode[]
}

function labelFor (store: LiveStore, subject: NamedNode): string {
  for (const predicate of [schema('name'), dct('title'), rdfs('label'), quiz('name')]) {
    const title = store.any(subject, predicate)
    if (title?.termType === 'Literal' && title.value.trim()) return title.value.trim()
  }
  const path = new URL(subject.doc().uri).pathname.split('/').filter(Boolean)
  return decodeURIComponent(path[path.length - 2] ?? subject.doc().uri)
}

export async function getWebIdName (store: LiveStore, webId: NamedNode): Promise<string> {
  try {
    await load(store, webId)
  } catch {
    // Use the WebID host when the profile cannot be loaded.
  }
  for (const predicate of [vcard('fn'), foaf('name')]) {
    const value = store.any(webId, predicate, undefined, webId.doc())
    if (value?.termType === 'Literal' && value.value.trim()) return value.value.trim()
  }
  return ''
}

function escapeTurtleLiteral (value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n')
}

class UnpublishedQuestionnaireError extends Error {}

function sharedQuestionnaireLoadFailure (error: unknown): string {
  if (error instanceof UnpublishedQuestionnaireError) {
    return 'This questionnaire has not been published yet.'
  }
  const failure = error as { status?: number, response?: { status?: number } } | null
  const status = failure?.response?.status ?? failure?.status
  if (status === 401 || status === 403) {
    return 'You do not have access to the published quiz. Ask the owner to share the published version with you.'
  }
  if (status === 404 || status === 410) {
    return 'The shared quiz could not be found. Ask the owner to share it again.'
  }
  return 'The shared quiz could not be loaded. Refresh the inbox to try again.'
}

async function load (store: LiveStore, resource: NamedNode): Promise<void> {
  await loadResource(store, resource)
}

async function loadFresh (store: LiveStore, resource: NamedNode): Promise<void> {
  if (!store.fetcher) throw new Error('No Solid fetcher is available.')
  await store.fetcher.load(resource.doc(), { force: true, clearPreviousData: true })
}

// Fetch the profile, inbox and each notification once so the Inbox loaders
// read current read/acknowledged state without each re-downloading the same
// documents in parallel, which overloads the Pod.
export async function refreshInboxDocuments (store: LiveStore, me: NamedNode): Promise<void> {
  await loadFresh(store, me)
  const inbox = store.any(me, ldp('inbox'), undefined, me.doc())
  if (inbox?.termType !== 'NamedNode') return
  const inboxNode = inbox as NamedNode
  await loadFresh(store, inboxNode)
  const notifications = namedNodes(store.each(inboxNode, ldp('contains'), undefined, inboxNode.doc()))
  for (let offset = 0; offset < notifications.length; offset += 6) {
    await Promise.allSettled(notifications.slice(offset, offset + 6).map(notification => loadFresh(store, notification)))
  }
}

type InFlightLoad = {
  fetcher: object
  promise: Promise<void>
}

// Deduplicate concurrent reads without retaining stale data. The fetcher
// identity scopes requests to the current Solid session/account.
const inFlightLoads = new WeakMap<object, Map<string, InFlightLoad>>()
const missingStoredRegistries = new WeakMap<object, Set<string>>()

export async function loadResource (store: LiveStore, resource: NamedNode): Promise<void> {
  if (!store.fetcher) throw new Error('No Solid fetcher is available.')
  const fetcher = store.fetcher as object
  let loads = inFlightLoads.get(store)
  if (!loads) {
    loads = new Map()
    inFlightLoads.set(store, loads)
  }
  const key = resource.doc().uri
  const existing = loads.get(key)
  if (existing?.fetcher === fetcher) {
    await existing.promise
    return
  }

  let promise: Promise<void>
  promise = Promise.resolve(store.fetcher.load(resource.doc())).then(() => undefined).finally(() => {
    if (loads?.get(key)?.promise === promise) loads.delete(key)
  })
  loads.set(key, { fetcher, promise })
  await promise
}

export async function loadTypeIndexes (store: LiveStore, me: NamedNode): Promise<Map<string, QuestionnaireIndexStatus>> {
  await load(store, me)
  const result = new Map<string, QuestionnaireIndexStatus>()
  const indexSources: Array<[NamedNode, keyof QuestionnaireIndexStatus]> = []
  for (const [predicate, kind] of [
    [solid('publicTypeIndex'), 'public'],
    [solid('privateTypeIndex'), 'private']
  ] as const) {
    for (const index of namedNodes(store.each(me, predicate))) {
      indexSources.push([index, kind])
    }
  }

  await Promise.all(indexSources.map(async ([index, kind]) => {
    await load(store, index)
    const registrations = store.each(undefined, solid('forClass'), questionnaireClass, index.doc()) as any[]
    for (const registration of registrations) {
      if (!store.holds(registration, rdf('type'), solid('TypeRegistration'), index.doc())) continue
      for (const instance of namedNodes(store.each(registration, solid('instance'), undefined, index.doc()))) {
        const status = result.get(instance.uri) ?? { public: false, private: false }
        status[kind] = true
        result.set(instance.uri, status)
      }
    }
  }))
  return result
}

export async function discoverSharedQuestionnaires (
  store: LiveStore,
  people: Iterable<KnownPerson>
): Promise<SharedQuestionnaireEntry[]> {
  const registrations = new Map<string, KnownPerson>()
  const visitedPeople = new Set<string>()

  for (const person of people) {
    if (person.kind !== 'person' || visitedPeople.has(person.uri)) continue
    visitedPeople.add(person.uri)

    const profile = sym(person.uri)
    try {
      await load(store, profile)
      const publicIndexes = namedNodes(store.each(profile, solid('publicTypeIndex'), undefined, profile.doc()))
      for (const index of publicIndexes) {
        await load(store, index)
        const indexDocument = index.doc()
        const typeRegistrations = (store.each(undefined, solid('forClass'), questionnaireClass, indexDocument) as NamedNode[])
          .filter(registration => store.holds(registration, rdf('type'), solid('TypeRegistration'), indexDocument))
        for (const registration of typeRegistrations) {
          for (const subject of namedNodes(store.each(registration, solid('instance'), undefined, indexDocument))) {
            if (!registrations.has(subject.uri)) registrations.set(subject.uri, person)
          }

        }
      }
    } catch {
      // A known person's public data may be unavailable without preventing other discoveries.
    }
  }

  const subjects = [...registrations.keys()].map(uri => sym(uri))
  await Promise.all(subjects.map(async subject => {
    try {
      await load(store, subject)
    } catch {
      // Keep a public registration available to open even if its document cannot be read yet.
    }
  }))

  return entriesFromSubjects(store, subjects, new Map()).map(entry => ({
    ...entry,
    sharedBy: {
      uri: registrations.get(entry.subject.uri)!.uri,
      label: registrations.get(entry.subject.uri)!.label
    }
  }))
}

export async function discoverInboxSharedQuestionnaires (
  store: LiveStore,
  me: NamedNode
): Promise<SharedQuestionnaireEntry[]> {
  await load(store, me)
  const inbox = store.any(me, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode' || !store.fetcher) return []

  await load(store, inbox)
  const notifications = namedNodes(store.each(inbox, ldp('contains'), undefined, inbox.doc()))
  const entries = new Map<string, { entry: SharedQuestionnaireEntry, created: string }>()
  await Promise.all(notifications.map(async notification => {
    try {
      await load(store, notification)
      if (!store.holds(notification, rdf('type'), quiz('QuestionnaireShare'), notification.doc())) return
      const subject = store.any(notification, quiz('sharedQuestionnaire'), undefined, notification.doc())
      if (subject?.termType !== 'NamedNode') return
      const questionnaireSubject = subject as NamedNode
      let publishedSubject = questionnaireSubject
      let unavailableReason: string | undefined
      try {
        await load(store, questionnaireSubject)
        publishedSubject = await publishedQuestionnaireForTake(store, questionnaireSubject)
      } catch (error) {
        unavailableReason = sharedQuestionnaireLoadFailure(error)
      }
      const creator = store.any(notification, quiz('sharedBy'), undefined, notification.doc())
      const questionnaire = entriesFromSubjects(store, [publishedSubject], new Map())[0] ?? {
        subject: publishedSubject,
        title: store.anyValue(notification, dct('title'), undefined, notification.doc()) ?? 'Shared questionnaire',
        description: '',
        kind: 'quiz' as const,
        questionCount: 0,
        indexes: { public: false, private: false }
      }
      const creatorNode = creator?.termType === 'NamedNode' ? creator as NamedNode : undefined
      const created = store.anyValue(notification, dct('created'), undefined, notification.doc()) ?? ''
      const entry = {
        ...questionnaire,
        notification,
        notificationId: store.anyValue(notification, quiz('notificationId'), undefined, notification.doc()) ?? notification.uri,
        created,
        read: isInboxNotificationRead(store, notification),
        unavailableReason,
        sharedBy: {
          uri: creatorNode?.uri ?? '',
          label: creatorNode ? labelFor(store, creatorNode) : 'Someone'
        }
      }
      const existing = entries.get(entry.subject.uri)
      if (!existing || created > existing.created) {
        entries.set(entry.subject.uri, { entry, created })
      }
    } catch {
      // Ignore malformed or unavailable inbox items without hiding other shares.
    }
  }))
  return [...entries.values()].map(({ entry }) => entry)
}

export async function discoverInboxQuestionnaireAccessRequests (
  store: LiveStore,
  me: NamedNode
): Promise<QuestionnaireAccessRequestNotification[]> {
  await load(store, me)
  const inbox = store.any(me, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode' || !store.fetcher) return []
  await load(store, inbox)
  const notifications = namedNodes(store.each(inbox, ldp('contains'), undefined, inbox.doc()))
  const results = await Promise.allSettled(notifications.map(async notification => {
    try {
      await load(store, notification)
      if (!store.holds(notification, rdf('type'), quiz('QuestionnaireAccessRequest'), notification.doc())) return undefined
      const requester = store.any(notification, quiz('requestedBy'), undefined, notification.doc())
      if (requester?.termType !== 'NamedNode') return undefined
      const requesterNode = requester as NamedNode
      return {
        uri: notification.uri,
        requesterWebId: requesterNode.uri,
        resourceKey: store.anyValue(notification, quiz('resourceKey'), undefined, notification.doc()) ?? '',
        resourceLabel: store.anyValue(notification, quiz('resourceLabel'), undefined, notification.doc()) ?? 'Questionnaire access request',
        notificationId: store.anyValue(notification, quiz('notificationId'), undefined, notification.doc()) ?? notification.uri,
        created: store.anyValue(notification, dct('created'), undefined, notification.doc()) ?? '',
        read: isInboxNotificationRead(store, notification)
      } satisfies QuestionnaireAccessRequestNotification
    } catch {
      // Ignore malformed or unavailable inbox items without hiding valid requests.
      return undefined
    }
  }))
  const requests = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
  return requests.sort((a, b) => b.created.localeCompare(a.created))
}

export async function storeSharedQuestionnaire (
  store: LiveStore,
  me: NamedNode,
  workspaceUrl: string,
  entry: SharedQuestionnaireEntry
): Promise<void> {
  const registry = sym(`${trailingSlash(workspaceUrl)}learning-library.ttl`)
  const registryDoc = registry.doc()
  await createDocumentIfMissing(store, registryDoc, `
@prefix dct: <http://purl.org/dc/terms/> .
@prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
<#this> a quiz:LearningLibrary ;
    dct:creator <${me.uri}> .
`)
  await load(store, registry)
  const existing = namedNodes(store.each(undefined, quiz('sharedQuestionnaire'), entry.subject, registryDoc))
  if (existing.length) return

  const item = sym(`${registryDoc.uri}#saved-${encodeURIComponent(entry.subject.uri).replace(/%/g, '')}`)
  const statements = [
    st(item, rdf('type'), quiz('SavedQuestionnaire'), registryDoc),
    st(item, quiz('sharedQuestionnaire'), entry.subject, registryDoc),
    st(item, dct('created'), literal(new Date().toISOString()), registryDoc)
  ]
  if (entry.notification) statements.push(st(item, quiz('sourceNotification'), entry.notification, registryDoc))
  if (!store.updater) throw new Error('Unable to store this questionnaire: no Pod updater is available.')
  await store.updater.update([], statements)
}

async function loadStoredUris (
  store: LiveStore,
  registryUrl: string,
  predicateName: string
): Promise<Set<string>> {
  const missing = missingStoredRegistries.get(store)
  if (missing?.has(registryUrl)) return new Set()
  const registry = sym(registryUrl)
  const predicate = quiz(predicateName)
  try {
    await load(store, registry)
  } catch (error) {
    const failure = error as { status?: number, response?: { status?: number } }
    if (failure.status === 404 || failure.response?.status === 404) {
      const current = missing ?? new Set<string>()
      current.add(registryUrl)
      missingStoredRegistries.set(store, current)
      return new Set()
    }
    throw error
  }
  return new Set(
    store.statementsMatching(undefined, predicate, undefined, registry.doc())
      .flatMap(statement => statement.object.termType === 'NamedNode' ? [statement.object.uri] : [])
  )
}

export async function loadStoredQuestionnaireUris (
  store: LiveStore,
  workspaceUrl: string
): Promise<Set<string>> {
  const root = trailingSlash(workspaceUrl)
  const legacy = await loadStoredUris(store, `${root}shared-questionnaires.ttl`, 'sharedQuestionnaire')
  let library = new Set<string>()
  try {
    library = await loadStoredUris(store, `${root}learning-library.ttl`, 'sharedQuestionnaire')
  } catch (error) {
    const failure = error as { status?: number, response?: { status?: number } }
    const status = failure.status ?? failure.response?.status
    if (status === 401 || status === 403) throw error
    console.warn(`Unable to load optional learning library registry: ${error instanceof Error ? error.message : String(error)}`)
  }
  return new Set([...legacy, ...library])
}

export async function loadStoredStudyDeckUris (
  store: LiveStore,
  workspaceUrl: string
): Promise<Set<string>> {
  return loadStoredUris(
    store,
    `${trailingSlash(workspaceUrl)}learning-library.ttl`,
    'sharedStudyDeck'
  )
}

export async function storeSharedStudyDeck (
  store: LiveStore,
  me: NamedNode,
  workspaceUrl: string,
  entry: SharedStudyDeckEntry
): Promise<void> {
  const registry = sym(`${trailingSlash(workspaceUrl)}learning-library.ttl`)
  const registryDoc = registry.doc()
  await createDocumentIfMissing(store, registryDoc, `
@prefix dct: <http://purl.org/dc/terms/> .
@prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
<#this> a quiz:LearningLibrary ;
    dct:creator <${me.uri}> .
`)
  await load(store, registry)
  const deck = sym(entry.uri)
  if (store.each(undefined, quiz('sharedStudyDeck'), deck, registryDoc).length) return
  const item = sym(`${registryDoc.uri}#saved-${encodeURIComponent(entry.uri).replace(/%/g, '')}`)
  if (!store.updater) throw new Error('Unable to store this study deck: no Pod updater is available.')
  await store.updater.update([], [
    st(item, rdf('type'), quiz('SavedStudyDeck'), registryDoc),
    st(item, quiz('sharedStudyDeck'), deck, registryDoc),
    st(item, dct('created'), literal(new Date().toISOString()), registryDoc)
  ])
}

export async function discoverInboxSharedStudyDecks (
  store: LiveStore,
  me: NamedNode
): Promise<SharedStudyDeckEntry[]> {
  await load(store, me)
  const inbox = store.any(me, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode' || !store.fetcher) return []
  await load(store, inbox)
  const notifications = namedNodes(store.each(inbox, ldp('contains'), undefined, inbox.doc()))
  const entries = new Map<string, { entry: SharedStudyDeckEntry, created: string }>()
  await Promise.all(notifications.map(async notification => {
    try {
      await load(store, notification)
      if (!store.holds(notification, rdf('type'), quiz('StudyDeckShare'), notification.doc())) return
      const target = store.any(notification, quiz('sharedStudyDeck'), undefined, notification.doc())
      if (target?.termType !== 'NamedNode') return
      const deck = target as NamedNode
      let unavailableReason: string | undefined
      try {
        await load(store, deck)
      } catch {
        unavailableReason = 'These study cards are no longer available. Ask the sender to reshare them.'
      }
      const creator = store.any(notification, quiz('sharedBy'), undefined, notification.doc())
      const creatorNode = creator?.termType === 'NamedNode' ? creator as NamedNode : undefined
      const created = store.anyValue(notification, dct('created'), undefined, notification.doc()) ?? ''
      const entry: SharedStudyDeckEntry = {
        uri: deck.uri,
        title: store.anyValue(sym(`${deck.uri}#deck`), quiz('name'), undefined, deck.doc()) ??
          store.anyValue(notification, dct('title'), undefined, notification.doc()) ?? 'Study cards',
        cardCount: unavailableReason ? 0 : store.each(sym(`${deck.uri}#deck`), quiz('studyCard'), undefined, deck.doc()).length,
        notification,
        notificationId: store.anyValue(notification, quiz('notificationId'), undefined, notification.doc()) ?? notification.uri,
        created,
        read: isInboxNotificationRead(store, notification),
        unavailableReason,
        sharedBy: {
          uri: creatorNode?.uri ?? '',
          label: creatorNode ? labelFor(store, creatorNode) : 'Someone'
        }
      }
      const previous = entries.get(deck.uri)
      if (!previous || created > previous.created) entries.set(deck.uri, { entry, created })
    } catch {
      // Ignore unavailable or malformed inbox items without hiding other shares.
    }
  }))
  return [...entries.values()].map(({ entry }) => entry)
}

export async function sendQuestionnaireShareNotification (
  store: LiveStore,
  sender: NamedNode,
  recipient: NamedNode,
  questionnaire: NamedNode,
  title?: string
): Promise<void> {
  if (!store.fetcher) throw new Error('Unable to notify the recipient: no Solid fetcher is available.')
  await load(store, recipient)
  const inbox = store.any(recipient, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode') {
    throw new Error('The recipient profile does not advertise an inbox.')
  }

  const notification = `
@prefix dct: <http://purl.org/dc/terms/> .
@prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
<> a quiz:QuestionnaireShare ;
    quiz:sharedQuestionnaire <${questionnaire.uri}> ;
    quiz:sharedBy <${sender.uri}> ;
    ${title?.trim() ? `dct:title "${escapeTurtleLiteral(title.trim())}" ;` : ''}
    quiz:notificationId "${createNotificationId()}" ;
    quiz:notificationVersion 1 ;
    quiz:read false ;
    dct:created "${new Date().toISOString()}"^^<http://www.w3.org/2001/XMLSchema#dateTime> .
`
  const response = await store.fetcher.webOperation('POST', inbox.uri, {
    data: notification,
    contentType: 'text/turtle'
  })
  if (!response.ok) throw new Error(`Unable to send questionnaire notification: HTTP ${response.status}`)
}

export async function sendDocumentShareNotification (
  store: LiveStore,
  sender: NamedNode,
  recipient: NamedNode,
  document: NamedNode,
  title?: string
): Promise<void> {
  if (!store.fetcher) throw new Error('Unable to notify the recipient: no Solid fetcher is available.')
  await load(store, recipient)
  const inbox = store.any(recipient, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode') throw new Error('The recipient profile does not advertise an inbox.')
  const notification = `
@prefix dct: <http://purl.org/dc/terms/> .
@prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
<> a quiz:DocumentShare ;
    quiz:sharedDocument <${document.uri}> ;
    quiz:sharedBy <${sender.uri}> ;
    ${title?.trim() ? `dct:title "${escapeTurtleLiteral(title.trim())}" ;` : ''}
    quiz:notificationId "${createNotificationId()}" ;
    quiz:notificationVersion 1 ;
    quiz:read false ;
    dct:created "${new Date().toISOString()}"^^<http://www.w3.org/2001/XMLSchema#dateTime> .
`
  const response = await store.fetcher.webOperation('POST', inbox.uri, {
    data: notification,
    contentType: 'text/turtle'
  })
  if (!response.ok) throw new Error(`Unable to send document notification: HTTP ${response.status}`)
}

export async function sendQuestionnaireAccessRequestNotification (
  store: LiveStore,
  sender: NamedNode,
  recipient: NamedNode,
  resourceKey: string,
  resourceLabel: string
): Promise<void> {
  if (!store.fetcher) throw new Error('Unable to notify the administrator: no Solid fetcher is available.')
  await load(store, recipient)
  const inbox = store.any(recipient, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode') {
    throw new Error('The administrator profile does not advertise an inbox.')
  }
  const notification = `
 @prefix dct: <http://purl.org/dc/terms/> .
 @prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
 @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
 <> a quiz:QuestionnaireAccessRequest ;
     quiz:requestedBy <${sender.uri}> ;
     quiz:resourceKey "${resourceKey}" ;
     quiz:resourceLabel "${resourceLabel}" ;
     quiz:notificationId "${createNotificationId()}" ;
     quiz:notificationVersion 1 ;
     quiz:read false ;
     dct:created "${new Date().toISOString()}"^^xsd:dateTime .
 `
  const response = await store.fetcher.webOperation('POST', inbox.uri, {
    data: notification,
    contentType: 'text/turtle'
  })
  if (!response.ok) throw new Error(`Unable to send access-request notification: HTTP ${response.status}`)
}

export async function sendStudyDeckShareNotification (
  store: LiveStore,
  sender: NamedNode,
  recipient: NamedNode,
  deck: NamedNode
): Promise<void> {
  if (!store.fetcher) throw new Error('Unable to notify the recipient: no Solid fetcher is available.')
  await load(store, recipient)
  const inbox = store.any(recipient, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode') throw new Error('The recipient profile does not advertise an inbox.')
  const response = await store.fetcher.webOperation('POST', inbox.uri, {
    data: `
@prefix dct: <http://purl.org/dc/terms/> .
@prefix quiz: <https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
<> a quiz:StudyDeckShare ;
    quiz:sharedStudyDeck <${deck.uri}> ;
    quiz:sharedBy <${sender.uri}> ;
    quiz:notificationId "${createNotificationId()}" ;
    quiz:notificationVersion 1 ;
    quiz:read false ;
    dct:created "${new Date().toISOString()}"^^<http://www.w3.org/2001/XMLSchema#dateTime> .
`,
    contentType: 'text/turtle'
  })
  if (!response.ok) throw new Error(`Unable to send study-card notification: HTTP ${response.status}`)
}

async function hasQuestionnaireShareNotification (
  store: LiveStore,
  recipient: NamedNode,
  sender: NamedNode,
  questionnaire: NamedNode
): Promise<boolean> {
  await load(store, recipient)
  const inbox = store.any(recipient, ldp('inbox')) as NamedNode | undefined
  if (inbox?.termType !== 'NamedNode') return false
  await load(store, inbox)
  const notifications = namedNodes(store.each(inbox, ldp('contains'), undefined, inbox.doc()))
  for (const notification of notifications) {
    try {
      await load(store, notification)
    } catch {
      continue
    }
    if (store.holds(notification, rdf('type'), quiz('QuestionnaireShare'), notification.doc()) &&
      store.holds(notification, quiz('sharedQuestionnaire'), questionnaire, notification.doc()) &&
      store.holds(notification, quiz('sharedBy'), sender, notification.doc())) return true
  }
  return false
}

export async function migrateQuestionnaireShareNotifications (
  store: LiveStore,
  sender: NamedNode,
  recipients: NamedNode[],
  publishedQuestionnaires: QuestionnaireEntry[],
  forceResend = false
): Promise<{ sent: number, skipped: number, failed: string[] }> {
  const result = { sent: 0, skipped: 0, failed: [] as string[] }
  for (const recipient of [...new Map(recipients.map(recipient => [recipient.uri, recipient])).values()]) {
    for (const entry of publishedQuestionnaires) {
      try {
        if (!forceResend && await hasQuestionnaireShareNotification(store, recipient, sender, entry.subject)) {
          result.skipped += 1
          continue
        }
        await sendQuestionnaireShareNotification(store, sender, recipient, entry.subject, entry.title)
        result.sent += 1
      } catch (error) {
        result.failed.push(`${recipient.uri} / ${entry.title}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  return result
}

export function isPublishedQuestionnaire (store: LiveStore, subject: NamedNode): boolean {
  return Boolean(
    (store.holds(subject, rdf('type'), questionairePredicates.questionnaire.quizType, subject.doc()) ||
      store.holds(subject, rdf('type'), questionairePredicates.questionnaire.surveyType, subject.doc()) ||
      store.holds(subject, rdf('type'), questionairePredicates.questionnaire.learningModuleType, subject.doc())) &&
    store.holds(subject, questionairePredicates.questionnaire.status, literal('Published'), subject.doc())
  )
}

export async function publishedQuestionnaireForTake (store: LiveStore, subject: NamedNode): Promise<NamedNode> {
  return resolvePublishedQuestionnaire(store, subject, false)
}

async function resolvePublishedQuestionnaire (
  store: LiveStore,
  subject: NamedNode,
  requireAllVersions: boolean,
  onVersionLoadFailure?: (error: unknown) => void,
  loadVersion = (version: NamedNode) => requireAllVersions ? loadFresh(store, version) : load(store, version)
): Promise<NamedNode> {
  const versions = namedNodes(store.each(subject, dct('hasVersion'), undefined, subject.doc()))
  if (!versions.length && isPublishedQuestionnaire(store, subject)) return subject
  const results = await Promise.allSettled(versions.map(loadVersion))
  const failure = results.find(result => result.status === 'rejected')
  if (requireAllVersions && failure?.status === 'rejected') {
    onVersionLoadFailure?.(failure.reason)
    throw failure.reason
  }
  const publishedVersions = versions.filter((version, index) =>
    results[index].status === 'fulfilled' && isPublishedQuestionnaire(store, version)
  )
  if (!publishedVersions.length) {
    if (failure?.status === 'rejected') throw failure.reason
    throw new UnpublishedQuestionnaireError('This questionnaire does not advertise a published version.')
  }
  if (requireAllVersions && publishedVersions.length > 1) {
    const dates = publishedVersions.map(version => Date.parse(publishedDate(store, version)))
    if (dates.some(date => !Number.isFinite(date)) || new Set(dates).size !== dates.length) {
      const error = new Error('Published versions do not have distinct, valid creation dates.')
      onVersionLoadFailure?.(error)
      throw error
    }
  }
  return publishedVersions.sort((left, right) => {
    const difference = Date.parse(publishedDate(store, right)) - Date.parse(publishedDate(store, left))
    return Number.isNaN(difference)
      ? publishedDate(store, right).localeCompare(publishedDate(store, left))
      : difference
  })[0]
}

export async function ownPublishedQuestionnaires (
  store: LiveStore,
  subjects: Iterable<NamedNode>,
  onVersionLoadFailure?: (subject: NamedNode, error: unknown) => void,
  // Share only across passes of one refresh, never across refreshes or users.
  documents = new Map<string, Promise<void>>()
): Promise<QuestionnaireEntry[]> {
  const published = new Map<string, NamedNode>()
  const unavailableParents = new Set<string>()
  const unavailableParentDocuments = new Set<string>()
  const candidates = [...subjects]
  const loadOnce = (subject: NamedNode) => {
    const uri = subject.doc().uri
    let pending = documents.get(uri)
    if (!pending) {
      pending = loadFresh(store, subject)
      documents.set(uri, pending)
    }
    return pending
  }
  const loads = await Promise.allSettled(candidates.map(loadOnce))
  const verifyCandidate = async (subject: NamedNode, index: number) => {
    let root = subject
    let reported = false
    const snapshotParent = subject.doc().uri.match(/^(.*\/)published\/[^/]+\/index\.ttl$/)
    const parentDocument = snapshotParent ? sym(`${snapshotParent[1]}index.ttl`) : undefined
    try {
      const loadResult = loads[index]
      if (loadResult.status === 'rejected') {
        const parent = namedNodes(store.each(undefined, dct('hasVersion'), subject))
          .find(candidate => store.holds(candidate, dct('hasVersion'), subject, candidate.doc()))
        unavailableParents.add(parent?.uri ?? subject.uri)
        if (parentDocument) unavailableParentDocuments.add(parentDocument.uri)
        if (onVersionLoadFailure) onVersionLoadFailure(subject, loadResult.reason)
        else console.error('Unable to load questionnaire', subject.uri, loadResult.reason)
        return
      }
      let parent = namedNodes(store.each(undefined, dct('hasVersion'), subject))
        .find(candidate => store.holds(candidate, dct('hasVersion'), subject, candidate.doc()))
      if (!parent && parentDocument) {
        try {
          await loadOnce(parentDocument)
          parent = namedNodes(store.each(undefined, dct('hasVersion'), subject))
            .find(candidate => store.holds(candidate, dct('hasVersion'), subject, candidate.doc()))
          if (!parent) throw new Error('The published version is not linked from its questionnaire.')
        } catch (error) {
          unavailableParentDocuments.add(parentDocument.uri)
          if (onVersionLoadFailure) onVersionLoadFailure(subject, error)
          else console.error('Unable to verify the parent questionnaire', subject.uri, error)
          return
        }
      }
      root = parent ?? subject
      if (parent) {
        try {
          await loadOnce(parent)
        } catch (error) {
          unavailableParents.add(parent.uri)
          if (onVersionLoadFailure) onVersionLoadFailure(parent, error)
          else console.error('Unable to load questionnaire', parent.uri, error)
          return
        }
      }
      const version = await resolvePublishedQuestionnaire(store, root, true, error => {
        reported = true
        unavailableParents.add(root.uri)
        if (onVersionLoadFailure) onVersionLoadFailure(root, error)
        else console.error('Unable to verify the latest published questionnaire', root.uri, error)
      }, loadOnce)
      const versionParent = (store.each(undefined, dct('hasVersion'), version) as NamedNode[])
        .find(candidate => candidate.termType === 'NamedNode' &&
          store.holds(candidate, dct('hasVersion'), version, candidate.doc()))
      const key = versionParent?.uri ?? version.uri
      const existing = published.get(key)
      if (!existing || publishedDate(store, version) > publishedDate(store, existing)) {
        published.set(key, version)
      }
    } catch (error) {
      if (!(error instanceof UnpublishedQuestionnaireError) && !reported) {
        unavailableParents.add(root.uri)
        if (onVersionLoadFailure) onVersionLoadFailure(root, error)
        else console.error('Unable to verify the latest published questionnaire', root.uri, error)
      }
    }
  }
  for (let offset = 0; offset < candidates.length; offset += 6) {
    await Promise.all(candidates.slice(offset, offset + 6).map((subject, index) => verifyCandidate(subject, offset + index)))
  }
  return entriesFromSubjects(store, [...published.entries()]
    .filter(([parent]) => !unavailableParents.has(parent) && !unavailableParentDocuments.has(sym(parent).doc().uri))
    .map(([, version]) => version), new Map())
}

function publishedDate (store: LiveStore, subject: NamedNode): string {
  return store.anyValue(subject, dct('created'), undefined, subject.doc()) ?? ''
}

export async function addToTypeIndex (
  store: LiveStore,
  me: NamedNode,
  subject: NamedNode,
  kind: keyof QuestionnaireIndexStatus
): Promise<void> {
  await load(store, me)
  const index = store.any(me, solid(`${kind}TypeIndex`)) as NamedNode | undefined
  if (!index || index.termType !== 'NamedNode') {
    throw new Error(`Your profile does not advertise a ${kind} type index.`)
  }
  if (!store.fetcher || !store.updater) throw new Error('Your Solid session cannot update a type index.')
  await load(store, index)

  const existing = store.each(undefined, solid('forClass'), questionnaireClass, index.doc())
    .find(registration =>
      store.holds(registration, rdf('type'), solid('TypeRegistration'), index.doc()) &&
      store.holds(registration, solid('instance'), subject, index.doc()))
  if (existing) return

  const fragment = `questionnaire-${encodeURIComponent(subject.doc().uri).replace(/%/g, '')}`
  const registration = sym(`${index.doc().uri}#${fragment}`)
  const insertions = [
    st(registration, rdf('type'), solid('TypeRegistration'), index.doc()),
    st(registration, solid('forClass'), questionnaireClass, index.doc()),
    st(registration, solid('instance'), subject, index.doc())
  ].filter(statement => !store.holds(statement.subject, statement.predicate, statement.object, statement.why))
  if (insertions.length) await store.updater.update([], insertions)
}

export async function findQuestionnaireWorkspace (store: LiveStore, me: NamedNode): Promise<string | undefined> {
  await load(store, me)
  const preferences = store.any(me, pim('preferencesFile')) as NamedNode | undefined
  if (preferences?.termType === 'NamedNode') {
    await load(store, preferences)
    const existing = (store.each(me, space('workspace'), undefined, preferences.doc()) as any[])
      .find(workspace => {
        const prefix = store.any(workspace, space('uriPrefix'), undefined, preferences.doc()) as NamedNode | undefined
        const prefixUri = prefix?.value
        if (!prefixUri) return false
        const path = prefixUri.split('#', 1)[0].replace(/\/+$/, '')
        const workspaceName = decodeURIComponent(path.slice(path.lastIndexOf('/') + 1))
        return workspaceName.toLowerCase() === 'questionnaires'
      })
    const existingPrefix = existing && store.any(existing, space('uriPrefix'), undefined, preferences.doc()) as NamedNode | undefined
    if (existingPrefix?.value) return trailingSlash(existingPrefix.value)
  }
  return undefined
}

export async function ensureQuestionnaireWorkspace (store: LiveStore, me: NamedNode): Promise<string> {
  const existing = await findQuestionnaireWorkspace(store, me)
  if (existing) return existing
  await load(store, me)
  const preferences = store.any(me, pim('preferencesFile')) as NamedNode | undefined

  const storage = store.any(me, pim('storage')) as NamedNode | undefined
  if (!storage || storage.termType !== 'NamedNode') throw new Error('Your Pod profile does not advertise a storage container.')
  const container = `${trailingSlash(storage.uri)}Questionnaires/`
  await createContainerIfMissing(store, container)

  if (preferences?.termType === 'NamedNode' && store.updater) {
    const workspace = sym(`${preferences.doc().uri}#questionnaires-workspace`)
    const insertions = [
      st(me, space('workspace'), workspace, preferences.doc()),
      st(workspace, space('uriPrefix'), literal(container), preferences.doc())
    ].filter(statement => !store.holds(statement.subject, statement.predicate, statement.object, statement.why))
    if (insertions.length) await store.updater.update([], insertions)
  }
  return container
}

export async function questionnairesInWorkspace (store: LiveStore, workspaceUrl: string): Promise<NamedNode[]> {
  const container = sym(trailingSlash(workspaceUrl))
  await load(store, container)
  const children = namedNodes(store.each(container, ldp('contains')))
  const indexCandidates = children
    .filter(term => /\/index\.ttl$/.test(term.uri))
    .map(index => sym(`${index.uri}#this`))
  const candidates = [
    ...indexCandidates
  ]
  const candidatesByUri = new Map(candidates.map(candidate => [candidate.uri, candidate]))
  const questionnaires: NamedNode[] = []
  await Promise.all(Array.from(candidatesByUri.values()).map(async subject => {
    try {
      await load(store, subject)
      if (store.holds(subject, rdf('type'), questionnaireClass, subject.doc())) questionnaires.push(subject)
    } catch {
      // A workspace may hold arbitrary folders; they are not questionnaire packages.
    }
  }))
  const uniqueQuestionnaires = new Map(questionnaires.map(subject => [subject.uri, subject]))
  questionnaires.splice(0, questionnaires.length, ...uniqueQuestionnaires.values())
  const found = new Set(uniqueQuestionnaires.keys())
  const crawl = await crawlQuestionnaireContainers(
    [container.uri],
    async url => {
      const nestedContainer = sym(trailingSlash(url))
      await load(store, nestedContainer)
      const nestedChildren = namedNodes(store.each(nestedContainer, ldp('contains')))
        .filter(term => term.uri.endsWith('/'))
        .map(term => term.uri)
      const index = namedNodes(store.each(nestedContainer, ldp('contains')))
        .find(term => term.uri === `${nestedContainer.uri}index.ttl`)
      const subject = index ? sym(`${index.uri}#this`) : undefined
      if (!subject) return { children: nestedChildren }
      try {
        await load(store, subject)
        const isQuestionnaire = store.holds(subject, rdf('type'), questionnaireClass, subject.doc())
        const packageFolders = ['draft/', 'images/', 'published/'].map(path => nestedContainer.uri + path)
        return {
          children: isQuestionnaire ? nestedChildren.filter(child => !packageFolders.includes(child)) : nestedChildren,
          questionnaire: isQuestionnaire ? subject : undefined
        }
      } catch {
        return { children: nestedChildren }
      }
    },
    subject => {
      if (!found.has(subject.uri)) {
        found.add(subject.uri)
        questionnaires.push(subject)
      }
    },
    { maxContainers: 500, concurrency: 4, timeoutMs: 10_000 }
  )
  if (crawl.warnings.length && questionnaires.length === 0) {
    return []
  }
  return questionnaires
}

export function entriesFromSubjects (
  store: LiveStore,
  subjects: Iterable<NamedNode>,
  statuses: Map<string, QuestionnaireIndexStatus>
): QuestionnaireEntry[] {
  const unique = new Map<string, NamedNode>()
  for (const subject of subjects) unique.set(subject.uri, subject)
  return [...unique.values()].map(subject => ({
    subject,
    title: labelFor(store, subject),
    description: store.any(subject, dct('description'))?.value ?? '',
    kind: store.holds(subject, rdf('type'), questionairePredicates.questionnaire.learningModuleType, subject.doc())
      ? 'learning-module' as const
      : store.holds(subject, rdf('type'), schema('Quiz'), subject.doc()) ? 'quiz' as const : 'survey' as const,
    questionCount: store.each(subject, disco('question')).length,
    indexes: statuses.get(subject.uri) ?? { public: false, private: false }
  })).sort((left, right) => left.title.localeCompare(right.title))
}

export async function loadQuestionnaireMetrics (
  store: LiveStore,
  subject: NamedNode
): Promise<{ questionCount: number }> {
  await load(store, subject)
  let statements = store.statementsMatching(
    subject,
    questionairePredicates.questionnaire.question,
    undefined,
    subject.doc()
  )
  if (statements.length === 0) {
    const baseUrl = trailingSlash(subject.doc().uri.replace(/index\.ttl$/, ''))
    const draft = sym(`${baseUrl}draft.ttl`)
    await load(store, draft)
    statements = store.statementsMatching(
      draft,
      questionairePredicates.questionnaire.question,
      undefined,
      draft.doc()
    )
  }
  return { questionCount: statements.length }
}

export async function crawlQuestionnaireContainers (
  roots: string[],
  readContainer: (url: string) => Promise<{ children: string[], questionnaire?: NamedNode }>,
  onFound: (subject: NamedNode) => void,
  options: { maxContainers?: number, concurrency?: number, timeoutMs?: number } = {}
): Promise<CrawlResult> {
  const maxContainers = options.maxContainers ?? 200
  const concurrency = options.concurrency ?? 4
  const timeoutMs = options.timeoutMs ?? 12_000
  const queued = new Set(roots.map(trailingSlash))
  const queue = [...queued]
  const visited = new Set<string>()
  const found = new Map<string, NamedNode>()
  const warnings: string[] = []

  const visit = async (url: string): Promise<void> => {
    visited.add(url)
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        readContainer(url),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Timed out')), timeoutMs)
        })
      ])
      if (result.questionnaire && !found.has(result.questionnaire.uri)) {
        found.set(result.questionnaire.uri, result.questionnaire)
        onFound(result.questionnaire)
      }
      for (const child of result.children) {
        const normalized = trailingSlash(child)
        if (!queued.has(normalized)) {
          queued.add(normalized)
          queue.push(normalized)
        }
      }
    } catch (error) {
      warnings.push(`${url}: ${error instanceof Error ? error.message : 'could not be read'}`)
    } finally {
      clearTimeout(timeout)
    }
  }
  const active = new Set<Promise<void>>()
  while (active.size || (queue.length && visited.size < maxContainers && concurrency > 0)) {
    while (queue.length && active.size < concurrency && visited.size < maxContainers) {
      const task = visit(queue.shift()!).finally(() => active.delete(task))
      active.add(task)
    }
    await Promise.race(active)
  }
  if (queue.length && visited.size >= maxContainers) {
    warnings.push(`Stopped after ${maxContainers} containers; results may be incomplete.`)
  }
  return { subjects: [...found.values()], warnings, scanned: visited.size }
}
