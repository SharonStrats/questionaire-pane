import { graph, literal, Namespace, parse, sym, type LiveStore } from 'rdflib'
import { buildTurtleDocument, createContainerIfMissing, ensureTrailingSlash } from '../../../service/types'
import { factKey, timesTablesFacts, type MultiplicationFact, type TimesTablesAttempt } from './timesTables'
import { divisionProblemKey, divisionProblems, type DivisionAttempt, type DivisionProblem } from './division'
import { algebraSkills, type AlgebraSkill } from './algebra'
import { mathTopicDefinitions, type MathTopic } from './mathTopics'

const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const dct = Namespace('http://purl.org/dc/terms/')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const collection = sym('http://purl.org/dc/dcmitype/Collection')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const bank = new Map(timesTablesFacts.map(fact => [factKey(fact), fact]))
const writes = new WeakMap<LiveStore, Map<string, Promise<void>>>()

function paths (workspaceUrl: string) {
  const workspace = new URL(ensureTrailingSlash(workspaceUrl))
  if (!['https:', 'http:'].includes(workspace.protocol) || workspace.search || workspace.hash || workspace.username || workspace.password) {
    throw new Error('A valid Questionnaire workspace URL is required.')
  }
  const math = new URL('math/', workspace).href
  const timesTables = `${math}time-tables/`
  const document = sym(`${timesTables}furtherPractice.ttl`)
  return { math, timesTables, document, root: sym(`${document.uri}#saved`) }
}

function summaryPaths (workspaceUrl: string) {
  const workspace = new URL(ensureTrailingSlash(workspaceUrl))
  if (!['https:', 'http:'].includes(workspace.protocol) || workspace.search || workspace.hash || workspace.username || workspace.password) {
    throw new Error('A valid Questionnaire workspace URL is required.')
  }
  const math = new URL('math/', workspace).href
  const summaries = `${math}practice-summaries/`
  return { math, summaries }
}

function httpStatus (error: unknown): number | undefined {
  const failure = error as { response?: { status?: number }, status?: number } | undefined
  return failure?.response?.status ?? failure?.status
}

function podError (operation: 'load' | 'save', error: unknown): Error {
  const status = httpStatus(error)
  const detail = error instanceof Error ? error.message : String(error)
  const reason = status && !detail.includes(`HTTP ${status}`) ? `HTTP ${status} — ${detail}` : detail
  return new Error(`Could not ${operation} further practice: ${reason}`)
}

async function read (store: LiveStore, { document, root }: ReturnType<typeof paths>) {
  const snapshot = graph()
  const facts = new Map<string, MultiplicationFact>()
  try {
    const response = await store.fetcher.webOperation('GET', document.uri, {
      headers: { Accept: 'text/turtle' }, cache: 'no-cache'
    })
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
    if (response.responseText === undefined) throw new Error('The Pod did not return Turtle text.')
    parse(response.responseText, snapshot, document.uri, 'text/turtle')
    const prefix = `${document.uri}#fact-`
    for (const term of snapshot.each(root, dct('hasPart'), undefined, document)) {
      const key = term.value.slice(prefix.length)
      const fact = term.termType === 'NamedNode' && term.value.startsWith(prefix) && bank.get(key)
      if (!fact) throw new Error('The saved list contains an unrecognized times tables fact.')
      facts.set(key, fact)
    }
    return { snapshot, facts, exists: true, etag: response.headers.get('etag') }
  } catch (error) {
    if (httpStatus(error) === 404) return { snapshot, facts, exists: false, etag: null }
    throw podError('load', error)
  }
}

export interface PracticeSummary<ActivityType extends string = string> {
  readonly activityType: ActivityType
  readonly score: number
  readonly outOf: number
  readonly elapsedMs?: number
  readonly perfect?: boolean
  readonly skill?: AlgebraSkill
  readonly skillScores?: Partial<Record<AlgebraSkill, number>>
  readonly topic?: MathTopic
  readonly completedAt?: Date
}

export function buildPracticeSummaryTurtle (
  summary: Omit<PracticeSummary, 'completedAt'>,
  documentUri: string,
  completedAt: Date
): string {
  const document = sym(documentUri)
  const record = sym(`${document.uri}#summary`)
  return buildTurtleDocument(document, updated => {
    updated.add(record, rdf('type'), quiz('Result'), document)
    updated.add(record, dct('type'), literal(summary.activityType), document)
    updated.add(record, dct('created'), literal(completedAt.toISOString()), document)
    if (summary.skill) updated.add(record, dct('subject'), literal(summary.skill), document)
    if (summary.skillScores) updated.add(record, dct('description'), literal(JSON.stringify(summary.skillScores)), document)
    updated.add(record, quiz('score'), literal(String(summary.score)), document)
    updated.add(record, quiz('outOf'), literal(String(summary.outOf)), document)
    if (summary.elapsedMs !== undefined) updated.add(record, quiz('elapsedMs'), literal(String(summary.elapsedMs)), document)
    updated.add(record, quiz('completed'), literal('true'), document)
  })
}

export async function loadAlgebraProgress (store: LiveStore, workspaceUrl: string): Promise<Record<AlgebraSkill, number>> {
  const progress = Object.fromEntries(algebraSkills.map(skill => [skill, 0])) as Record<AlgebraSkill, number>
  const location = summaryPaths(workspaceUrl)
  const container = sym(location.summaries)
  const containerResponse = await store.fetcher.webOperation('GET', location.summaries, {
    headers: { Accept: 'text/turtle' }, cache: 'no-cache'
  })
  if (containerResponse.status === 404) return progress
  if (!containerResponse.ok) throw podError('load', Object.assign(new Error(`HTTP ${containerResponse.status}`), { status: containerResponse.status }))
  if (containerResponse.responseText === undefined) throw new Error('The Pod did not return Turtle text.')
  const index = graph()
  parse(containerResponse.responseText, index, location.summaries, 'text/turtle')
  const documents = index.each(container, ldp('contains')).filter(term =>
    term.termType === 'NamedNode' && term.value.endsWith('.ttl')
  )
  await Promise.all(documents.map(async term => {
    const document = sym(term.value)
    const response = await store.fetcher.webOperation('GET', document.uri, {
      headers: { Accept: 'text/turtle' }, cache: 'no-cache'
    })
    if (!response.ok) {
      if (response.status === 404) return
      throw podError('load', Object.assign(new Error(`HTTP ${response.status}`), { status: response.status }))
    }

    if (response.responseText === undefined) throw new Error('The Pod did not return Turtle text.')
    const summary = graph()
    parse(response.responseText, summary, document.uri, 'text/turtle')
    const record = sym(`${document.uri}#summary`)
    const activity = summary.any(record, dct('type'), undefined, document)?.value
    const skill = summary.any(record, dct('subject'), undefined, document)?.value as AlgebraSkill | undefined
    const score = Number(summary.any(record, quiz('score'), undefined, document)?.value)
    if (activity === 'algebra') {
      const description = summary.any(record, dct('description'), undefined, document)?.value
      let skillScores: Partial<Record<AlgebraSkill, number>> | undefined
      try {
        skillScores = description ? JSON.parse(description) as Partial<Record<AlgebraSkill, number>> : undefined
      } catch {
        skillScores = undefined
      }
      if (skillScores) {
        algebraSkills.forEach(candidate => {
          const candidateScore = skillScores?.[candidate]
          if (typeof candidateScore === 'number' && candidateScore > 0) progress[candidate] += candidateScore
        })
      } else if (skill && algebraSkills.includes(skill) && Number.isFinite(score) && score > 0) {
        progress[skill] += score
      }
    }
  }))
  return progress
}

export async function loadMathTopicProgress (
  store: LiveStore,
  workspaceUrl: string,
  topic: MathTopic
): Promise<Record<string, number>> {
  const progress = Object.fromEntries(mathTopicDefinitions[topic].skills.map(skill => [skill, 0]))
  const location = summaryPaths(workspaceUrl)
  const container = sym(location.summaries)
  const containerResponse = await store.fetcher.webOperation('GET', location.summaries, {
    headers: { Accept: 'text/turtle' }, cache: 'no-cache'
  })
  if (containerResponse.status === 404) return progress
  if (!containerResponse.ok) throw podError('load', Object.assign(new Error(`HTTP ${containerResponse.status}`), { status: containerResponse.status }))
  if (containerResponse.responseText === undefined) throw new Error('The Pod did not return Turtle text.')
  const index = graph()
  parse(containerResponse.responseText, index, location.summaries, 'text/turtle')
  const documents = index.each(container, ldp('contains')).filter(term =>
    term.termType === 'NamedNode' && term.value.endsWith('.ttl')
  )
  await Promise.all(documents.map(async term => {
    const document = sym(term.value)
    const response = await store.fetcher.webOperation('GET', document.uri, {
      headers: { Accept: 'text/turtle' }, cache: 'no-cache'
    })
    if (!response.ok) {
      if (response.status === 404) return
      throw podError('load', Object.assign(new Error(`HTTP ${response.status}`), { status: response.status }))
    }
    if (response.responseText === undefined) throw new Error('The Pod did not return Turtle text.')
    const summary = graph()
    parse(response.responseText, summary, document.uri, 'text/turtle')
    const record = sym(`${document.uri}#summary`)
    if (summary.any(record, dct('type'), undefined, document)?.value !== topic) return
    const description = summary.any(record, dct('description'), undefined, document)?.value
    if (!description) return
    let scores: Record<string, number>
    try {
      scores = JSON.parse(description) as Record<string, number>
    } catch {
      return
    }
    mathTopicDefinitions[topic].skills.forEach(skill => {
      if (typeof scores[skill] === 'number' && scores[skill] > 0) progress[skill] += scores[skill]
    })
  }))
  return progress
}

export async function savePracticeSummary (
  store: LiveStore,
  workspaceUrl: string,
  summary: PracticeSummary
): Promise<void> {
  if (!summary.activityType.trim() || !Number.isInteger(summary.score) || !Number.isInteger(summary.outOf) ||
    summary.score < 0 || summary.outOf < 1 || summary.score > summary.outOf ||
    (summary.elapsedMs !== undefined && (!Number.isFinite(summary.elapsedMs) || summary.elapsedMs < 0))) {
    throw new Error('A practice summary must contain a valid score.')
  }
  const location = summaryPaths(workspaceUrl)
  const timestamp = summary.completedAt ?? new Date()
  const id = `${timestamp.toISOString().replace(/[-:.]/g, '')}-${Math.random().toString(36).slice(2, 8)}`
  const document = sym(`${location.summaries}${id}.ttl`)
  const queue = writes.get(store) ?? new Map<string, Promise<void>>()
  writes.set(store, queue)
  const previous = queue.get(document.uri) ?? Promise.resolve()
  const operation = previous.catch(() => undefined).then(async () => {
    const data = buildPracticeSummaryTurtle(summary, document.uri, timestamp)
    await createContainerIfMissing(store, location.math)
    await createContainerIfMissing(store, location.summaries)
    const response = await store.fetcher.webOperation('PUT', document.uri, {
      data, contentType: 'text/turtle', headers: { 'If-None-Match': '*' }
    })
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
  })
  queue.set(document.uri, operation)
  try {
    await operation
  } finally {
    if (queue.get(document.uri) === operation) queue.delete(document.uri)
  }
}

export async function loadFurtherPractice (store: LiveStore, workspaceUrl: string): Promise<MultiplicationFact[]> {
  const location = paths(workspaceUrl)
  await writes.get(store)?.get(location.document.uri)?.catch(() => undefined)
  return [...(await read(store, location)).facts.values()]
}

export async function saveFurtherPracticeAttempt (
  store: LiveStore, workspaceUrl: string, { fact, needsFurtherPractice }: TimesTablesAttempt
): Promise<void> {
  const location = paths(workspaceUrl)
  const { document, root, math, timesTables } = location
  const key = factKey(fact)
  if (!bank.has(key)) throw podError('save', new Error('Unrecognized times tables fact.'))
  const member = sym(`${document.uri}#fact-${key}`)
  const queue = writes.get(store) ?? new Map<string, Promise<void>>()
  writes.set(store, queue)
  const previous = queue.get(document.uri) ?? Promise.resolve()
  const operation = previous.catch(() => undefined).then(async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { snapshot, facts, exists, etag } = await read(store, location)
      if (facts.has(key) === needsFurtherPractice) return
      if (exists && !etag) throw podError('save', new Error('The Pod did not provide an ETag for a safe update.'))
      const data = buildTurtleDocument(document, updated => {
        for (const statement of snapshot.statements) updated.add(statement)
        updated.add(root, rdf('type'), collection, document)
        if (needsFurtherPractice) updated.add(root, dct('hasPart'), member, document)
        else updated.removeMatches(root, dct('hasPart'), member, document)
      })
      if (!exists) {
        try {
          await createContainerIfMissing(store, math)
          await createContainerIfMissing(store, timesTables)
        } catch (error) {
          throw podError('save', error)
        }


      }
      try {
        const response = await store.fetcher.webOperation('PUT', document.uri, {
          data, contentType: 'text/turtle',
          headers: exists ? { 'If-Match': etag! } : { 'If-None-Match': '*' }
        })
        if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
        return
      } catch (error) {
        if (![409, 412].includes(httpStatus(error) ?? 0) || attempt === 2) throw podError('save', error)
      }
    }

  })
  queue.set(document.uri, operation)
  try {
    await operation
  } finally {
    if (queue.get(document.uri) === operation) queue.delete(document.uri)
  }
}

function divisionLocation (workspaceUrl: string) {
  const workspace = new URL(ensureTrailingSlash(workspaceUrl))
  if (!['https:', 'http:'].includes(workspace.protocol) || workspace.search || workspace.hash || workspace.username || workspace.password) {
    throw new Error('A valid Questionnaire workspace URL is required.')
  }
  const math = new URL('math/', workspace).href
  const directory = `${math}long-division/`
  const document = sym(`${directory}furtherPractice.ttl`)
  return { math, directory, document, root: sym(`${document.uri}#saved`) }
}

export async function loadDivisionPractice (store: LiveStore, workspaceUrl: string): Promise<DivisionProblem[]> {
  const location = divisionLocation(workspaceUrl)
  await writes.get(store)?.get(location.document.uri)?.catch(() => undefined)
  const snapshot = graph()
  const bank = new Map(divisionProblems.map(problem => [divisionProblemKey(problem), problem]))
  try {
    const response = await store.fetcher.webOperation('GET', location.document.uri, { headers: { Accept: 'text/turtle' }, cache: 'no-cache' })
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
    if (response.responseText === undefined) throw new Error('The Pod did not return Turtle text.')
    parse(response.responseText, snapshot, location.document.uri, 'text/turtle')
    return snapshot.each(location.root, dct('hasPart'), undefined, location.document)
      .map(term => bank.get(term.value.slice(`${location.document.uri}#problem-`.length)))
      .filter((problem): problem is DivisionProblem => Boolean(problem))
  } catch (error) {
    if (httpStatus(error) === 404) return []
    throw podError('load', error)
  }
}

export async function saveDivisionPracticeAttempt (
  store: LiveStore, workspaceUrl: string, { problem, needsFurtherPractice }: DivisionAttempt
): Promise<void> {
  const location = divisionLocation(workspaceUrl)
  const key = divisionProblemKey(problem)
  if (!divisionProblems.some(candidate => divisionProblemKey(candidate) === key)) throw podError('save', new Error('Unrecognized long-division problem.'))
  const member = sym(`${location.document.uri}#problem-${key}`)
  const queue = writes.get(store) ?? new Map<string, Promise<void>>()
  writes.set(store, queue)
  const previous = queue.get(location.document.uri) ?? Promise.resolve()
  const operation = previous.catch(() => undefined).then(async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const snapshot = graph()
      let exists = true
      let etag: string | null = null
      try {
        const response = await store.fetcher.webOperation('GET', location.document.uri, { headers: { Accept: 'text/turtle' }, cache: 'no-cache' })
        if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
        if (response.responseText === undefined) throw new Error('The Pod did not return Turtle text.')
        parse(response.responseText, snapshot, location.document.uri, 'text/turtle')
        etag = response.headers.get('etag')
      } catch (error) {
        if (httpStatus(error) !== 404) throw podError('save', error)
        exists = false
      }
      const root = location.root
      const alreadySaved = snapshot.holds(root, dct('hasPart'), member, location.document)
      if (alreadySaved === needsFurtherPractice) return
      if (exists && !etag) throw podError('save', new Error('The Pod did not provide an ETag for a safe update.'))
      const data = buildTurtleDocument(location.document, updated => {
        for (const statement of snapshot.statements) updated.add(statement)
        updated.add(root, rdf('type'), collection, location.document)
        if (needsFurtherPractice) updated.add(root, dct('hasPart'), member, location.document)
        else updated.removeMatches(root, dct('hasPart'), member, location.document)
      })
      if (!exists) {
        await createContainerIfMissing(store, location.math)
        await createContainerIfMissing(store, location.directory)
      }
      try {
        const response = await store.fetcher.webOperation('PUT', location.document.uri, {
          data, contentType: 'text/turtle', headers: exists ? { 'If-Match': etag! } : { 'If-None-Match': '*' }
        })
        if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
        return
      } catch (error) {
        if (![409, 412].includes(httpStatus(error) ?? 0) || attempt === 2) throw podError('save', error)
      }
    }
  })
  queue.set(location.document.uri, operation)
  try { await operation } finally {
    if (queue.get(location.document.uri) === operation) queue.delete(location.document.uri)
  }
}
