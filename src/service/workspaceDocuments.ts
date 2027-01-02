import { Namespace, sym, type LiveStore, type NamedNode } from 'rdflib'
import { disco } from '../namespaces'
import { ensureQuestionnaireWorkspace } from '../standalone/library'
import { createDocumentIfMissing } from './types'

const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const dct = Namespace('http://purl.org/dc/terms/')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const schema = Namespace('https://schema.org/')
const documentShareType = quiz('DocumentShare')
const sharedDocumentPredicate = quiz('sharedDocument')

export type WorkspaceDocument = {
  resource: NamedNode
  title: string
  folder: string
  mediaType?: string
  notification?: NamedNode
  stored?: boolean
}

const internalFiles = new Set(['catalog.ttl', 'learning-library.ttl'])
const packageTypes = new Set([disco('Questionnaire').value, schema('Quiz').value, quiz('StudyModule').value])

function statusOf (error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const failure = error as { status?: number, response?: { status?: number } }
  return failure.response?.status ?? failure.status
}

function fileName (uri: string): string {
  const path = uri.replace(/\/+$/, '')
  return decodeURIComponent(path.slice(path.lastIndexOf('/') + 1))
}

function folderName (workspace: string, uri: string): string {
  const base = workspace.replace(/\/+$/, '') + '/'
  const relative = uri.startsWith(base) ? uri.slice(base.length) : uri
  const segments = relative.split('/').filter(Boolean)
  return segments.slice(0, -1).join(' / ') || 'Questionnaires'
}

function mediaTypeFor (name: string): string | undefined {
  const extension = name.split('.').pop()?.toLowerCase()
  return {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    odt: 'application/vnd.oasis.opendocument.text',
    txt: 'text/plain',
    md: 'text/markdown',
    rtf: 'application/rtf',
    csv: 'text/csv',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  }[extension ?? '']
}

function isHumanReadableDocument (name: string): boolean {
  return mediaTypeFor(name) !== undefined
}

export async function loadWorkspaceDocuments (
  store: LiveStore, user: NamedNode, workspaceUrl?: string
): Promise<WorkspaceDocument[]> {
  const workspace = workspaceUrl ?? await ensureQuestionnaireWorkspace(store, user)
  if (!store.fetcher) throw new Error('Unable to discover workspace documents: no Pod fetcher.')
  const root = workspace.replace(/\/+$/, '') + '/'
  const documents: WorkspaceDocument[] = []
  const visited = new Set<string>()

  const visit = async (containerUrl: string): Promise<void> => {
    const container = sym(containerUrl)
    if (visited.has(container.value)) return
    visited.add(container.value)
    try {
      await store.fetcher!.load(container)
    } catch (error) {
      if (statusOf(error) === 404) return
      throw error
    }
    const children = (store.each(container, ldp('contains')) as NamedNode[])
      .filter(child => child.termType === 'NamedNode')
    const index = children.find(child => child.value.endsWith('/index.ttl'))
    if (index) {
      try {
        await store.fetcher!.load(index)
        const subject = sym(`${index.value}#this`)
        if (store.each(subject, rdf('type'), undefined, index).some(type => packageTypes.has(type.value))) return
      } catch {
        // Continue through ordinary folders with unreadable index files.
      }
    }
    await Promise.all(children.map(async child => {
      if (child.value.endsWith('/')) return visit(child.value)
      const name = fileName(child.value)
      if (internalFiles.has(name)) return
      if (name.endsWith('.ttl')) {
        try {
          await store.fetcher!.load(child)
          const subject = sym(`${child.value}#this`)
          const isMath = store.holds(child, rdf('type'), quiz('MathPracticeAssignment'), child) ||
            store.holds(subject, rdf('type'), quiz('MathPracticeAssignment'), child)
          if (isMath) {
            documents.push({
              resource: child,
              title: store.anyValue(child, dct('title')) ?? name.replace(/\.ttl$/i, ''),
              folder: folderName(root, child.value)
            })
          }
        } catch {
          // A malformed optional resource should not prevent other workspace documents from loading.
        }
        return
      }
      if (!isHumanReadableDocument(name)) return
      const title = store.anyValue(child, dct('title')) ?? name
      documents.push({ resource: child, title, folder: folderName(root, child.value), mediaType: mediaTypeFor(name) })
    }))
  }

  await visit(root)
  return documents.sort((left, right) => left.folder.localeCompare(right.folder) || left.title.localeCompare(right.title))
}

export async function loadInboxSharedDocuments (
  store: LiveStore, user: NamedNode
): Promise<WorkspaceDocument[]> {
  if (!store.fetcher) throw new Error('Unable to discover shared documents: no Pod fetcher.')
  await store.fetcher.load(user)
  const inbox = store.any(user, ldp('inbox'))
  if (inbox?.termType !== 'NamedNode') return []
  await store.fetcher.load(sym(inbox.value).doc())
  const notifications = store.each(sym(inbox.value), ldp('contains'))
    .filter((item): item is NamedNode => item.termType === 'NamedNode')
  const documents: WorkspaceDocument[] = []
  for (const notification of notifications) {
    await store.fetcher.load(notification.doc())
    if (store.holds(notification, rdf('type'), documentShareType, notification.doc())) {
      const resource = store.any(notification, sharedDocumentPredicate, undefined, notification.doc())
      if (resource?.termType === 'NamedNode') {
        const name = fileName(resource.value)
        documents.push({
          resource: sym(resource.value),
          title: store.anyValue(notification, dct('title'), undefined, notification.doc()) ?? name,
          folder: 'Shared with me',
          mediaType: mediaTypeFor(name),
          notification
        })
      }
    }
  }
  return documents
}

function sharedDocumentsDocument (workspace: string): NamedNode {
  return sym(`${workspace.replace(/\/+$/, '')}/shared-documents.ttl`)
}

export async function loadStoredSharedDocuments (
  store: LiveStore, user: NamedNode, workspace: string
): Promise<WorkspaceDocument[]> {
  const document = sharedDocumentsDocument(workspace)
  if (!store.fetcher) throw new Error('Unable to load shared documents: no Pod fetcher.')
  try {
    await store.fetcher.load(document)
  } catch {
    return []
  }
  const root = sym(`${document.value}#this`)
  return store.each(root, dct('references'), undefined, document)
    .filter((resource): resource is NamedNode => resource.termType === 'NamedNode')
    .map(resource => ({
      resource,
      title: store.anyValue(resource, dct('title'), undefined, document) ?? fileName(resource.value),
      folder: 'Shared with me',
      mediaType: mediaTypeFor(fileName(resource.value)),
      stored: true
    }))
}

export async function storeSharedDocument (
  store: LiveStore, user: NamedNode, workspace: string, shared: WorkspaceDocument
): Promise<void> {
  if (!store.fetcher) throw new Error('Unable to save shared document: no Pod fetcher.')
  const document = sharedDocumentsDocument(workspace)
  await createDocumentIfMissing(store, document, '@prefix dct: <http://purl.org/dc/terms/> .')
  const existing = await loadStoredSharedDocuments(store, user, workspace)
  const entries = new Map(existing.map(entry => [entry.resource.value, entry]))
  entries.set(shared.resource.value, shared)
  const references = [...entries.values()].map(entry => `dct:references <${entry.resource.value}>`).join(' ; ')
  const titles = [...entries.values()]
    .map(entry => `<${entry.resource.value}> dct:title "${entry.title.replace(/"/g, '\\"')}" .`)
    .join('\n')
  const turtle = `@prefix dct: <http://purl.org/dc/terms/> .
<${document.value}#this> ${references} .
${titles}`
  await store.fetcher.webOperation('PUT', document.value, {
    contentType: 'text/turtle',
    data: turtle
  })
}
