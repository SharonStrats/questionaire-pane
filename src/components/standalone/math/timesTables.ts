import bank from './timesTablesBank.json'

export interface MultiplicationFact {
  readonly table: number
  readonly multiplier: number
  readonly product: number
}

export function factKey ({ table, multiplier }: MultiplicationFact): string {
  return `${table}x${multiplier}`
}

export const timesTablesFacts: readonly MultiplicationFact[] = bank.map(([table, multiplier, product]) => ({
  table, multiplier, product
}))
export const availableTables = [...new Set(timesTablesFacts.map(fact => fact.table))]
export const roundSize = 10

export function selectRound (tables: readonly number[], random = Math.random, count = roundSize): MultiplicationFact[] {
  const pool = timesTablesFacts.filter(fact => tables.includes(fact.table))
  const selected = Math.min(count, pool.length)
  // A partial Fisher–Yates shuffle samples without replacement.
  for (let index = 0; index < selected; index += 1) {
    const next = index + Math.floor(random() * (pool.length - index))
    const fact = pool[next]
    pool[next] = pool[index]
    pool[index] = fact
  }
  return pool.slice(0, selected)
}

const developingFluency = { id: 'developing', label: 'Developing fluency – some hesitation', lowerMs: 7000 } as const
const excellentFluency = { id: 'excellent', label: 'Excellent – automatic recall', lowerMs: 0 } as const
const fluencyBands = [
  { id: 'not-automatic', label: 'Not yet automatic', lowerMs: 12000, exclusive: true },
  { id: 'working-it-out', label: 'Probably still working it out', lowerMs: 9000 },
  developingFluency,
  { id: 'good', label: 'Good – confident recall', lowerMs: 6000 },
  excellentFluency
] as const

export function classifyFluency (elapsedMs: number): typeof fluencyBands[number] {
  return fluencyBands.find(band => elapsedMs > band.lowerMs ||
    (!('exclusive' in band) && elapsedMs === band.lowerMs)) ?? excellentFluency
}

export interface TimesTablesAttempt {
  fact: MultiplicationFact
  answer: number
  correct: boolean
  elapsedMs: number
  fluency: ReturnType<typeof classifyFluency>
  needsFurtherPractice: boolean
}

export function recordAttempt (fact: MultiplicationFact, answer: number, elapsedMs: number): TimesTablesAttempt {
  const correct = answer === fact.product
  return {
    fact, answer, correct, elapsedMs, fluency: classifyFluency(elapsedMs),
    needsFurtherPractice: !correct || elapsedMs >= developingFluency.lowerMs
  }
}

export function selectRetryFacts (attempts: readonly TimesTablesAttempt[]): MultiplicationFact[] {
  return [...new Map(attempts.filter(attempt => attempt.needsFurtherPractice)
    .map(({ fact }) => [factKey(fact), fact] as const)).values()]
}
