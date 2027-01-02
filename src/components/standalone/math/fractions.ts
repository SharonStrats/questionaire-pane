export type FractionOperation = 'addition' | 'subtraction'
export type FractionCategory = 'same-denominator' | 'different-denominators' | 'mixed-denominators'

export interface Fraction {
  readonly numerator: number
  readonly denominator: number
}

export interface FractionExample {
  readonly id: string
  readonly category: FractionCategory
  readonly operation: FractionOperation
  readonly left: Fraction
  readonly right: Fraction
  readonly answer: Fraction
  readonly timeLimitMs: number
}

const asFractionExamples = (bank: unknown): readonly FractionExample[] => bank as readonly FractionExample[]

export const fractionExamples: readonly FractionExample[] = [
  ...asFractionExamples(sameDenominatorBank),
  ...asFractionExamples(differentDenominatorsBank)
]

export const fractionCategories: readonly FractionCategory[] = [
  'same-denominator', 'different-denominators', 'mixed-denominators'
]

export function selectFractionRound (
  operation: FractionOperation | 'both' = 'both',
  category: FractionCategory = 'mixed-denominators',
  random = Math.random,
  count = 10
): FractionExample[] {
  const pool = fractionExamples.filter(example =>
    (operation === 'both' || example.operation === operation) &&
    (category === 'mixed-denominators' ||
      example.category === category)
  ).slice()
  const selected = Math.min(count, pool.length)
  for (let index = 0; index < selected; index += 1) {
    const next = index + Math.floor(random() * (pool.length - index))
    ;[pool[index], pool[next]] = [pool[next], pool[index]]
  }
  return pool.slice(0, selected)
}

export function fractionAnswerIsCorrect (example: FractionExample, numerator: number, denominator: number): boolean {
  return denominator !== 0 && numerator * example.answer.denominator === example.answer.numerator * denominator
}

function greatestCommonDivisor (left: number, right: number): number {
  let a = Math.abs(left)
  let b = Math.abs(right)
  while (b !== 0) {
    ;[a, b] = [b, a % b]
  }
  return a
}

export function fractionIsReduced (numerator: number, denominator: number): boolean {
  return denominator !== 0 && greatestCommonDivisor(numerator, denominator) === 1
}

export function fractionRequiresMixedNumber (example: FractionExample): boolean {
  return example.answer.numerator > example.answer.denominator
}

export function mixedFractionAnswerIsCorrect (
  example: FractionExample,
  whole: number,
  numerator: number,
  denominator: number
): boolean {
  return fractionRequiresMixedNumber(example) &&
    Number.isInteger(whole) && whole >= 0 &&
    Number.isInteger(numerator) && numerator >= 0 &&
    Number.isInteger(denominator) && denominator > 0 &&
    numerator < denominator &&
    fractionIsReduced(numerator, denominator) &&
    (whole * denominator + numerator) * example.answer.denominator ===
      example.answer.numerator * denominator
}

export interface FractionAttempt {
  readonly example: FractionExample
  readonly numerator: number
  readonly denominator: number
  readonly correct: boolean
  readonly elapsedMs: number
}

export function recordFractionAttempt (
  example: FractionExample,
  numerator: number,
  denominator: number,
  elapsedMs: number
): FractionAttempt {
  return { example, numerator, denominator, correct: fractionAnswerIsCorrect(example, numerator, denominator), elapsedMs }
}
import sameDenominatorBank from './fractions-same-denominator.json'
import differentDenominatorsBank from './fractions-different-denominators.json'
