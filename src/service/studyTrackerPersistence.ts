import { graph, literal, Namespace, serialize, sym, type LiveStore, type NamedNode } from 'rdflib'
import { ensureQuestionnaireWorkspace } from '../standalone/library'
import { createContainerIfMissing, ensureTrailingSlash } from './types'

const wf = Namespace('http://www.w3.org/2005/01/wf/flow#')
const dc = Namespace('http://purl.org/dc/elements/1.1/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const questionnaire = Namespace('https://solidos.org/ns/questionnaire#')

export interface StudyTrackerTask {
  id: string
  date: string
  text: string
  completed: boolean
  subject?: string
  reminderTime?: string
  /** Resource associated with the task, such as the quiz it opens. */
  resource?: NamedNode
}

export interface StudyTrackerData {
  document: NamedNode
  tasks: StudyTrackerTask[]
}

const writes = new WeakMap<LiveStore, Promise<unknown>>()

// The Pod server can briefly restart (about 20 seconds); retry network failures
// across that window instead of failing the user's change immediately.
const networkRetryDelaysMs = [2_000, 4_000, 8_000, 16_000]
const unreachableMessage = 'Your Pod could not be reached. It may be restarting'

function isNetworkError (error: unknown): boolean {
  if (statusOf(error) === 999) return true
  const message = error instanceof Error ? error.message : String(error)
  return /failed to fetch|networkerror|load failed|network request failed/i.test(message)
}

async function withNetworkRetry<T> (operation: () => Promise<T>, action: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation()
    } catch (error) {
      if (!isNetworkError(error)) throw error
      const delay = networkRetryDelaysMs[attempt]
      if (delay === undefined) throw new Error(`${unreachableMessage}, so ${action}. Please try again in a minute.`)
      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }
}

function statusOf (error: unknown): number | undefined {
  const failure = error as { status?: number, response?: { status?: number } }
  return failure?.response?.status ?? failure?.status
}

function taskId (subject: NamedNode, document: NamedNode): string {
  const prefix = `${document.uri}#task-`
  if (!subject.uri.startsWith(prefix)) throw new Error('Invalid study tracker task URI.')
  return decodeURIComponent(subject.uri.slice(prefix.length))
}

function trackerDocument (workspaceUri: string): NamedNode {
  return sym(`${ensureTrailingSlash(workspaceUri)}study-tracker/index.ttl`)
}

async function locationFor (store: LiveStore, user: NamedNode): Promise<NamedNode> {
  if (!user || user.termType !== 'NamedNode') throw new Error('Sign in before loading your study tracker.')
  return trackerDocument(await ensureQuestionnaireWorkspace(store, user))
}

function readTasks (store: LiveStore, document: NamedNode): StudyTrackerTask[] {
  const tracker = sym(`${document.uri}#this`)
  return store.each(tracker, wf('task'), undefined, document)
    .filter((subject): subject is NamedNode => subject.termType === 'NamedNode')
    .map(subject => {
    const date = store.any(subject, wf('dateDue'), undefined, document)?.value ??
      store.any(subject, dc('date'), undefined, document)?.value
    const text = store.any(subject, dc('title'), undefined, document)?.value
    const taskSubject = store.any(subject, dc('subject'), undefined, document)?.value
    const reminderTime = store.any(subject, questionnaire('reminderTime'), undefined, document)?.value
    const resource = store.any(subject, dc('relation'), undefined, document)
    const state = store.any(subject, wf('state'), undefined, document)
    if (!date || !text || !state) throw new Error('Invalid study tracker task data.')
    return {
      id: taskId(subject, document),
      date,
      text,
      completed: state.equals(wf('Closed')),
      ...(taskSubject ? { subject: taskSubject } : {}),
      ...(reminderTime ? { reminderTime } : {}),
      ...(resource?.termType === 'NamedNode' ? { resource: sym(resource.value) } : {})
    }
    })
}

async function loadDocument (store: LiveStore, document: NamedNode): Promise<boolean> {
  if (!store.fetcher) throw new Error('The Solid fetcher is unavailable.')
  try {
    await store.fetcher.load(document, { force: true, clearPreviousData: true })
    return true
  } catch (error) {
    if (statusOf(error) === 404) return false
    throw new Error(`Unable to load study tracker at ${document.uri}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export async function loadStudyTracker (store: LiveStore, user: NamedNode): Promise<StudyTrackerData> {
  const document = await withNetworkRetry(() => locationFor(store, user), 'your study tracker could not be loaded')
  if (!await withNetworkRetry(() => loadDocument(store, document), 'your study tracker could not be loaded')) {
    return { document, tasks: [] }
  }
  const tracker = sym(`${document.uri}#this`)
  const author = store.any(tracker, dc('author'), undefined, document)
  if (author?.value !== user.uri) throw new Error('Study tracker belongs to a different user.')
  return { document, tasks: readTasks(store, document) }
}

function serializeTracker (
  document: NamedNode, user: NamedNode, tasks: readonly StudyTrackerTask[]
): string {
  const target = graph()
  const tracker = sym(`${document.uri}#this`)
  target.add(tracker, rdf('type'), wf('Tracker'), document)
  target.add(tracker, dc('author'), user, document)
  target.add(tracker, dc('created'), literal(new Date().toISOString()), document)
  target.add(tracker, wf('issueClass'), wf('Task'), document)
  target.add(tracker, wf('initialState'), wf('Open'), document)
  target.add(tracker, wf('stateStore'), document, document)
  tasks.forEach(task => {
    const subject = sym(`${document.uri}#task-${encodeURIComponent(task.id)}`)
    target.add(tracker, wf('task'), subject, document)
    target.add(subject, rdf('type'), wf('Task'), document)
    target.add(subject, wf('tracker'), tracker, document)
    target.add(subject, dc('title'), literal(task.text), document)
    target.add(subject, wf('dateDue'), literal(task.date), document)
    target.add(subject, dc('date'), literal(task.date), document)
    if (task.subject) target.add(subject, dc('subject'), literal(task.subject), document)
    if (task.reminderTime) target.add(subject, questionnaire('reminderTime'), literal(task.reminderTime), document)
    if (task.resource) target.add(subject, dc('relation'), task.resource, document)
    target.add(subject, wf('state'), task.completed ? wf('Closed') : wf('Open'), document)
  })
  return serialize(document, target, document.uri, 'text/turtle') as string
}

export async function saveStudyTracker (
  store: LiveStore, user: NamedNode, data: StudyTrackerData, tasks: readonly StudyTrackerTask[]
): Promise<StudyTrackerData> {
  const previous = writes.get(store) ?? Promise.resolve()
  const operation = previous.catch(() => undefined).then(() => withNetworkRetry(async () => {
    if (!store.fetcher) throw new Error('The Solid fetcher is unavailable.')
    const container = data.document.uri.slice(0, data.document.uri.lastIndexOf('/') + 1)
    await createContainerIfMissing(store, container)
    const response = await store.fetcher.webOperation('PUT', data.document.uri, {
      data: serializeTracker(data.document, user, tasks),
      contentType: 'text/turtle'
    })
    if (!response.ok) throw new Error(`Unable to save study tracker: HTTP ${response.status}`)
    store.removeDocument(data.document)
    await loadDocument(store, data.document)
    return { ...data, tasks: [...tasks] }
  }, 'your latest change was not saved'))
  writes.set(store, operation)
  try {
    return await operation
  } finally {
    if (writes.get(store) === operation) writes.delete(store)
  }
}
