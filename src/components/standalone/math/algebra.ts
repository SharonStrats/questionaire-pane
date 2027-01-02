export type AlgebraSkill = 'expand-binomial' | 'factorise' | 'index-laws' | 'solve-equations'
export type AlgebraDifficulty = 1 | 2 | 3 | 4

export interface AlgebraQuestion {
  readonly id: string
  readonly skill: AlgebraSkill
  readonly prompt: string
  readonly answer: string
  readonly explanation: string
}

export const algebraSkills: readonly AlgebraSkill[] = [
  'expand-binomial',
  'factorise',
  'index-laws',
  'solve-equations'
]

export const algebraSkillLabels: Record<AlgebraSkill, string> = {
  'expand-binomial': 'Expand binomial products',
  factorise: 'Factorise expressions',
  'index-laws': 'Index laws with integer powers',
  'solve-equations': 'Solve equations with signs and fractions'
}

export function algebraDifficultyForCorrect (correct: number): AlgebraDifficulty {
  return Math.min(4, Math.floor(correct / 100) + 1) as AlgebraDifficulty
}

export function algebraLevelsForProgress (progress: Partial<Record<AlgebraSkill, number>>): Record<AlgebraSkill, AlgebraDifficulty> {
  return Object.fromEntries(algebraSkills.map(skill => [
    skill,
    algebraDifficultyForCorrect(progress[skill] ?? 0)
  ])) as Record<AlgebraSkill, AlgebraDifficulty>
}

const coefficient = (value: number): string => value === 1 ? '' : String(value)
const signed = (value: number, variable: string): string => value < 0
  ? `− ${coefficient(Math.abs(value))}${variable}`
  : `+ ${coefficient(value)}${variable}`
const integer = (random: () => number, minimum: number, maximum: number): number =>
  minimum + Math.floor(random() * (maximum - minimum + 1))
const difficultyRange = (difficulty: AlgebraDifficulty, easy: number, step: number): number =>
  easy + (difficulty - 1) * step

function expandQuestion (index: number, random: () => number, difficulty: AlgebraDifficulty): AlgebraQuestion {
  const maximum = difficultyRange(difficulty, 3, 2)
  const a = integer(random, 1 + (difficulty > 2 ? 1 : 0), maximum)
  const b = integer(random, difficultyRange(difficulty, 2, 1), difficultyRange(difficulty, 6, 3))
  const c = integer(random, 1 + (difficulty > 2 ? 1 : 0), maximum)
  const d = integer(random, difficultyRange(difficulty, 2, 1), difficultyRange(difficulty, 6, 3))
  const middle = a * d + b * c
  return {
    id: `expand-${index}`,
    skill: 'expand-binomial',
    prompt: `Expand (${coefficient(a)}x ${signed(b, '')})(${coefficient(c)}x ${signed(d, '')})`,
    answer: `${a * c}x² + ${middle}x + ${b * d}`,
    explanation: 'Multiply each term in the first bracket by each term in the second bracket, then collect like terms.'
  }
}

function factoriseQuestion (index: number, random: () => number, difficulty: AlgebraDifficulty): AlgebraQuestion {
  const b = integer(random, difficultyRange(difficulty, 1, 1), difficultyRange(difficulty, 5, 2))
  const c = integer(random, difficultyRange(difficulty, 2, 1), difficultyRange(difficulty, 6, 2))
  return {
    id: `factorise-${index}`,
    skill: 'factorise',
    prompt: `Factorise x² + ${b + c}x + ${b * c}`,
    answer: `(x + ${b})(x + ${c})`,
    explanation: 'Find two numbers that multiply to the constant term and add to the coefficient of x.'
  }
}

function indexQuestion (index: number, random: () => number, difficulty: AlgebraDifficulty): AlgebraQuestion {
  const left = integer(random, difficultyRange(difficulty, 2, 1), difficultyRange(difficulty, 6, 2))
  const right = integer(random, 1, difficultyRange(difficulty, 4, 2))
  return {
    id: `indices-${index}`,
    skill: 'index-laws',
    prompt: `Simplify x^${left} × x^${right}`,
    answer: `x^${left + right}`,
    explanation: 'When multiplying powers with the same base, add the indices.'
  }
}

function equationQuestion (index: number, random: () => number, difficulty: AlgebraDifficulty): AlgebraQuestion {
  const multiplier = integer(random, difficultyRange(difficulty, 2, 1), difficultyRange(difficulty, 5, 2))
  const answer = integer(random, difficultyRange(difficulty, 3, 1), difficultyRange(difficulty, 8, 3))
  const equationSign = difficulty >= 3 ? '−' : '+'
  const displayedConstant = difficulty >= 3 ? -5 : 5
  const result = multiplier * answer + displayedConstant
  return {
    id: `equation-${index}`,
    skill: 'solve-equations',
    prompt: `Solve ${multiplier}x ${equationSign} ${Math.abs(displayedConstant)} = ${result}`,
    answer: String(answer),
    explanation: 'Add 5 to both sides, then divide both sides by the coefficient of x.'
  }
}

function buildQuestion (skill: AlgebraSkill, index: number, random: () => number, difficulty: AlgebraDifficulty): AlgebraQuestion {
  if (skill === 'expand-binomial') return expandQuestion(index, random, difficulty)
  if (skill === 'factorise') return factoriseQuestion(index, random, difficulty)
  if (skill === 'index-laws') return indexQuestion(index, random, difficulty)
  return equationQuestion(index, random, difficulty)
}

export function selectAlgebraRound (
  skills: readonly AlgebraSkill[],
  random: () => number = Math.random,
  count = 10,
  levels: Partial<Record<AlgebraSkill, AlgebraDifficulty>> = {}
): AlgebraQuestion[] {
  const selected = skills.length ? skills : algebraSkills
  return Array.from({ length: count }, (_value, index) => {
    const skill = selected[Math.floor(random() * selected.length) % selected.length]
    return buildQuestion(skill, index, random, levels[skill] ?? 1)
  })
}

function normalize (value: string): string {
  return value
    .toLowerCase()
    .replace(/[−–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/\s+/g, '')
    .replace(/²/g, '^2')
    .replace(/^\+/, '')
}

export function algebraAnswerIsCorrect (question: AlgebraQuestion, answer: string): boolean {
  return normalize(answer) === normalize(question.answer)
}
