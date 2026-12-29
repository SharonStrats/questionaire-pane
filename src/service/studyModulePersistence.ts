import { graph, literal, Namespace, serialize, sym, type LiveStore, type NamedNode } from 'rdflib'
import { createContainerIfMissing, ensureTrailingSlash } from './types'

const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const dct = Namespace('http://purl.org/dc/terms/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const schema = Namespace('https://schema.org/')

export interface StudyModuleStep {
  id: string
  title: string
  resource: NamedNode
  position: number
  completionRule: 'submitted' | 'opened'
}

export interface StudyModuleEntry {
  resource: NamedNode
  folderUrl: string
  title: string
  description: string
  status: string
  requireOrder: boolean
  steps: StudyModuleStep[]
  source?: NamedNode
  publishedResource?: NamedNode
}

function documentRoot (document: NamedNode): NamedNode {
  return sym(`${document.uri}#this`)
}

export function studyModuleStepTitle (uri: string, title?: string): string {
  if (title?.trim() && title.trim() !== uri) return title
  if (!URL.canParse(uri)) return 'Untitled step'
  const url = new URL(uri)
  if (!['http:', 'https:'].includes(url.protocol)) return 'Untitled step'
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[parts.length - 1] === 'index.ttl') parts.pop()
  const name = parts[parts.length - 1]
  if (!name) return 'Untitled step'
  try {
    return decodeURIComponent(name).trim() || 'Untitled step'
  } catch {
    return name
  }
}

function statusOf (error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const failure = error as { status?: number, response?: { status?: number } }
  return failure.response?.status ?? failure.status
}

async function loadDocument (store: LiveStore, document: NamedNode): Promise<boolean> {
  if (!store.fetcher) throw new Error('Missing fetcher on Study Module store.')
  try {
    await store.fetcher.load(document, { force: true, clearPreviousData: true })
    return true
  } catch (error) {
    if (statusOf(error) === 404) return false
    throw new Error(`Unable to load Study Module data at ${document.uri}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function validWorkspaceUrl (url: string): string {
  const parsed = new URL(url)
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.search || parsed.hash) {
    throw new Error('Study Modules require an absolute Pod HTTP(S) URL.')
  }
  return ensureTrailingSlash(parsed.href)
}

export async function createStudyModule (
  store: LiveStore,
  user: NamedNode,
  folderUrl: string,
  title: string,
  description: string,
  requireOrder: boolean,
  steps: Array<Pick<StudyModuleStep, 'title' | 'resource' | 'completionRule'>>
): Promise<StudyModuleEntry> {
  const base = ensureTrailingSlash(folderUrl)
  const resource = sym(`${base}index.ttl`)
  await createContainerIfMissing(store, base)
  const target = graph()
  const subject = documentRoot(resource)
  target.add(subject, rdf('type'), quiz('StudyModule'), resource)
  target.add(subject, dct('creator'), user, resource)
  target.add(subject, dct('title'), literal(title.trim()), resource)
  if (description.trim()) target.add(subject, dct('description'), literal(description.trim()), resource)
  target.add(subject, quiz('requireOrder'), literal(String(requireOrder)))
  target.add(subject, quiz('status'), literal('Draft'), resource)
  steps.forEach((step, index) => {
    const stepNode = sym(`${base}index.ttl#step-${index + 1}`)
    target.add(subject, quiz('step'), stepNode, resource)
    target.add(stepNode, rdf('type'), quiz('StudyModuleStep'), resource)
    target.add(stepNode, dct('title'), literal(step.title.trim()), resource)
    target.add(stepNode, dct('references'), step.resource, resource)
    target.add(stepNode, schema('position'), literal(String(index + 1)), resource)
    target.add(stepNode, quiz('completionRule'), literal(step.completionRule), resource)
  })
  if (!store.fetcher) throw new Error('Missing fetcher on Study Module store.')
  const response = await store.fetcher.webOperation('PUT', resource.uri, {
    data: serialize(resource, target, resource.uri, 'text/turtle') as string,
    contentType: 'text/turtle',
    headers: { 'If-None-Match': '*' }
  })
  if (!response.ok) throw new Error(`Unable to create Study Module: HTTP ${response.status}`)
  store.removeDocument(resource)
  for (const statement of target.statements) {
    store.add(statement.subject, statement.predicate, statement.object, resource)
  }
  return {
    resource,
    folderUrl: base,
    title: title.trim(),
    description: description.trim(),
    status: 'Draft',
    requireOrder,
    steps: steps.map((step, index) => ({ ...step, id: `${resource.uri}#step-${index + 1}`, position: index + 1 }))
  }
}

export async function updateStudyModule (
  store: LiveStore,
  user: NamedNode,
  existing: StudyModuleEntry,
  title: string,
  description: string,
  requireOrder: boolean,
  steps: Array<Pick<StudyModuleStep, 'title' | 'resource' | 'completionRule'>>
): Promise<StudyModuleEntry> {
  const resource = existing.resource
  const base = ensureTrailingSlash(existing.folderUrl)
  const target = graph()
  const subject = documentRoot(resource)
  target.add(subject, rdf('type'), quiz('StudyModule'), resource)
  target.add(subject, dct('creator'), user, resource)
  target.add(subject, dct('title'), literal(title.trim()), resource)
  if (description.trim()) target.add(subject, dct('description'), literal(description.trim()), resource)
  target.add(subject, quiz('requireOrder'), literal(String(requireOrder)))
  target.add(subject, quiz('status'), literal('Draft'), resource)
  steps.forEach((step, index) => {
    const stepNode = sym(`${resource.uri}#step-${index + 1}`)
    target.add(subject, quiz('step'), stepNode, resource)
    target.add(stepNode, rdf('type'), quiz('StudyModuleStep'), resource)
    target.add(stepNode, dct('title'), literal(step.title.trim()), resource)
    target.add(stepNode, dct('references'), step.resource, resource)
    target.add(stepNode, schema('position'), literal(String(index + 1)), resource)
    target.add(stepNode, quiz('completionRule'), literal(step.completionRule), resource)
  })
  if (!store.fetcher) throw new Error('Missing fetcher on Study Module store.')
  const response = await store.fetcher.webOperation('PUT', resource.uri, {
    data: serialize(resource, target, resource.uri, 'text/turtle') as string,
    contentType: 'text/turtle'
  })
  if (!response.ok) throw new Error(`Unable to update Study Module: HTTP ${response.status}`)
  store.removeDocument(resource)
  for (const statement of target.statements) store.add(statement.subject, statement.predicate, statement.object, resource)
  return {
    resource,
    folderUrl: base,
    title: title.trim(),
    description: description.trim(),
    status: 'Draft',
    requireOrder,
    steps: steps.map((step, index) => ({ ...step, id: `${resource.uri}#step-${index + 1}`, position: index + 1 }))
  }
}

export async function storeAssignedStudyModule (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  source: NamedNode
): Promise<StudyModuleEntry> {
  const existing = await loadStudyModules(store, user, workspaceUrl)
  const saved = existing.find(module => module.source?.uri === source.uri)
  if (saved) return saved
  if (!store.fetcher) throw new Error('Missing fetcher on Study Module store.')
  await store.fetcher.load(source.doc())
  const sourceDocument = source.doc()
  const sourceRoot = sym(`${sourceDocument.uri}#this`)
  const sourceSubject = store.holds(sourceRoot, rdf('type'), quiz('StudyModule'), sourceDocument)
    ? sourceRoot
    : source
  if (!store.holds(sourceSubject, rdf('type'), quiz('StudyModule'), sourceDocument)) {
    throw new Error('The assigned resource is not a Study Module.')
  }
  const title = store.anyValue(sourceSubject, dct('title'), undefined, sourceDocument) ?? 'Untitled Study Module'
  const description = store.anyValue(sourceSubject, dct('description'), undefined, sourceDocument) ?? ''
  const steps = store.each(sourceSubject, quiz('step'), undefined, sourceDocument)
    .filter((step): step is NamedNode => step.termType === 'NamedNode')
    .map(step => ({
      title: store.anyValue(step, dct('title'), undefined, sourceDocument),
      resource: store.any(step, dct('references'), undefined, sourceDocument),
      completionRule: store.anyValue(step, quiz('completionRule'), undefined, sourceDocument) === 'opened'
        ? 'opened' as const
        : 'submitted' as const
    }))
    .filter((step): step is typeof step & { resource: NamedNode } => step.resource?.termType === 'NamedNode')
    .map(step => ({ ...step, title: studyModuleStepTitle(step.resource.uri, step.title ?? undefined) }))
  const slug = title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'study-module'
  const folderUrl = `${ensureTrailingSlash(workspaceUrl)}study-modules/${slug}-${Date.now()}/`
  const resource = sym(`${folderUrl}index.ttl`)
  await createContainerIfMissing(store, `${ensureTrailingSlash(workspaceUrl)}study-modules/`)
  await createContainerIfMissing(store, folderUrl)
  const target = graph()
  const subject = documentRoot(resource)
  target.add(subject, rdf('type'), quiz('StudyModule'), resource)
  target.add(subject, dct('creator'), user, resource)
  target.add(subject, dct('source'), source, resource)
  target.add(subject, dct('title'), literal(title), resource)
  if (description) target.add(subject, dct('description'), literal(description), resource)
  target.add(subject, quiz('status'), literal('Assigned'), resource)
  steps.forEach((step, index) => {
    const stepNode = sym(`${resource.uri}#step-${index + 1}`)
    target.add(subject, quiz('step'), stepNode, resource)
    target.add(stepNode, rdf('type'), quiz('StudyModuleStep'), resource)
    target.add(stepNode, dct('title'), literal(step.title), resource)
    target.add(stepNode, dct('references'), step.resource, resource)
    target.add(stepNode, schema('position'), literal(String(index + 1)), resource)
    target.add(stepNode, quiz('completionRule'), literal(step.completionRule), resource)
  })
  const response = await store.fetcher.webOperation('PUT', resource.uri, {
    data: serialize(resource, target, resource.uri, 'text/turtle') as string,
    contentType: 'text/turtle',
    headers: { 'If-None-Match': '*' }
  })
  if (!response.ok) throw new Error(`Unable to save the assigned Study Module: HTTP ${response.status}`)
  store.removeDocument(resource)
  for (const statement of target.statements) store.add(statement.subject, statement.predicate, statement.object, resource)
  return {
    resource,
    folderUrl,
    title,
    description,
    status: 'Assigned',
    requireOrder: store.anyValue(sourceSubject, quiz('requireOrder'), undefined, sourceDocument) !== 'false',
    source,
    steps: steps.map((step, index) => ({
      ...step,
      id: `${resource.uri}#step-${index + 1}`,
      position: index + 1
    }))
  }
}

export async function loadStudyModule (
  store: LiveStore,
  user: NamedNode,
  resource: NamedNode
): Promise<StudyModuleEntry | undefined> {
  const document = resource.doc()
  if (!await loadDocument(store, document)) return
  const subject = documentRoot(document)
  const creator = store.any(subject, dct('creator'), undefined, document)
  if (!store.holds(subject, rdf('type'), quiz('StudyModule'), document) || !creator?.equals(user)) return
  const source = store.any(subject, dct('source'), undefined, document)
  const publishedResource = store.any(subject, quiz('publishedVersion'), undefined, document)
  const steps = store.each(subject, quiz('step'), undefined, document)
    .filter((step): step is NamedNode => step.termType === 'NamedNode')
    .flatMap(step => {
      const reference = store.any(step, dct('references'), undefined, document)
      if (reference?.termType !== 'NamedNode') return []
      return [{
        id: step.uri,
        title: studyModuleStepTitle(reference.value, store.anyValue(step, dct('title'), undefined, document) ?? undefined),
        resource: sym(reference.value),
        position: Number(store.anyValue(step, schema('position'), undefined, document) ?? 0),
        completionRule: store.anyValue(step, quiz('completionRule'), undefined, document) === 'opened' ? 'opened' as const : 'submitted' as const
      }]
    })
    .sort((left, right) => left.position - right.position)
  return {
    resource: document,
    folderUrl: new URL('.', document.uri).href,
    title: store.anyValue(subject, dct('title'), undefined, document) ?? 'Untitled Study Module',
    description: store.anyValue(subject, dct('description'), undefined, document) ?? '',
    status: publishedResource?.termType === 'NamedNode'
      ? 'Published'
      : store.anyValue(subject, quiz('status'), undefined, document) ?? 'Draft',
    requireOrder: store.anyValue(subject, quiz('requireOrder'), undefined, document) !== 'false',
    source: source?.termType === 'NamedNode' ? sym(source.value) : undefined,
    publishedResource: publishedResource?.termType === 'NamedNode' ? sym(publishedResource.value) : undefined,
    steps
  }
}

export async function publishStudyModule (
  store: LiveStore,
  user: NamedNode,
  existing: StudyModuleEntry
): Promise<StudyModuleEntry> {
  if (!store.fetcher) throw new Error('Missing fetcher on Study Module store.')
  const publishedBase = `${ensureTrailingSlash(existing.folderUrl)}published/v${Date.now()}/`
  const resource = sym(`${publishedBase}index.ttl`)
  await createContainerIfMissing(store, `${ensureTrailingSlash(existing.folderUrl)}published/`)
  await createContainerIfMissing(store, publishedBase)
  const target = graph()
  const subject = documentRoot(resource)
  target.add(subject, rdf('type'), quiz('StudyModule'), resource)
  target.add(subject, dct('creator'), user, resource)
  target.add(subject, dct('source'), existing.resource, resource)
  target.add(subject, quiz('requireOrder'), literal(String(existing.requireOrder)))
  target.add(subject, dct('title'), literal(existing.title), resource)
  if (existing.description) target.add(subject, dct('description'), literal(existing.description), resource)
  target.add(subject, quiz('status'), literal('Published'), resource)
  existing.steps.forEach((step, index) => {
    const stepNode = sym(`${resource.uri}#step-${index + 1}`)
    target.add(subject, quiz('step'), stepNode, resource)
    target.add(stepNode, rdf('type'), quiz('StudyModuleStep'), resource)
    target.add(stepNode, dct('title'), literal(step.title), resource)
    target.add(stepNode, dct('references'), step.resource, resource)
    target.add(stepNode, schema('position'), literal(String(index + 1)), resource)
    target.add(stepNode, quiz('completionRule'), literal(step.completionRule), resource)
  })
  const response = await store.fetcher.webOperation('PUT', resource.uri, {
    data: serialize(resource, target, resource.uri, 'text/turtle') as string,
    contentType: 'text/turtle',
    headers: { 'If-None-Match': '*' }
  })
  if (!response.ok) throw new Error(`Unable to publish Study Module: HTTP ${response.status}`)
  const draft = graph()
  for (const statement of store.statementsMatching(undefined, undefined, undefined, existing.resource)) {
    draft.add(statement.subject, statement.predicate, statement.object, existing.resource)
  }
  const draftSubject = documentRoot(existing.resource)
  draft.removeMatches(draftSubject, quiz('publishedVersion'), undefined, existing.resource)
  draft.add(draftSubject, quiz('publishedVersion'), resource, existing.resource)
  const draftResponse = await store.fetcher.webOperation('PUT', existing.resource.uri, {
    data: serialize(existing.resource, draft, existing.resource.uri, 'text/turtle') as string,
    contentType: 'text/turtle'
  })
  if (!draftResponse.ok) throw new Error(`Published the Study Module, but could not update its draft link: HTTP ${draftResponse.status}`)
  store.removeDocument(existing.resource)
  for (const statement of draft.statements) store.add(statement.subject, statement.predicate, statement.object, existing.resource)
  return { ...existing, status: 'Published', publishedResource: resource }
}

export async function loadStudyModules (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  knownDocuments: ReadonlySet<string> = new Set()
): Promise<StudyModuleEntry[]> {
  const found = new Map<string, StudyModuleEntry>()
  const visited = new Set<string>()
  const crawl = async (containerUrl: string, depth: number): Promise<void> => {
    if (depth > 8 || visited.has(containerUrl)) return
    visited.add(containerUrl)
    const container = sym(validWorkspaceUrl(containerUrl))
    if (!await loadDocument(store, container)) return
    const children = store.each(container, ldp('contains'), undefined, container)
      .filter((child): child is NamedNode => child.termType === 'NamedNode')
    for (const child of children) {
      if (child.uri.endsWith('/')) {
        await crawl(child.uri, depth + 1)
      } else if (child.uri.endsWith('/index.ttl') && !knownDocuments.has(child.uri) && !found.has(child.uri)) {
        const module = await loadStudyModule(store, user, child)
        if (module) found.set(child.uri, module)
      }
    }
  }
  await crawl(workspaceUrl, 0)
  return [...found.values()].sort((left, right) => left.title.localeCompare(right.title))
}
