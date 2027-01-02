// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { Fetcher, graph, type LiveStore } from 'rdflib'
import { buildPracticeSummaryTurtle, loadFurtherPractice, saveFurtherPracticeAttempt } from './furtherPracticePersistence'
import { recordAttempt } from './timesTables'
import MathPractice from './MathPractice'
import type TimesTablesSettings from './TimesTablesSettings'
import type TimesTablesRound from './TimesTablesRound'

const workspace = 'https://pod.example/a/custom/Questionnaires/'
const mathContainer = `${workspace}math/`
const tablesContainer = `${mathContainer}time-tables/`
const resource = `${tablesContainer}furtherPractice.ttl`
const fourByFive = { table: 4, multiplier: 5, product: 20 }
const fiveByFour = { table: 5, multiplier: 4, product: 20 }

it('builds a compact completion summary without question or answer records', () => {
  const turtle = buildPracticeSummaryTurtle(
    { activityType: 'fractions', score: 7, outOf: 10 },
    'https://pod.example/a/custom/Questionnaires/math/practice-summaries/summary.ttl',
    new Date('2027-01-02T00:00:00.000Z')
  )
  expect(turtle).toContain('quiz:Result')
  expect(turtle).toContain('dct:type "fractions"')
  expect(turtle).toContain('quiz:score "7"')
  expect(turtle).toContain('quiz:outOf "10"')
  expect(turtle).toContain('quiz:completed "true"')
  expect(turtle).toContain('dct:created "2027-01-02T00:00:00.000Z"')
  expect(turtle).not.toMatch(/question|answer|elapsed|fact-/i)
})

it('allows a future activity to use the same summary writer', () => {
  const turtle = buildPracticeSummaryTurtle(
    { activityType: 'spelling', score: 4, outOf: 5 },
    'https://pod.example/a/custom/Questionnaires/math/practice-summaries/future.ttl',
    new Date('2027-01-03T00:00:00.000Z')
  )
  expect(turtle).toContain('dct:type "spelling"')
  expect(turtle).toContain('quiz:score "4"')
  expect(turtle).toContain('quiz:outOf "5"')
})

it('stores per-skill Algebra progress in the existing summary document', () => {
  const turtle = buildPracticeSummaryTurtle(
    {
      activityType: 'algebra',
      score: 8,
      outOf: 10,
      skillScores: { 'expand-binomial': 5, factorise: 3 }
    },
    'https://pod.example/a/custom/Questionnaires/math/practice-summaries/algebra.ttl',
    new Date('2027-01-03T00:00:00.000Z')
  )
  expect(turtle).toContain('dct:description')
  expect(turtle).toContain('expand-binomial')
  expect(turtle).toContain('factorise')
})

function pod () {
  const containers = new Set([workspace])
  let data: string | undefined
  let version = 0
  const errors = { read: 0, write: 0, offline: false }
  const fetch = vi.fn(async (input: RequestInfo, options: RequestInit = {}) => {
    const uri = typeof input === 'string' ? input : input.url
    const headers = new Headers(options.headers)
    if (options.method === 'GET' && uri === resource) {
      if (errors.offline) throw new Error('Network unavailable')
      if (errors.read) return new Response(null, { status: errors.read })
      if (data === undefined) return new Response(null, { status: 404 })
      return new Response(data, { headers: { etag: `"${version}"`, 'Content-Type': 'text/turtle' } })
    }
    if (options.method === 'PUT' && [mathContainer, tablesContainer].includes(uri)) {
      const parent = uri === mathContainer ? workspace : mathContainer
      if (!containers.has(parent)) return new Response(null, { status: 409 })
      if (containers.has(uri)) return new Response(null, { status: 412 })
      containers.add(uri)
      return new Response(null, { status: 201 })
    }
    if (options.method === 'PUT' && uri === resource) {
      if (errors.write) return new Response(null, { status: errors.write })
      if (!containers.has(tablesContainer)) return new Response(null, { status: 409 })
      const matches = data === undefined ? headers.get('If-None-Match') === '*' : headers.get('If-Match') === `"${version}"`
      if (!matches) return new Response(null, { status: 412 })
      version += 1
      data = String(options.body)
      return new Response(null, { status: 201 })
    }
    throw new Error(`Unexpected request: ${options.method} ${uri}`)
  })
  const session = (): LiveStore => {
    const store = graph() as LiveStore
    new Fetcher(store, { fetch })
    return store
  }
  return { session, errors, fetch, data: () => data }
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('creates the exact resource lazily, deduplicates repeat attempts, and removes only the fast correct fact', async () => {
  const { session, fetch, data } = pod()
  const store = session()
  await expect(loadFurtherPractice(store, workspace)).resolves.toEqual([])
  await saveFurtherPracticeAttempt(store, workspace, recordAttempt(fourByFive, 20, 2999.9))
  expect(fetch.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false)

  await Promise.all([
    saveFurtherPracticeAttempt(store, workspace.slice(0, -1), recordAttempt(fourByFive, 20, 3000)),
    saveFurtherPracticeAttempt(store, workspace, recordAttempt(fourByFive, 0, 1000)),
    saveFurtherPracticeAttempt(store, workspace, recordAttempt(fiveByFour, 0, 3500))
  ])
  const writes = fetch.mock.calls.filter(([, options]) => options?.method === 'PUT')
  expect(writes.map(([uri]) => uri)).toEqual([mathContainer, tablesContainer, resource, resource])
  expect(new Headers(writes[0][1]?.headers).get('Link')).toBe('<http://www.w3.org/ns/ldp#BasicContainer>; rel="type"')
  expect(new Headers(writes[2][1]?.headers).get('If-None-Match')).toBe('*')
  expect(new Headers(writes[3][1]?.headers).get('If-Match')).toBe('"1"')
  expect(data()).toContain('hasPart')
  expect(data()).not.toMatch(/elapsed|answer|3000/)

  const later = session()
  await expect(loadFurtherPractice(later, workspace)).resolves.toEqual([fourByFive, fiveByFour])
  await saveFurtherPracticeAttempt(later, workspace, recordAttempt(fourByFive, 20, 2999.9))
  await expect(loadFurtherPractice(session(), workspace)).resolves.toEqual([fiveByFour])
  expect(data()).not.toContain('fact-4x5')
})

it('re-reads a conditional write conflict instead of dropping another session’s fact', async () => {
  const { session } = pod()
  await Promise.all([
    saveFurtherPracticeAttempt(session(), workspace, recordAttempt(fourByFive, 0, 1000)),
    saveFurtherPracticeAttempt(session(), workspace, recordAttempt(fiveByFour, 20, 7000))
  ])
  expect(new Set(await loadFurtherPractice(session(), workspace))).toEqual(new Set([fourByFive, fiveByFour]))
})

it('treats only 404 as an empty saved list, and surfaces read permission and network errors', async () => {
  const { session, errors } = pod()
  const store = session()
  await expect(loadFurtherPractice(store, workspace)).resolves.toEqual([])
  errors.read = 403
  await expect(loadFurtherPractice(store, workspace)).rejects.toThrow('HTTP 403')
  errors.offline = true
  await expect(loadFurtherPractice(store, workspace)).rejects.toThrow('Network unavailable')
})

function click (root: ShadowRoot, label: string): void {
  const button = Array.from(root.querySelectorAll<HTMLElement>('solid-ui-button'))
    .find(element => element.textContent?.trim() === label)!
  button.click()
}

async function submitAnswer (round: TimesTablesRound, answer: string): Promise<void> {
  const root = round.shadowRoot!
  root.querySelector<HTMLInputElement>('#answer')!.value = answer
  root.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { cancelable: true }))
  await round.updateComplete
}

it('replays saved facts in a fresh session and saves the retry outcome after showing a write denial', async () => {
  const { session, errors } = pod()
  await saveFurtherPracticeAttempt(session(), workspace, recordAttempt(fourByFive, 0, 1000))
  const math = new MathPractice()
  math.store = session()
  math.workspaceUrl = workspace
  errors.read = 403
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  document.body.append(math)
  await math.updateComplete
  const root = math.shadowRoot!
  click(root, 'Open Times tables')
  await math.updateComplete
  const settings = root.querySelector<TimesTablesSettings>('questionaire-times-tables-settings')!.shadowRoot!
  await vi.waitFor(() => expect(settings.querySelector('[role=alert]')?.textContent).toContain('HTTP 403'))

  errors.read = 0
  click(settings, 'Reload saved practice')
  await vi.waitFor(() => expect(settings.textContent).toContain('1 fact saved in your Pod.'))
  click(settings, 'Replay saved facts')
  await math.updateComplete
  const round = root.querySelector<TimesTablesRound>('questionaire-times-tables-round')!
  await round.updateComplete
  const practice = round.shadowRoot!
  expect(practice.querySelector('#prompt')?.textContent).toBe('4 × 5')
  expect(practice.querySelector('#progress')?.textContent).toBe('Question 1 of 1')
  now += 1000
  await submitAnswer(round, '0')
  click(practice, 'Continue')
  await round.updateComplete
  expect(practice.querySelector('#progress')?.textContent).toBe('Retry 1 of 1')
  errors.write = 403
  now += 2999.9
  await submitAnswer(round, '20')
  await vi.waitFor(() => expect(root.querySelector('[role=alert]')?.textContent).toContain('Could not save further practice: HTTP 403'))
  await expect(loadFurtherPractice(session(), workspace)).resolves.toEqual([fourByFive])

  errors.write = 0
  click(practice, 'Back to settings')
  await math.updateComplete
  const returned = root.querySelector<TimesTablesSettings>('questionaire-times-tables-settings')!.shadowRoot!
  await vi.waitFor(() => expect(returned.textContent).toContain('1 fact saved in your Pod.'))
  now = 10000
  click(returned, 'Replay saved facts')
  await math.updateComplete
  const replay = root.querySelector<TimesTablesRound>('questionaire-times-tables-round')!
  await replay.updateComplete
  const replayRoot = replay.shadowRoot!
  now += 7000
  await submitAnswer(replay, '20')
  expect(replayRoot.querySelector('#progress')?.textContent).toBe('Retry 1 of 1')
  now += 2999.9
  await submitAnswer(replay, '20')
  expect(replayRoot.querySelector('#complete')?.textContent).toBe('Practice complete')
  await expect(loadFurtherPractice(math.store, workspace)).resolves.toEqual([])
})
