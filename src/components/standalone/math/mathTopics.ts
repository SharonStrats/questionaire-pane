export type MathTopic = 'linear-graphs' | 'quadratics' | 'number-fluency' | 'trigonometry-geometry' | 'probability-statistics'
export type MathTopicDifficulty = 1 | 2 | 3 | 4

export interface MathTopicQuestion {
  readonly id: string
  readonly topic: MathTopic
  readonly skill: string
  readonly prompt: string
  readonly answer: string
  readonly explanation: string
}

export interface MathTopicDefinition {
  readonly title: string
  readonly description: string
  readonly skills: readonly string[]
  readonly skillLabels: Record<string, string>
}

export const mathTopicDefinitions: Record<MathTopic, MathTopicDefinition> = {
  'linear-graphs': {
    title: 'Linear graphs',
    description: 'Calculate gradient, midpoint and distance, or sketch a straight line on a grid.',
    skills: ['gradient', 'midpoint', 'distance', 'straight-lines'],
    skillLabels: {
      gradient: 'Calculate gradient',
      midpoint: 'Find the midpoint',
      distance: 'Calculate distance',
      'straight-lines': 'Sketch straight lines'
    }
  },
  quadratics: {
    title: 'Quadratics basics',
    description: 'Recognise quadratic forms, use the zero-product rule and read roots from graphs.',
    skills: ['forms', 'zero-product', 'roots', 'complete-square'],
    skillLabels: {
      forms: 'Recognise quadratic forms',
      'zero-product': 'Solve using the zero-product rule',
      roots: 'Read roots from a graph',
      'complete-square': 'Complete the square'
    }
  },
  'number-fluency': {
    title: 'Number fluency',
    description: 'Practise rational and irrational numbers, conversions, scientific notation and percentages.',
    skills: ['rational-irrational', 'conversions', 'scientific-notation', 'percentages'],
    skillLabels: {
      'rational-irrational': 'Rational vs. irrational numbers',
      conversions: 'Convert fractions and decimals',
      'scientific-notation': 'Scientific notation',
      percentages: 'Percentages and percentage error'
    }
  },
  'trigonometry-geometry': {
    title: 'Trigonometry & geometry',
    description: 'Work with right triangles, scale factors, surface area and volume.',
    skills: ['pythagoras', 'trig-ratios', 'similarity', 'area-volume'],
    skillLabels: {
      pythagoras: 'Pythagoras’ theorem',
      'trig-ratios': 'Sine, cosine and tangent ratios',
      similarity: 'Similar triangles and scale factors',
      'area-volume': 'Surface area and volume'
    }
  },
  'probability-statistics': {
    title: 'Probability & statistics',
    description: 'Follow two draws on a tree diagram, read tables and interpret distributions.',
    skills: ['replacement-tree', 'no-replacement-tree', 'probability-tables', 'distributions'],
    skillLabels: {
      'replacement-tree': 'Two draws with replacement · tree',
      'no-replacement-tree': 'Two draws without replacement · tree',
      'probability-tables': 'Read probability tables',
      distributions: 'Read distributions and spot outliers'
    }
  }
}

export const mathTopics = Object.keys(mathTopicDefinitions) as MathTopic[]
const integer = (random: () => number, minimum: number, maximum: number): number =>
  minimum + Math.floor(random() * (maximum - minimum + 1))
const levelRange = (difficulty: MathTopicDifficulty, base: number, step: number): number =>
  base + (difficulty - 1) * step
const greatestCommonDivisor = (a: number, b: number): number => b === 0 ? Math.abs(a) : greatestCommonDivisor(b, a % b)
const fraction = (numerator: number, denominator: number): string => {
  const divisor = greatestCommonDivisor(numerator, denominator)
  return `${numerator / divisor}/${denominator / divisor}`
}

export function mathTopicDifficultyForCorrect (correct: number): MathTopicDifficulty {
  return Math.min(4, Math.floor(correct / 100) + 1) as MathTopicDifficulty
}

export function mathTopicLevelsForProgress (topic: MathTopic, progress: Partial<Record<string, number>>): Record<string, MathTopicDifficulty> {
  return Object.fromEntries(mathTopicDefinitions[topic].skills.map(skill => [
    skill, mathTopicDifficultyForCorrect(progress[skill] ?? 0)
  ]))
}

function linearQuestion (index: number, skill: string, random: () => number, difficulty: MathTopicDifficulty): MathTopicQuestion {
  const maximum = levelRange(difficulty, 5, 4)
  const x1 = integer(random, -maximum, maximum)
  const x2 = x1 + integer(random, 1, levelRange(difficulty, 4, 3))
  const y1 = integer(random, -maximum, maximum)
  const gradient = integer(random, -levelRange(difficulty, 4, 2), levelRange(difficulty, 4, 2))
  const y2 = y1 + gradient * (x2 - x1)
  if (skill === 'gradient') return {
    id: `gradient-${index}`, topic: 'linear-graphs', skill,
    prompt: `Find the gradient of the line through (${x1}, ${y1}) and (${x2}, ${y2}).`,
    answer: String(gradient), explanation: 'Gradient is change in y divided by change in x.'
  }
  if (skill === 'midpoint') return {
    id: `midpoint-${index}`, topic: 'linear-graphs', skill,
    prompt: `Find the midpoint of (${x1}, ${y1}) and (${x2}, ${y2}).`,
    answer: `(${(x1 + x2) / 2}, ${(y1 + y2) / 2})`, explanation: 'Average the two x-coordinates and the two y-coordinates.'
  }
  if (skill === 'distance') {
    const dx = x2 - x1
    const dy = integer(random, 0, levelRange(difficulty, 3, 2))
    const distance = Math.sqrt(dx * dx + dy * dy)
    return {
      id: `distance-${index}`, topic: 'linear-graphs', skill,
      prompt: `Find the distance between points ${dx}, ${dy} units apart horizontally and vertically. Give the exact answer.`,
      answer: Number.isInteger(distance) ? String(distance) : `√${dx * dx + dy * dy}`,
      explanation: 'Use the distance formula or Pythagoras’ theorem.'
    }
  }
  const intercept = integer(random, -maximum, maximum)
  return {
    id: `line-${index}`, topic: 'linear-graphs', skill,
    prompt: `Write the equation of the line with gradient ${gradient} and y-intercept ${intercept}.`,
    answer: `y = ${gradient}x + ${intercept}`, explanation: 'Use the form y = mx + c.'
  }
}

function quadraticQuestion (index: number, skill: string, random: () => number, difficulty: MathTopicDifficulty): MathTopicQuestion {
  const a = integer(random, 1, levelRange(difficulty, 4, 3))
  const b = integer(random, 1, levelRange(difficulty, 5, 3))
  const c = integer(random, 1, levelRange(difficulty, 6, 4))
  if (skill === 'forms') return {
    id: `form-${index}`, topic: 'quadratics', skill,
    prompt: `In y = ${a}x² + ${b}x + ${c}, what is the coefficient of x²?`,
    answer: String(a), explanation: 'The coefficient is the number multiplying the term.'
  }
  if (skill === 'zero-product') return {
    id: `zero-${index}`, topic: 'quadratics', skill,
    prompt: `What is the larger solution of (x − ${a})(x − ${b}) = 0?`,
    answer: String(Math.max(a, b)), explanation: 'If a product is zero, one of its factors must be zero.'
  }
  if (skill === 'roots') return {
    id: `roots-${index}`, topic: 'quadratics', skill,
    prompt: `A parabola crosses the x-axis at x = −${a} and x = ${b}. What is the positive root?`,
    answer: String(b), explanation: 'Roots are the x-values where the graph crosses the x-axis.'
  }
  return {
    id: `square-${index}`, topic: 'quadratics', skill,
    prompt: `Complete the square: x² + ${2 * a}x + ${a * a} = (x + ? )². What number is missing?`,
    answer: String(a), explanation: 'Half the coefficient of x is the number inside the bracket.'
  }
}

function numberQuestion (index: number, skill: string, random: () => number, difficulty: MathTopicDifficulty): MathTopicQuestion {
  const denominator = integer(random, 2, levelRange(difficulty, 8, 4))
  const numerator = integer(random, 1, denominator - 1)
  if (skill === 'rational-irrational') return {
    id: `rational-${index}`, topic: 'number-fluency', skill,
    prompt: `Is √${integer(random, 2, 15)} rational or irrational?`, answer: 'irrational',
    explanation: 'A square root that does not simplify to an integer is irrational.'
  }
  if (skill === 'conversions') return {
    id: `convert-${index}`, topic: 'number-fluency', skill,
    prompt: `Convert ${numerator}/${denominator} to a decimal, rounded to 2 decimal places.`,
    answer: (numerator / denominator).toFixed(2), explanation: 'Divide the numerator by the denominator.'
  }
  if (skill === 'scientific-notation') {
    const value = integer(random, 2, 9)
    const power = integer(random, 2, levelRange(difficulty, 5, 2))
    return {
      id: `science-${index}`, topic: 'number-fluency', skill,
      prompt: `Write ${value} × 10^${power} as an ordinary number.`,
      answer: String(value * 10 ** power), explanation: 'A positive power moves the decimal point to the right.'
    }
  }
  const percentage = integer(random, 5, levelRange(difficulty, 40, 20))
  const total = integer(random, 2, 10) * 10
  return {
    id: `percent-${index}`, topic: 'number-fluency', skill,
    prompt: `What is ${percentage}% of ${total}?`, answer: String(percentage / 100 * total),
    explanation: 'Convert the percentage to a decimal and multiply.'
  }
}

function geometryQuestion (index: number, skill: string, random: () => number, difficulty: MathTopicDifficulty): MathTopicQuestion {
  const a = integer(random, 3, levelRange(difficulty, 8, 4))
  const b = integer(random, 4, levelRange(difficulty, 12, 4))
  if (skill === 'pythagoras') return {
    id: `pythagoras-${index}`, topic: 'trigonometry-geometry', skill,
    prompt: `A right triangle has legs ${a} and ${b}. Find the hypotenuse to 2 decimal places.`,
    answer: Math.sqrt(a * a + b * b).toFixed(2), explanation: 'Use a² + b² = c².'
  }
  if (skill === 'trig-ratios') return {
    id: `trig-${index}`, topic: 'trigonometry-geometry', skill,
    prompt: `In a right triangle, opposite = ${a} and hypotenuse = ${b}. Give sin θ to 2 decimal places.`,
    answer: (a / b).toFixed(2), explanation: 'sin θ = opposite ÷ hypotenuse.'
  }
  if (skill === 'similarity') {
    const scale = integer(random, 2, levelRange(difficulty, 4, 2))
    return {
      id: `similar-${index}`, topic: 'trigonometry-geometry', skill,
      prompt: `A side is ${a} cm on a shape enlarged by scale factor ${scale}. What is the new length?`,
      answer: String(a * scale), explanation: 'Multiply the original length by the scale factor.'
    }
  }
  return {
    id: `volume-${index}`, topic: 'trigonometry-geometry', skill,
    prompt: `Find the volume of a cuboid measuring ${a} cm × ${b} cm × 2 cm.`,
    answer: String(a * b * 2), explanation: 'Volume of a cuboid is length × width × height.'
  }
}

function probabilityQuestion (index: number, skill: string, random: () => number, difficulty: MathTopicDifficulty): MathTopicQuestion {
  const red = integer(random, 1, levelRange(difficulty, 4, 2))
  const blue = integer(random, 1, levelRange(difficulty, 5, 2))
  if (skill === 'replacement-tree') return {
    id: `replace-${index}`, topic: 'probability-statistics', skill,
    prompt: `A bag has ${red} red and ${blue} blue counters. With replacement, what is P(red then red)? Give a simplified fraction.`,
    answer: fraction(red * red, (red + blue) * (red + blue)), explanation: 'With replacement, the probabilities stay the same on both draws.'
  }
  if (skill === 'no-replacement-tree') return {
    id: `no-replace-${index}`, topic: 'probability-statistics', skill,
    prompt: `A bag has ${red} red and ${blue} blue counters. Without replacement, what is P(red then blue)?`,
    answer: fraction(red * blue, (red + blue) * (red + blue - 1)), explanation: 'The total decreases after the first counter is removed.'
  }
  if (skill === 'probability-tables') {
    const total = red + blue
    return {
      id: `table-${index}`, topic: 'probability-statistics', skill,
      prompt: `A table records ${red} successes and ${blue} failures. What is the relative frequency of success to 2 decimal places?`,
      answer: (red / total).toFixed(2), explanation: 'Relative frequency is successes divided by the total.'
    }
  }
  return {
    id: `distribution-${index}`, topic: 'probability-statistics', skill,
    prompt: `A data set is 2, 3, ${red + 4}, 4, 5. Which value is the outlier?`,
    answer: String(red + 4), explanation: 'An outlier is unusually far from the other values.'
  }
}

function buildQuestion (topic: MathTopic, skill: string, index: number, random: () => number, difficulty: MathTopicDifficulty): MathTopicQuestion {
  if (topic === 'linear-graphs') return linearQuestion(index, skill, random, difficulty)
  if (topic === 'quadratics') return quadraticQuestion(index, skill, random, difficulty)
  if (topic === 'number-fluency') return numberQuestion(index, skill, random, difficulty)
  if (topic === 'trigonometry-geometry') return geometryQuestion(index, skill, random, difficulty)
  return probabilityQuestion(index, skill, random, difficulty)
}

export function selectMathTopicRound (
  topic: MathTopic,
  skills: readonly string[],
  random: () => number = Math.random,
  count = 10,
  levels: Partial<Record<string, MathTopicDifficulty>> = {}
): MathTopicQuestion[] {
  const selected = skills.length ? skills : mathTopicDefinitions[topic].skills
  return Array.from({ length: count }, (_value, index) => {
    const skill = selected[Math.floor(random() * selected.length) % selected.length]
    return buildQuestion(topic, skill, index, random, levels[skill] ?? 1)
  })
}

export function mathTopicAnswerIsCorrect (question: MathTopicQuestion, answer: string): boolean {
  const normalize = (value: string) => value.toLowerCase().replace(/[−–—]/g, '-').replace(/\s+/g, '').replace(/×/g, '*')
  const expected = normalize(question.answer)
  const actual = normalize(answer)
  if (expected === actual) return true
  const expectedNumber = Number(expected)
  const actualNumber = Number(actual)
  return Number.isFinite(expectedNumber) && Number.isFinite(actualNumber) && Math.abs(expectedNumber - actualNumber) < 0.01
}
