import { blankNode, graph, literal, Namespace, serialize, sym, type BlankNode, type LiveStore, type NamedNode } from 'rdflib'
import { isEssayFeedback, type EssayFeedback } from './essayFeedbackClient'
import type { SentenceWorkshopResponse } from './sentenceWorkshopClient'
import type { SentenceLinkWorkshopResponse } from './sentenceLinkWorkshopClient'
import { createContainerIfMissing, ensureTrailingSlash } from './types'
import { error as debugError } from '../utils/debug'

const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const dct = Namespace('http://purl.org/dc/terms/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const ldp = Namespace('http://www.w3.org/ns/ldp#')

export type EnglishPracticeType = 'paragraph' | 'essay'

export interface EnglishPracticeDraft {
  practiceType: EnglishPracticeType
  promptId: string
  response: string
  updatedAt: string
  prompt?: string
}

function resourceFilename (title: string): string {
  const slug = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (!slug) throw new Error('Writing practice requires a name containing letters or numbers.')
  return `${slug}.ttl`
}

export interface EnglishPracticeAttempt {
  id: string
  practiceType: EnglishPracticeType
  grade?: number
  promptId: string
  prompt: string
  response: string
  activity?: NamedNode
  feedback: EssayFeedback
  createdAt: string
}

export interface SentenceWorkshopSentence {
  originalText: string
  revision: string
  position: number
  reviewed: boolean
  assessment?: SentenceWorkshopResponse
}

export interface SentenceWorkshopLinkReview {
  positions: number[]
  originalText: string
  revision: string
  reviewed: boolean
  assessment?: SentenceLinkWorkshopResponse
}

export interface SentenceWorkshopAttempt {
  id: string
  sourceAttemptId: string
  originalParagraph: string
  revisedParagraph: string
  selectedIndex?: number
  sentences: SentenceWorkshopSentence[]
  linkReview?: SentenceWorkshopLinkReview
  createdAt: string
}

export interface WritingPracticeResource {
  resource: NamedNode
  folderUrl: string
  title: string
  practiceType: EnglishPracticeType
}

export interface WritingPracticeEntry {
  resource: NamedNode
  title: string
  practiceType: EnglishPracticeType
  prompt?: string
}

function isEnglishPracticeType (value: string): value is EnglishPracticeType {
  return value === 'paragraph' || value === 'essay'
}

function validHttpUri (uri: string): string {
  const url = new URL(uri)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('English practice requires an absolute Pod or workspace HTTP(S) URL.')
  }
  return url.href
}

function validateIdentity (practiceType: EnglishPracticeType, promptId: string): void {
  if (!['paragraph', 'essay'].includes(practiceType) || !/^[a-z0-9-]+$/.test(promptId)) {
    throw new Error('English practice requires a valid practice type and prompt ID.')
  }
}

function validGrade (grade: number | undefined): boolean {
  return grade === undefined || (Number.isInteger(grade) && grade >= 7 && grade <= 12)
}

function rootFor (document: NamedNode): NamedNode {
  return sym(`${document.uri}#this`)
}

function statusOf (error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const failure = error as { status?: number, response?: { status?: number } }
  return failure.response?.status ?? failure.status
}

function requiredLiteral (store: LiveStore, subject: NamedNode | BlankNode, name: string, document: NamedNode): string {
  const values = store.each(subject, quiz(name), undefined, document)
  if (values.length !== 1 || values[0].termType !== 'Literal') {
    throw new Error(`Invalid English practice data: expected one ${name}.`)
  }
  return values[0].value
}

function assertOwner (store: LiveStore, document: NamedNode, user: NamedNode): void {
  const owners = store.each(rootFor(document), dct('creator'), undefined, document)
  if (owners.length !== 1 || owners[0].value !== user.uri) {
    throw new Error('English practice data belongs to a different user or is invalid.')
  }
}

async function loadDocument (
  store: LiveStore, document: NamedNode
): Promise<{ exists: boolean, etag?: string }> {
  if (!store.fetcher) throw new Error('Missing fetcher on English practice store.')
  try {
    const response = await store.fetcher.load(document, { force: true, clearPreviousData: true })
    return { exists: true, etag: response.headers?.get('etag') ?? undefined }
  } catch (error) {
    if (statusOf(error) === 404) return { exists: false }
    throw new Error(`Unable to load English practice data at ${document.uri}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const writes = new WeakMap<LiveStore, Map<string, Promise<unknown>>>()

async function serializeWrite<T> (store: LiveStore, uri: string, write: () => Promise<T>): Promise<T> {
  let queue = writes.get(store)
  if (!queue) {
    queue = new Map()
    writes.set(store, queue)
  }
  const previous = queue.get(uri) ?? Promise.resolve()
  const operation = previous.catch(() => undefined).then(write)
  queue.set(uri, operation)
  try {
    return await operation as T
  } finally {
    if (queue.get(uri) === operation) queue.delete(uri)
  }
}

async function putDocument (
  store: LiveStore,
  user: NamedNode,
  document: NamedNode,
  preserveExisting: boolean,
  build: (target: ReturnType<typeof graph>) => void,
  assumeNew = false
): Promise<void> {
  const fetcher = store.fetcher
  if (!fetcher) throw new Error('Missing fetcher on English practice store.')
  const loaded = assumeNew ? { exists: false } : await loadDocument(store, document)
  if (loaded.exists && !loaded.etag) {
    throw new Error('The Pod did not provide an ETag; English practice cannot safely be updated.')
  }
  if (loaded.exists) assertOwner(store, document, user)

  const target = graph()
  if (loaded.exists && preserveExisting) {
    for (const statement of store.statementsMatching(undefined, undefined, undefined, document)) {
      target.add(statement.subject, statement.predicate, statement.object, document)
    }
  }
  build(target)
  const response = await fetcher.webOperation('PUT', document.uri, {
    data: serialize(document, target, document.uri, 'text/turtle') as string,
    contentType: 'text/turtle',
    headers: loaded.exists ? { 'If-Match': loaded.etag! } : { 'If-None-Match': '*' }
  })
  if (!response.ok) throw new Error(`Unable to save English practice data: HTTP ${response.status}`)

  store.removeDocument(document)
  for (const statement of target.statements) {
    store.add(statement.subject, statement.predicate, statement.object, document)
  }
}

function practicePaths (workspaceUrl: string, practiceType: EnglishPracticeType, promptId: string) {
  validateIdentity(practiceType, promptId)
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/`
  const isCustomPrompt = promptId === 'custom' || promptId === 'custom-paragraph'
  return {
    root,
    draft: sym(isCustomPrompt
      ? `${ensureTrailingSlash(validHttpUri(workspaceUrl))}${practiceType}-${promptId}.ttl`
      : `${root}drafts/${practiceType}-${promptId}.ttl`),
    attempts: sym(`${root}attempts/`)
  }
}

function legacyCustomDraftResource (
  workspaceUrl: string, practiceType: EnglishPracticeType, promptId: string
): NamedNode {
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/drafts/`
  return sym(`${root}${practiceType}-${promptId}.ttl`)
}

export function englishPracticeAttemptResource (
  workspaceUrl: string,
  attempt: Pick<EnglishPracticeAttempt, 'id' | 'practiceType'>
): NamedNode {
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/attempts/`
  return sym(`${root}${attempt.practiceType}-${attempt.id}.ttl`)
}

export function sentenceWorkshopAttemptResource (
  workspaceUrl: string,
  attempt: Pick<SentenceWorkshopAttempt, 'id' | 'sourceAttemptId'>
): NamedNode {
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/workshops/`
  return sym(`${root}${attempt.sourceAttemptId}-${attempt.id}.ttl`)
}

/** Stable Pod resource used as the tracker relation for a prompt or its draft. */
export function englishPracticeDraftResource (
  workspaceUrl: string, practiceType: EnglishPracticeType, promptId: string
): NamedNode {
  return practicePaths(workspaceUrl, practiceType, promptId).draft
}

export async function createWritingPracticeResource (
  store: LiveStore,
  user: NamedNode,
  folderUrl: string,
  title: string,
  practiceType: EnglishPracticeType
): Promise<WritingPracticeResource> {
  const base = ensureTrailingSlash(validHttpUri(folderUrl))
  const trimmedTitle = title.trim()
  if (!trimmedTitle) throw new Error('Writing practice requires a name.')
  const resource = sym(`${base}${resourceFilename(trimmedTitle)}`)
  const promptId = practiceType === 'paragraph' ? 'custom-paragraph' : 'custom'
  const updatedAt = new Date().toISOString()
  await putDocument(store, user, resource, false, target => {
    const subject = rootFor(resource)
    target.add(subject, rdf('type'), quiz('WritingPractice'), resource)
    target.add(subject, dct('creator'), user, resource)
    target.add(subject, dct('title'), literal(trimmedTitle), resource)
    target.add(subject, quiz('practiceType'), literal(practiceType), resource)
    target.add(subject, quiz('status'), literal('Draft'), resource)
    target.add(subject, quiz('promptId'), literal(promptId), resource)
    target.add(subject, quiz('prompt'), literal(''), resource)
    target.add(subject, quiz('response'), literal(''), resource)
    target.add(subject, quiz('updatedAt'), literal(updatedAt), resource)
  }, true)
  return { resource, folderUrl: base, title: trimmedTitle, practiceType }
}

export async function loadWritingPracticeResources (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string
): Promise<WritingPracticeEntry[]> {
  if (!store.fetcher) throw new Error('Unable to load Writing Practice resources: no Pod fetcher.')
  const found = new Map<string, WritingPracticeEntry>()
  const visited = new Set<string>()
  const crawl = async (containerUrl: string, depth: number): Promise<void> => {
    if (depth > 8 || visited.has(containerUrl)) return
    visited.add(containerUrl)
    const container = sym(ensureTrailingSlash(validHttpUri(containerUrl)))
    const loaded = await loadDocument(store, container)
    if (!loaded.exists) return
    const children = store.each(container, ldp('contains'), undefined, container)
      .filter((child): child is NamedNode => child.termType === 'NamedNode')
    await Promise.all(children.map(async child => {
      try {
        if (child.uri.endsWith('/')) {
          await crawl(child.uri, depth + 1)
        } else if (child.uri.endsWith('/index.ttl') || child.uri.endsWith('.ttl')) {
          const resource = await loadDocument(store, child)
          if (resource.exists) {
            const subject = rootFor(child)
            const creator = store.any(subject, dct('creator'), undefined, child)
            const practiceType = store.anyValue(subject, quiz('practiceType'), undefined, child)
            const title = store.anyValue(subject, dct('title'), undefined, child)
            if (store.holds(subject, rdf('type'), quiz('WritingPractice'), child) &&
                creator?.equals(user) && title && isEnglishPracticeType(practiceType ?? '')) {
              const type = practiceType as EnglishPracticeType
              const folderUrl = child.uri.endsWith('/index.ttl')
                ? child.uri.replace(/index\.ttl$/, '')
                : containerUrl
              const customPromptId = type === 'paragraph' ? 'custom-paragraph' : 'custom'
              const draft = await loadEnglishPracticeDraft(
                store, user, folderUrl, type, customPromptId,
                child.uri.endsWith('/index.ttl') ? undefined : child
              )
              found.set(child.uri, {
                resource: child,
                title,
                practiceType: type,
                ...(draft?.prompt ? { prompt: draft.prompt } : {})
              })
            }
          }
        }
      } catch (caught) {
        debugError(`Unable to inspect Writing Practice resource ${child.uri}`, caught)
      }
    }))
  }
  await crawl(workspaceUrl, 0)
  return [...found.values()].sort((left, right) => left.title.localeCompare(right.title))
}

export async function loadEnglishPracticeDraft (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  practiceType: EnglishPracticeType,
  promptId: string,
  resource?: NamedNode
): Promise<EnglishPracticeDraft | undefined> {
  const draft = resource ?? practicePaths(workspaceUrl, practiceType, promptId).draft
  const current = await readEnglishPracticeDraft(store, user, draft, practiceType, promptId)
  if (!resource || !isCustomPromptId(promptId)) return current

  const legacy = legacyCustomDraftResource(workspaceUrl, practiceType, promptId)
  const legacyDraft = await readEnglishPracticeDraft(store, user, legacy, practiceType, promptId)
  if (!legacyDraft || (current?.prompt?.trim() && current.response.trim())) return current

  const migrated = {
    ...(current ?? legacyDraft),
    prompt: current?.prompt?.trim() ? current.prompt : legacyDraft.prompt,
    response: current?.response.trim() ? current.response : legacyDraft.response,
    updatedAt: current?.updatedAt ?? legacyDraft.updatedAt
  }
  await saveEnglishPracticeDraft(store, user, workspaceUrl, migrated, resource)
  await deleteDraftResource(store, user, legacy)
  return migrated
}

function isCustomPromptId (promptId: string): boolean {
  return promptId === 'custom' || promptId === 'custom-paragraph'
}

async function readEnglishPracticeDraft (
  store: LiveStore,
  user: NamedNode,
  draft: NamedNode,
  practiceType: EnglishPracticeType,
  promptId: string
): Promise<EnglishPracticeDraft | undefined> {
  const loaded = await loadDocument(store, draft)
  if (!loaded.exists) return undefined
  assertOwner(store, draft, user)
  const root = rootFor(draft)
  const savedType = requiredLiteral(store, root, 'practiceType', draft)
  const savedPromptId = requiredLiteral(store, root, 'promptId', draft)
  const response = requiredLiteral(store, root, 'response', draft)
  const updatedAt = requiredLiteral(store, root, 'updatedAt', draft)
  const promptTerms = store.each(root, quiz('prompt'), undefined, draft)
  if (promptTerms.length > 1 || (promptTerms.length === 1 && promptTerms[0].termType !== 'Literal')) {
    throw new Error('Invalid English practice draft prompt.')
  }
  if (savedType !== practiceType || savedPromptId !== promptId || !Number.isFinite(Date.parse(updatedAt))) {
    throw new Error('Invalid English practice draft metadata.')
  }
  return { practiceType, promptId, response, updatedAt, ...(promptTerms.length ? { prompt: promptTerms[0].value } : {}) }
}

export async function saveEnglishPracticeDraft (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  draft: EnglishPracticeDraft,
  resource?: NamedNode
): Promise<void> {
  const paths = practicePaths(workspaceUrl, draft.practiceType, draft.promptId)
  if (!Number.isFinite(Date.parse(draft.updatedAt))) throw new Error('English practice draft time must be a valid date.')
  const targetResource = resource ?? paths.draft
  if (!resource && !draft.promptId.startsWith('custom')) {
    await createContainerIfMissing(store, paths.root)
    await createContainerIfMissing(store, `${paths.root}drafts/`)
  }
  await serializeWrite(store, targetResource.uri, async () => {
    await putDocument(store, user, targetResource, Boolean(resource), target => {
      const root = rootFor(targetResource)
      if (resource) {
        target.removeMatches(root, quiz('promptId'))
        target.removeMatches(root, quiz('prompt'))
        target.removeMatches(root, quiz('response'))
        target.removeMatches(root, quiz('updatedAt'))
      }
      if (!resource) target.add(root, rdf('type'), quiz('EnglishPracticeDraft'), targetResource)
      target.add(root, dct('creator'), user, targetResource)
      target.add(root, quiz('practiceType'), literal(draft.practiceType), targetResource)
      target.add(root, quiz('promptId'), literal(draft.promptId), targetResource)
      if (draft.prompt !== undefined) target.add(root, quiz('prompt'), literal(draft.prompt), targetResource)
      target.add(root, quiz('response'), literal(draft.response), targetResource)
      target.add(root, quiz('updatedAt'), literal(draft.updatedAt), targetResource)
    })
  })
}

export async function deleteEnglishPracticeDraft (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  practiceType: EnglishPracticeType,
  promptId: string
): Promise<void> {
  const { draft } = practicePaths(workspaceUrl, practiceType, promptId)
  await deleteDraftResource(store, user, draft)
}

async function deleteDraftResource (
  store: LiveStore,
  user: NamedNode,
  draft: NamedNode
): Promise<void> {
  await serializeWrite(store, draft.uri, async () => {
    const loaded = await loadDocument(store, draft)
    if (!loaded.exists) return
    if (!loaded.etag) throw new Error('The Pod did not provide an ETag; English practice cannot safely be deleted.')
    assertOwner(store, draft, user)
    const fetcher = store.fetcher
    if (!fetcher) throw new Error('Missing fetcher on English practice store.')
    const response = await fetcher.webOperation('DELETE', draft.uri, {
      headers: { 'If-Match': loaded.etag }
    })
    if (!response.ok && response.status !== 404) {
      throw new Error(`Unable to delete English practice draft: HTTP ${response.status}`)
    }
    store.removeDocument(draft)
  })
}

export async function loadEnglishPracticeDrafts (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string
): Promise<EnglishPracticeDraft[]> {
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/drafts/`
  const container = sym(root)
  const loaded = await loadDocument(store, container)
  if (!loaded.exists) return []
  const documents = store.each(container, ldp('contains'), undefined, container)
  const drafts = await Promise.all(documents
    .filter((document): document is NamedNode => document.termType === 'NamedNode')
    .map(async document => {
      const match = new RegExp(`^${root}(paragraph|essay)-([a-z0-9-]+)\\.ttl$`).exec(document.uri)
      if (!match) throw new Error(`Invalid English practice draft resource: ${document.uri}`)
      return loadEnglishPracticeDraft(store, user, workspaceUrl, match[1] as EnglishPracticeType, match[2])
    }))
  return drafts
    .filter((draft): draft is EnglishPracticeDraft => draft !== undefined && draft.response.trim().length > 0)
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))
}

export async function saveEnglishPracticeAttempt (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  attempt: EnglishPracticeAttempt
): Promise<EnglishPracticeAttempt> {
  const paths = practicePaths(workspaceUrl, attempt.practiceType, attempt.promptId)
  if (!/^[a-zA-Z0-9-]+$/.test(attempt.id) ||
      !Number.isFinite(Date.parse(attempt.createdAt)) ||
      !validGrade(attempt.grade) ||
      !isEssayFeedback(attempt.feedback)) {
    throw new Error('English practice attempt metadata or feedback is invalid.')
  }

  await createContainerIfMissing(store, paths.root)
  await createContainerIfMissing(store, paths.attempts.uri)
  const document = englishPracticeAttemptResource(workspaceUrl, attempt)
  return await serializeWrite(store, document.uri, async () => {
    await putDocument(store, user, document, false, target => {
      const root = rootFor(document)
      target.add(root, rdf('type'), quiz('EnglishPracticeAttempt'), document)
      target.add(root, dct('creator'), user, document)
      target.add(root, quiz('attemptId'), literal(attempt.id), document)
      target.add(root, quiz('practiceType'), literal(attempt.practiceType), document)
      if (attempt.grade !== undefined) target.add(root, quiz('grade'), literal(String(attempt.grade)), document)
      target.add(root, quiz('promptId'), literal(attempt.promptId), document)
      target.add(root, quiz('prompt'), literal(attempt.prompt), document)
      target.add(root, quiz('response'), literal(attempt.response), document)
      if (attempt.activity) target.add(root, dct('source'), attempt.activity, document)
      target.add(root, quiz('feedback'), literal(JSON.stringify(attempt.feedback)), document)
      target.add(root, quiz('createdAt'), literal(attempt.createdAt), document)
    })
    return attempt
  })
}

export async function saveSentenceWorkshopAttempt (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  sourceAttempt: EnglishPracticeAttempt,
  attempt: SentenceWorkshopAttempt
): Promise<void> {
  if (!/^[a-zA-Z0-9-]+$/.test(attempt.id) ||
      !/^[a-zA-Z0-9-]+$/.test(attempt.sourceAttemptId) ||
      !Number.isFinite(Date.parse(attempt.createdAt)) ||
      !attempt.sentences.length) {
    throw new Error('Sentence Workshop attempt metadata is invalid.')
  }
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/`
  await createContainerIfMissing(store, root)
  await createContainerIfMissing(store, `${root}workshops/`)
  const document = sentenceWorkshopAttemptResource(workspaceUrl, attempt)
  await serializeWrite(store, document.uri, async () => {
    await putDocument(store, user, document, false, target => {
      const subject = rootFor(document)
      target.add(subject, rdf('type'), quiz('SentenceWorkshopAttempt'), document)
      target.add(subject, dct('creator'), user, document)
      target.add(subject, quiz('sourceParagraph'), englishPracticeAttemptResource(workspaceUrl, sourceAttempt), document)
      target.add(subject, quiz('originalText'), literal(attempt.originalParagraph), document)
      target.add(subject, quiz('revision'), literal(attempt.revisedParagraph), document)
      if (attempt.selectedIndex !== undefined) {
        target.add(subject, quiz('selectedIndex'), literal(String(attempt.selectedIndex)), document)
      }
      target.add(subject, quiz('createdAt'), literal(attempt.createdAt), document)
      attempt.sentences.forEach(sentence => {
        const resource = blankNode()
        target.add(subject, quiz('sentence'), resource, document)
        target.add(resource, quiz('sentencePosition'), literal(String(sentence.position)), document)
        target.add(resource, quiz('originalText'), literal(sentence.originalText), document)
        target.add(resource, quiz('revision'), literal(sentence.revision), document)
        target.add(resource, quiz('reviewed'), literal(String(sentence.reviewed)), document)
        if (sentence.assessment) {
          target.add(resource, quiz('sentenceAssessment'), literal(JSON.stringify(sentence.assessment)), document)
        }
      })
      if (attempt.linkReview) {
        const resource = blankNode()
        target.add(subject, quiz('linkReview'), resource, document)
        target.add(resource, quiz('linkPositions'), literal(JSON.stringify(attempt.linkReview.positions)), document)
        target.add(resource, quiz('originalText'), literal(attempt.linkReview.originalText), document)
        target.add(resource, quiz('revision'), literal(attempt.linkReview.revision), document)
        target.add(resource, quiz('reviewed'), literal(String(attempt.linkReview.reviewed)), document)
        if (attempt.linkReview.assessment) {
          target.add(resource, quiz('linkAssessment'), literal(JSON.stringify(attempt.linkReview.assessment)), document)
        }
      }
    })
  })
}

export async function loadSentenceWorkshopAttempts (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string,
  sourceAttempt: EnglishPracticeAttempt
): Promise<SentenceWorkshopAttempt[]> {
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/`
  const container = sym(`${root}workshops/`)
  const loaded = await loadDocument(store, container)
  if (!loaded.exists) return []
  const sourceUri = englishPracticeAttemptResource(workspaceUrl, sourceAttempt).uri
  const documents = store.each(container, ldp('contains'), undefined, container)
    .filter((term): term is NamedNode => term.termType === 'NamedNode')
  const results = (await Promise.all(documents.map(async document => {
    const attemptLoaded = await loadDocument(store, document)
    if (!attemptLoaded.exists) return undefined
    assertOwner(store, document, user)
    const subject = rootFor(document)
    const source = store.any(subject, quiz('sourceParagraph'), undefined, document)
    if (!source || source.termType !== 'NamedNode' || (source as NamedNode).uri !== sourceUri) return undefined
    const originalParagraph = requiredLiteral(store, subject, 'originalText', document)
    const revisedParagraph = requiredLiteral(store, subject, 'revision', document)
    const selectedIndexValue = store.anyValue(subject, quiz('selectedIndex'), undefined, document)
    const selectedIndex = selectedIndexValue === undefined ? undefined : Number(selectedIndexValue)
    const createdAt = requiredLiteral(store, subject, 'createdAt', document)
    const filename = document.uri.split('/').pop() ?? ''
    const prefix = `${sourceAttempt.id}-`
    const id = filename.startsWith(prefix) && filename.endsWith('.ttl') ? filename.slice(prefix.length, -4) : ''
    const sentences = store.each(subject, quiz('sentence'), undefined, document).map(resource => {
      const position = Number(requiredLiteral(store, resource as NamedNode | BlankNode, 'sentencePosition', document))
      const originalText = requiredLiteral(store, resource as NamedNode | BlankNode, 'originalText', document)
      const revision = requiredLiteral(store, resource as NamedNode | BlankNode, 'revision', document)
      const reviewed = requiredLiteral(store, resource as NamedNode | BlankNode, 'reviewed', document) === 'true'
      const sentenceResource = resource as NamedNode | BlankNode
      const serializedAssessment = store.anyValue(sentenceResource, quiz('sentenceAssessment'), undefined, document)
      let assessment: SentenceWorkshopResponse | undefined
      if (serializedAssessment) assessment = JSON.parse(serializedAssessment) as SentenceWorkshopResponse
      return {
        position,
        originalText,
        revision,
        reviewed,
        ...(assessment ? { assessment } : {})
      }
    }).sort((left, right) => left.position - right.position)
    const linkResource = store.any(subject, quiz('linkReview'), undefined, document)
    let linkReview: SentenceWorkshopLinkReview | undefined
    if (linkResource) {
      const linkSubject = linkResource as NamedNode | BlankNode
      const positionsValue = store.anyValue(linkSubject, quiz('linkPositions'), undefined, document)
      const serializedAssessment = store.anyValue(linkSubject, quiz('linkAssessment'), undefined, document)
      const positions = positionsValue ? JSON.parse(positionsValue) as number[] : []
      const assessment = serializedAssessment
        ? JSON.parse(serializedAssessment) as SentenceLinkWorkshopResponse
        : undefined
      linkReview = {
        positions,
        originalText: requiredLiteral(store, linkResource as NamedNode | BlankNode, 'originalText', document),
        revision: requiredLiteral(store, linkResource as NamedNode | BlankNode, 'revision', document),
        reviewed: requiredLiteral(store, linkResource as NamedNode | BlankNode, 'reviewed', document) === 'true',
        ...(assessment ? { assessment } : {})
      }
    }
    if (!/^[a-zA-Z0-9-]+$/.test(id) || !Number.isFinite(Date.parse(createdAt))) {
      throw new Error('Invalid Sentence Workshop attempt metadata.')
    }
    if (selectedIndex !== undefined &&
        (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= sentences.length)) {
      throw new Error('Invalid Sentence Workshop selected sentence.')
    }
    return {
      id,
      sourceAttemptId: sourceAttempt.id,
      originalParagraph,
      revisedParagraph,
      ...(selectedIndex === undefined ? {} : { selectedIndex }),
      sentences,
      ...(linkReview ? { linkReview } : {}),
      createdAt
    }
  }))).filter((attempt): attempt is SentenceWorkshopAttempt => attempt !== undefined)
  return results.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}

export async function loadEnglishPracticeAttempts (
  store: LiveStore,
  user: NamedNode,
  workspaceUrl: string
): Promise<EnglishPracticeAttempt[]> {
  const root = `${ensureTrailingSlash(validHttpUri(workspaceUrl))}english-practice/`
  const container = sym(`${root}attempts/`)
  const loaded = await loadDocument(store, container)
  if (!loaded.exists) return []
  const documents = store.each(container, ldp('contains'), undefined, container)
    .filter((term): term is NamedNode => term.termType === 'NamedNode')
  const results = (await Promise.all(documents.map(async document => {
    const attemptLoaded = await loadDocument(store, document)
    if (!attemptLoaded.exists) return undefined
    assertOwner(store, document, user)
    const subject = rootFor(document)
    const id = requiredLiteral(store, subject, 'attemptId', document)
    const practiceType = requiredLiteral(store, subject, 'practiceType', document)
    const gradeTerm = store.any(subject, quiz('grade'), undefined, document)
    const grade = gradeTerm?.termType === 'Literal' ? Number(gradeTerm.value) : undefined
    const promptId = requiredLiteral(store, subject, 'promptId', document)
    const prompt = requiredLiteral(store, subject, 'prompt', document)
    const response = requiredLiteral(store, subject, 'response', document)
    const activity = store.any(subject, dct('source'), undefined, document)
    const serializedFeedback = requiredLiteral(store, subject, 'feedback', document)
    const createdAt = requiredLiteral(store, subject, 'createdAt', document)
    if (!isEnglishPracticeType(practiceType) || !validGrade(grade)) throw new Error('Invalid English practice metadata.')
    validateIdentity(practiceType, promptId)
    if (!/^[a-zA-Z0-9-]+$/.test(id) || !Number.isFinite(Date.parse(createdAt))) {
      throw new Error('Invalid English practice attempt metadata.')
    }
    let feedback: unknown
    try {
      feedback = JSON.parse(serializedFeedback)
    } catch {
      throw new Error(`Invalid saved feedback for English practice attempt ${id}.`)
    }
    if (!isEssayFeedback(feedback)) throw new Error(`Invalid saved feedback for English practice attempt ${id}.`)
    return {
      id, practiceType, promptId,
      ...(grade === undefined ? {} : { grade }),
      prompt, response, feedback, createdAt,
      ...(activity?.termType === 'NamedNode' ? { activity } : {})
    }
  }))).filter((attempt): attempt is EnglishPracticeAttempt => attempt !== undefined)
  return results.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}
