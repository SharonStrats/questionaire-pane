import { graph, literal, Namespace, serialize, sym, type LiveStore, type NamedNode } from 'rdflib'
import { ensureQuestionnaireWorkspace } from '../standalone/library'
import { createContainerIfMissing, ensureTrailingSlash } from './types'

const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const dct = Namespace('http://purl.org/dc/terms/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')

export type MathPracticeModule = 'multiplication' | 'fractions' | 'division'

function moduleSlug (module: MathPracticeModule): string {
  return module
}

function titleFor (module: MathPracticeModule): string {
  return module === 'multiplication' ? 'Times Tables' : module === 'division' ? 'Long Division' : 'Fractions'
}

export async function createMathPracticeAssignmentResource (
  store: LiveStore,
  user: NamedNode,
  module: MathPracticeModule,
  title = `Math Practice: ${titleFor(module)}`,
  questionCount = 10,
  tables: readonly number[] = []
): Promise<NamedNode> {
  const workspace = await ensureQuestionnaireWorkspace(store, user)
  const folder = `${ensureTrailingSlash(workspace)}Math/${moduleSlug(module)}/`
  await createContainerIfMissing(store, `${ensureTrailingSlash(workspace)}Math/`)
  await createContainerIfMissing(store, folder)
  const id = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now()}`
  const resource = sym(`${folder}${id}.ttl`)
  const data = graph()
  data.add(resource, rdf('type'), quiz('MathPracticeAssignment'), resource)
  data.add(resource, dct('title'), literal(title), resource)
  data.add(resource, dct('type'), literal('math-practice'), resource)
  data.add(resource, dct('extent'), literal(String(Math.max(1, Math.min(30, questionCount)))), resource)
  if (module === 'multiplication' && tables.length) {
    data.add(resource, quiz('practiceTables'), literal(tables.join(',')), resource)
  }
  const turtle = serialize(resource, data, resource.uri, 'text/turtle')
  if (typeof turtle !== 'string' || !store.fetcher) throw new Error('Unable to serialize the Math Practice assignment resource.')
  const response = await store.fetcher.webOperation('PUT', resource.uri, {
    data: turtle,
    contentType: 'text/turtle',
    headers: { 'If-None-Match': '*' }
  })
  if (!response.ok && response.status !== 412) throw new Error(`Unable to create the Math Practice assignment resource: HTTP ${response.status}`)
  return resource
}

export function mathPracticeTablesFromResource (store: LiveStore, resource: NamedNode): number[] {
  const value = store.anyValue(resource, quiz('practiceTables'), undefined, resource) ??
    store.anyValue(resource, quiz('practiceTables'), undefined, resource.doc())
  if (!value) return []
  return String(value).split(',').map(Number).filter(table => Number.isInteger(table) && table > 0)
}

export function mathPracticeQuestionCountFromResource (store: LiveStore, resource: NamedNode): number | undefined {
  const value = store.anyValue(resource, dct('extent'), undefined, resource) ??
    store.anyValue(resource, dct('extent'), undefined, resource.doc())
  const count = Number(value)
  return Number.isInteger(count) && count > 0 ? Math.min(30, count) : undefined
}

export function mathPracticeModuleFromResource (resource: NamedNode | string): MathPracticeModule | undefined {
  const uri = typeof resource === 'string' ? resource : resource.uri
  const match = /\/Math\/(multiplication|fractions|division)\//i.exec(decodeURIComponent(uri))
  return match?.[1].toLowerCase() as MathPracticeModule | undefined
}
