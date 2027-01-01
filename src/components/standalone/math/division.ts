export type DivisionDifficulty = 'two-by-one' | 'three-by-one' | 'three-by-two'

export interface DivisionProblem {
  readonly id: string
  readonly difficulty: DivisionDifficulty
  readonly dividend: number
  readonly divisor: number
  readonly quotient: number
  readonly remainder: number
}

export interface DivisionAttempt {
  readonly problem: DivisionProblem
  readonly quotient: number
  readonly remainder: number
  readonly correct: boolean
  readonly elapsedMs: number
  readonly needsFurtherPractice: boolean
}

const ranges: Record<DivisionDifficulty, readonly [number, number, number, number]> = {
  'two-by-one': [12, 99, 2, 9],
  'three-by-one': [100, 999, 2, 9],
  'three-by-two': [100, 999, 11, 99]
}

function buildBank (): DivisionProblem[] {
  const problems: DivisionProblem[] = []
  for (const difficulty of Object.keys(ranges) as DivisionDifficulty[]) {
    const [minDividend, maxDividend, minDivisor, maxDivisor] = ranges[difficulty]
    for (let divisor = minDivisor; divisor <= maxDivisor; divisor += 1) {
      for (let quotient = 2; quotient <= 12; quotient += 1) {
        const remainder = (quotient + divisor) % divisor
        const dividend = divisor * quotient + remainder
        if (dividend >= minDividend && dividend <= maxDividend && dividend % divisor !== 0) {
          problems.push({ id: `${difficulty}-${dividend}-${divisor}`, difficulty, dividend, divisor, quotient, remainder })
        }
      }
    }
  }
  return problems
}

export const divisionProblems = buildBank()
export const divisionDifficulties: readonly DivisionDifficulty[] = ['two-by-one', 'three-by-one', 'three-by-two']
export const divisionRoundSize = 10

export function divisionProblemKey (problem: DivisionProblem): string {
  return `${problem.dividend}÷${problem.divisor}`
}

export function selectDivisionRound (
  difficulty: DivisionDifficulty = 'two-by-one',
  random = Math.random,
  count = divisionRoundSize
): DivisionProblem[] {
  const pool = divisionProblems.filter(problem => problem.difficulty === difficulty).slice()
  const selected = Math.min(count, pool.length)
  for (let index = 0; index < selected; index += 1) {
    const next = index + Math.floor(random() * (pool.length - index))
    ;[pool[index], pool[next]] = [pool[next], pool[index]]
  }
  return pool.slice(0, selected)
}

export function recordDivisionAttempt (
  problem: DivisionProblem,
  quotient: number,
  remainder: number,
  elapsedMs: number
): DivisionAttempt {
  const correct = quotient === problem.quotient && remainder === problem.remainder
  return { problem, quotient, remainder, correct, elapsedMs, needsFurtherPractice: !correct || elapsedMs >= 5000 }
}

export function selectRetryDivisionProblems (attempts: readonly DivisionAttempt[]): DivisionProblem[] {
  return [...new Map(attempts.filter(attempt => attempt.needsFurtherPractice)
    .map(attempt => [divisionProblemKey(attempt.problem), attempt.problem] as const)).values()]
}
