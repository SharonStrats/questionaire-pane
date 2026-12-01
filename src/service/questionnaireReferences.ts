import { literal, st, sym, type IndexedFormula, type LiveStore, type NamedNode } from 'rdflib'
import { questionairePredicates } from './predicates'
import { prepareQuestionImage } from './imageUpload'
import { createContainerIfMissing } from './types'

export interface QuestionnaireReference {
  url: string
  name: string
  mediaType: string
}

export const MAX_QUESTIONNAIRE_REFERENCES = 2
const predicates = questionairePredicates.questionnaire

export function validateQuestionnaireReferences (references: QuestionnaireReference[]) {
  if (references.length > MAX_QUESTIONNAIRE_REFERENCES) {
    throw new Error('Attach up to two reference materials.')
  }
  const urls = new Set<string>()
  for (const reference of references) {
    const url = new URL(reference.url)
    if (!['https:', 'http:'].includes(url.protocol) || !reference.name.trim()) {
      throw new Error('Each reference needs a name and an HTTP or HTTPS link.')
    }
    if (urls.has(reference.url)) throw new Error('This reference is already attached.')
    urls.add(reference.url)
  }
}

export function readQuestionnaireReferences (store: IndexedFormula, resource: NamedNode): QuestionnaireReference[] {
  return store.each(resource, predicates.references, undefined, resource.doc())
    .filter((term): term is NamedNode => term.termType === 'NamedNode')
    .map(term => ({
      url: term.value,
      name: store.any(term, predicates.referenceName, undefined, resource.doc())?.value ?? term.value,
      mediaType: store.any(term, predicates.referenceMediaType, undefined, resource.doc())?.value ?? ''
    }))
}

export function questionnaireReferenceStatements (resource: NamedNode, references: QuestionnaireReference[]) {
  validateQuestionnaireReferences(references)
  return references.flatMap(reference => {
    const attachment = sym(reference.url)
    return [
      st(resource, predicates.references, attachment, resource.doc()),
      st(attachment, predicates.referenceName, literal(reference.name.trim()), resource.doc()),
      st(attachment, predicates.referenceMediaType, literal(reference.mediaType), resource.doc())
    ]
  })
}

const documentTypes: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv'
}

export async function uploadQuestionnaireReference (store: LiveStore, subject: NamedNode, source: File): Promise<QuestionnaireReference> {
  if (!store.fetcher) throw new Error('No authenticated Pod fetcher is available.')
  const extension = source.name.split('.').pop()?.toLowerCase() ?? ''
  let file: File
  if (source.type.startsWith('image/') || /\.(heic|heif|png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(source.name)) {
    file = await prepareQuestionImage(source)
  } else {
    const type = documentTypes[extension]
    if (!type) throw new Error('Choose an image, PDF, Word, Excel, PowerPoint, CSV, or text document.')
    file = new File([source], source.name, { type, lastModified: source.lastModified })
  }
  const folder = `${subject.doc().uri.replace(/index\.ttl$/, '')}references/`
  await createContainerIfMissing(store, folder)
  const url = `${folder}${crypto.randomUUID()}-${encodeURIComponent(file.name)}`
  const response = await store.fetcher._fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': file.type, 'If-None-Match': '*' },
    credentials: 'include',
    body: file
  })
  if (!response.ok) throw new Error(`Unable to upload reference ${file.name} (HTTP ${response.status}).`)
  return { url, name: file.name, mediaType: file.type }
}

export async function publishQuestionnaireReferences (
  store: LiveStore,
  baseUrl: string,
  publishedBaseUrl: string,
  references: QuestionnaireReference[]
): Promise<QuestionnaireReference[]> {
  validateQuestionnaireReferences(references)
  const fetcher = store.fetcher
  if (!fetcher) throw new Error('No authenticated Pod fetcher is available.')
  const result: QuestionnaireReference[] = []
  const folder = `${publishedBaseUrl}references/`
  if (references.some(reference => reference.url.startsWith(`${baseUrl}references/`))) {
    await createContainerIfMissing(store, folder)
  }
  for (const reference of references) {
    if (!reference.url.startsWith(`${baseUrl}references/`)) {
      result.push(reference)
      continue
    }
    const response = await fetcher._fetch(reference.url, { method: 'GET', credentials: 'include' })
    if (!response.ok) throw new Error(`Unable to read reference ${reference.name} (HTTP ${response.status}).`)
    const url = `${folder}${reference.url.slice(`${baseUrl}references/`.length)}`
    const uploaded = await fetcher._fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': reference.mediaType || response.headers.get('content-type') || 'application/octet-stream',
        'If-None-Match': '*'
      },
      credentials: 'include',
      body: await response.blob()
    })
    if (!uploaded.ok) throw new Error(`Unable to publish reference ${reference.name} (HTTP ${uploaded.status}).`)
    result.push({ ...reference, url })
  }
  return result
}
