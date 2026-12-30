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
  learningGoal?: string
  estimatedMinutes?: number
  status: string
  requireOrder: boolean
  steps: StudyModuleStep[]
  source?: NamedNode
  publishedResource?: NamedNode
}

function moduleVersionNumber (module: StudyModuleEntry): number {
  const publishedVersion = module.resource.uri.match(/\/published\/v(\d+)\//)?.[1]
  if (publishedVersion) return Number(publishedVersion)
  const copiedVersion = module.resource.uri.match(/-(\d+)\/index\.ttl(?:#|$)/)?.[1]
  return copiedVersion ? Number(copiedVersion) : 0
}

function isDraftModule (module: StudyModuleEntry): boolean {
  return !module.resource.uri.includes('/published/') && module.status !== 'Assigned'
}

export function studyModuleIdentity (module: StudyModuleEntry): string {
  return module.source?.uri ?? module.resource.uri
}

export function deduplicateStudyModules (modules: StudyModuleEntry[]): StudyModuleEntry[] {
  const byIdentity = new Map<string, StudyModuleEntry>()
  for (const module of modules) {
    const identity = studyModuleIdentity(module)
    const existing = byIdentity.get(identity)
    if (!existing ||
      (isDraftModule(module) && !isDraftModule(existing)) ||
      (!isDraftModule(module) && !isDraftModule(existing) && moduleVersionNumber(module) >= moduleVersionNumber(existing))) {
      byIdentity.set(identity, module)
    }
  }
  return [...byIdentity.values()].sort((left, right) => left.title.localeCompare(right.title))
}

function documentRoot (document: NamedNode): NamedNode {
  return sym(`${document.uri}#this`)
}

function addEstimatedMinutes (target: ReturnType<typeof graph>, subject: NamedNode, document: NamedNode, minutes?: number): void {
  if (minutes !== undefined) target.add(subject, schema('timeRequired'), literal(`PT${minutes}M`), document)
}

function readEstimatedMinutes (store: LiveStore, subject: NamedNode, document: NamedNode): number | undefined {
  const match = /^PT([1-9]\d*)M$/.exec(store.anyValue(subject, schema('timeRequired'), undefined, document) ?? '')
  return match ? Number(match[1]) : undefined
}

interface StoredStudyModuleStep {
  node: NamedNode
  position: number
  title?: string
  resource?: NamedNode
  completionRule: StudyModuleStep['completionRule']
}

function readOrderedSteps (store: LiveStore, subject: NamedNode, document: NamedNode): StoredStudyModuleStep[] {
  return store.each(subject, quiz('step'), undefined, document)
    .filter((step): step is NamedNode => step.termType === 'NamedNode')
    .map((step, index) => ({
      node: step,
      position: Number(store.anyValue(step, schema('position'), undefined, document) ?? index + 1),
      title: store.anyValue(step, dct('title'), undefined, document) ?? undefined,
      resource: store.any(step, dct('references'), undefined, document)?.termType === 'NamedNode'
        ? store.any(step, dct('references'), undefined, document) as NamedNode
        : undefined,
      completionRule: store.anyValue(step, quiz('completionRule'), undefined, document) === 'opened'
        ? 'opened' as const
        : 'submitted' as const
    }))
    .sort((left, right) => left.position - right.position)
}

async function repairAssignedStudyModule (
  store: LiveStore,
  moduleResource: NamedNode,
  source: NamedNode,
  sourceDocument: NamedNode
): Promise<void> {
  if (!await loadDocument(store, sourceDocument)) return
  const moduleDocument = moduleResource.doc()
  const moduleSubject = documentRoot(moduleDocument)
  const sourceSubject = documentRoot(sourceDocument)
  const sourceSteps = readOrderedSteps(store, sourceSubject, sourceDocument)
  const existingSteps = readOrderedSteps(store, moduleSubject, moduleDocument)
  if (sourceSteps.length !== existingSteps.length || sourceSteps.length === 0) return

  const alreadyOrdered = sourceSteps.every((sourceStep, index) =>
    existingSteps[index].resource?.uri === sourceStep.resource?.uri &&
    existingSteps[index].position === index + 1 &&
    existingSteps[index].completionRule === sourceStep.completionRule
  )
  if (alreadyOrdered) return

  const target = graph()
  const stepNodes = new Set(existingSteps.map(step => step.node.uri))
  for (const statement of store.statementsMatching(undefined, undefined, undefined, moduleDocument)) {
    if (statement.subject.equals(moduleSubject) && statement.predicate.equals(quiz('step'))) continue
    if (statement.subject.termType === 'NamedNode' && stepNodes.has(statement.subject.uri)) continue
    target.add(statement.subject, statement.predicate, statement.object, moduleDocument)
  }

  sourceSteps.forEach((sourceStep, index) => {
    const stepNode = existingSteps[index].node
    target.add(moduleSubject, quiz('step'), stepNode, moduleDocument)
    target.add(stepNode, rdf('type'), quiz('StudyModuleStep'), moduleDocument)
    if (sourceStep.title) target.add(stepNode, dct('title'), literal(sourceStep.title), moduleDocument)
    if (sourceStep.resource) target.add(stepNode, dct('references'), sourceStep.resource, moduleDocument)
    target.add(stepNode, schema('position'), literal(String(index + 1)), moduleDocument)
    target.add(stepNode, quiz('completionRule'), literal(sourceStep.completionRule), moduleDocument)
  })

  if (!store.fetcher) throw new Error('Missing fetcher on Study Module store.')
  const response = await store.fetcher.webOperation('PUT', moduleDocument.uri, {
    data: serialize(moduleDocument, target, moduleDocument.uri, 'text/turtle') as string,
    contentType: 'text/turtle'
  })
  if (!response.ok) throw new Error(`Unable to repair assigned Study Module order: HTTP ${response.status}`)
  store.removeDocument(moduleDocument)
  for (const statement of target.statements) store.add(statement.subject, statement.predicate, statement.object, moduleDocument)
}

export function studyModuleStepTitle (uri: string, title?: string): string {
  if (title?.trim() && title.trim() !== uri) return humanizeStudyStepTitle(title)
  if (!URL.canParse(uri)) return 'Untitled step'
  const url = new URL(uri)
  if (!['http:', 'https:'].includes(url.protocol)) return 'Untitled step'
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[parts.length - 1] === 'index.ttl') parts.pop()
  const name = parts[parts.length - 1]
  if (!name) return 'Untitled step'
  try {
    return humanizeStudyStepTitle(decodeURIComponent(name)) || 'Untitled step'
  } catch {
    return humanizeStudyStepTitle(name)
  }
}

function humanizeStudyStepTitle (value: string): string {
  const withoutExtension = value.trim().replace(/\.(?:ttl|md|txt)$/i, '')
  const readable = withoutExtension
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
  return readable ? `${readable[0].toLocaleUpperCase()}${readable.slice(1)}` : ''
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
  steps: Array<Pick<StudyModuleStep, 'title' | 'resource' | 'completionRule'>>,
  learningGoal = '',
  estimatedMinutes?: number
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
  if (learningGoal.trim()) target.add(subject, schema('learningGoal'), literal(learningGoal.trim()), resource)
  addEstimatedMinutes(target, subject, resource, estimatedMinutes)
  target.add(subject, quiz('requireOrder'), literal(String(requireOrder)), resource)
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
    learningGoal: learningGoal.trim(),
    estimatedMinutes,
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
  steps: Array<Pick<StudyModuleStep, 'title' | 'resource' | 'completionRule'>>,
  learningGoal = '',
  estimatedMinutes?: number
): Promise<StudyModuleEntry> {
  const resource = existing.resource
  const base = ensureTrailingSlash(existing.folderUrl)
  const target = graph()
  const subject = documentRoot(resource)
  target.add(subject, rdf('type'), quiz('StudyModule'), resource)
  target.add(subject, dct('creator'), user, resource)
  target.add(subject, dct('title'), literal(title.trim()), resource)
  if (description.trim()) target.add(subject, dct('description'), literal(description.trim()), resource)
  if (learningGoal.trim()) target.add(subject, schema('learningGoal'), literal(learningGoal.trim()), resource)
  addEstimatedMinutes(target, subject, resource, estimatedMinutes)
  target.add(subject, quiz('requireOrder'), literal(String(requireOrder)), resource)
  target.add(subject, quiz('status'), literal('Draft'), resource)
  if (existing.publishedResource) target.add(subject, quiz('publishedVersion'), existing.publishedResource, resource)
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
    learningGoal: learningGoal.trim(),
    estimatedMinutes,
    publishedResource: existing.publishedResource,
    status: existing.publishedResource ? 'Published' : 'Draft',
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
  const learningGoal = store.anyValue(sourceSubject, schema('learningGoal'), undefined, sourceDocument) ?? ''
  const estimatedMinutes = readEstimatedMinutes(store, sourceSubject, sourceDocument)
  const steps = readOrderedSteps(store, sourceSubject, sourceDocument)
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
  if (learningGoal) target.add(subject, schema('learningGoal'), literal(learningGoal), resource)
  addEstimatedMinutes(target, subject, resource, estimatedMinutes)
  const requireOrder = store.anyValue(sourceSubject, quiz('requireOrder'), undefined, sourceDocument) !== 'false'
  target.add(subject, quiz('requireOrder'), literal(String(requireOrder)), resource)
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
    learningGoal,
    estimatedMinutes,
    status: 'Assigned',
    requireOrder,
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
  const sourceResource = source?.termType === 'NamedNode' ? sym(source.value) : undefined
  if (sourceResource && store.anyValue(subject, quiz('status'), undefined, document) === 'Assigned') {
    await repairAssignedStudyModule(store, document, sourceResource, sourceResource.doc())
  }
  const steps = readOrderedSteps(store, subject, document)
    .flatMap(step => {
      const reference = step.resource
      if (reference?.termType !== 'NamedNode') return []
      return [{
        id: step.node.uri,
        title: studyModuleStepTitle(reference.value, step.title),
        resource: sym(reference.value),
        position: step.position,
        completionRule: step.completionRule
      }]
    })
    .sort((left, right) => left.position - right.position)
  return {
    resource: document,
    folderUrl: new URL('.', document.uri).href,
    title: store.anyValue(subject, dct('title'), undefined, document) ?? 'Untitled Study Module',
    description: store.anyValue(subject, dct('description'), undefined, document) ?? '',
    learningGoal: store.anyValue(subject, schema('learningGoal'), undefined, document) ?? '',
    estimatedMinutes: readEstimatedMinutes(store, subject, document),
    status: publishedResource?.termType === 'NamedNode'
      ? 'Published'
      : store.anyValue(subject, quiz('status'), undefined, document) ?? 'Draft',
    requireOrder: store.anyValue(subject, quiz('requireOrder'), undefined, document) !== 'false',
    source: sourceResource ? sym(sourceResource.value) : undefined,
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
  target.add(subject, quiz('requireOrder'), literal(String(existing.requireOrder)), resource)
  target.add(subject, dct('title'), literal(existing.title), resource)
  if (existing.description) target.add(subject, dct('description'), literal(existing.description), resource)
  if (existing.learningGoal) target.add(subject, schema('learningGoal'), literal(existing.learningGoal), resource)
  addEstimatedMinutes(target, subject, resource, existing.estimatedMinutes)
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
  return deduplicateStudyModules([...found.values()])
}
