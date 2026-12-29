import { graph, literal, Namespace, parse, serialize, sym, type LiveStore, type NamedNode } from 'rdflib'
import { createContainerIfMissing, ensureTrailingSlash } from './types'

const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const dct = Namespace('http://purl.org/dc/terms/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')

export interface StudyModuleProgress {
  moduleUri: string
  progressDocument: NamedNode
  completedSteps: string[]
}

async function progressDocument (workspaceUrl: string, moduleUri: string): Promise<NamedNode> {
  let key = encodeURIComponent(moduleUri).replace(/%/g, '_')
  // Keep existing progress URLs when they fit. Hash longer module URLs to get a stable filename within the Pod's limit.
  if (`${key}.ttl`.length > 255) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(moduleUri))
    key = `sha256-${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`
  }
  return sym(`${ensureTrailingSlash(workspaceUrl)}study-module-progress/${key}.ttl`)
}

export async function loadStudyModuleProgress (
  store: LiveStore, user: NamedNode, workspaceUrl: string, moduleUri: string
): Promise<StudyModuleProgress> {
  if (!store.fetcher) throw new Error('Missing fetcher on Study Module progress store.')
  const document = await progressDocument(workspaceUrl, moduleUri)
  let response
  try {
    response = await store.fetcher.webOperation('GET', document.uri, {
      headers: { Accept: 'text/turtle' }, cache: 'no-cache'
    })
  } catch (error) {
    const status = (error as { status?: number, response?: { status?: number } })?.response?.status ??
      (error as { status?: number })?.status
    if (status === 404) return { moduleUri, progressDocument: document, completedSteps: [] }
    throw new Error(`Unable to load Study Module progress: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (response.status === 404) return { moduleUri, progressDocument: document, completedSteps: [] }
  if (!response.ok) throw new Error(`Unable to load Study Module progress: HTTP ${response.status}`)
  if (response.responseText === undefined) throw new Error('The Pod did not return Study Module progress text.')
  const data = graph()
  parse(response.responseText, data, document.uri, 'text/turtle')
  const root = sym(`${document.uri}#progress`)
  const creator = data.any(root, dct('creator'), undefined, document)
  const module = data.anyValue(root, quiz('module'), undefined, document)
  if (!creator?.equals(user) || module !== moduleUri) throw new Error('Study Module progress belongs to another user or module.')
  return {
    moduleUri,
    progressDocument: document,
    completedSteps: data.each(root, quiz('completedStep'), undefined, document).map(value => value.value)
  }
}

export async function completeStudyModuleStep (
  store: LiveStore, user: NamedNode, progress: StudyModuleProgress, stepId: string
): Promise<StudyModuleProgress> {
  if (progress.completedSteps.includes(stepId)) return progress
  if (!store.fetcher) throw new Error('Missing fetcher on Study Module progress store.')
  const updated = { ...progress, completedSteps: [...progress.completedSteps, stepId] }
  const document = progress.progressDocument
  const root = sym(`${document.uri}#progress`)
  const data = graph()
  data.add(root, rdf('type'), quiz('StudyModuleProgress'), document)
  data.add(root, dct('creator'), user, document)
  data.add(root, quiz('module'), literal(progress.moduleUri), document)
  updated.completedSteps.forEach(id => data.add(root, quiz('completedStep'), literal(id), document))
  const container = document.uri.slice(0, document.uri.lastIndexOf('/') + 1)
  await createContainerIfMissing(store, container)
  const response = await store.fetcher.webOperation('PUT', document.uri, {
    data: serialize(document, data, document.uri, 'text/turtle') as string,
    contentType: 'text/turtle'
  })
  if (!response.ok) throw new Error(`Unable to save Study Module progress: HTTP ${response.status}`)
  return updated
}
