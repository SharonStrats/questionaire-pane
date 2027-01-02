import type { FractionExample } from './fractions'
import type { DivisionProblem } from './division'
import type { MultiplicationFact } from './timesTables'

export type MathWorksheetKind = 'multiplication' | 'fractions' | 'division'

export interface MathWorksheetData {
  kind: MathWorksheetKind
  title: string
  questions: readonly MultiplicationFact[] | readonly FractionExample[] | readonly DivisionProblem[]
}

const fraction = (numerator: number, denominator: number): string => `${numerator}/${denominator}`

export function mathWorksheetMarkdown (data: MathWorksheetData): string {
  const lines = [`# ${data.title}`, '', 'Name: ________________________________    Date: _______________', '']
  data.questions.forEach((question, index) => {
    if (data.kind === 'multiplication') {
      const fact = question as MultiplicationFact
      lines.push(`${index + 1}. ${fact.table} × ${fact.multiplier} = __________`)
    } else if (data.kind === 'fractions') {
      const example = question as FractionExample
      const symbol = example.operation === 'addition' ? '+' : '−'
      lines.push(`${index + 1}. ${fraction(example.left.numerator, example.left.denominator)} ${symbol} ${fraction(example.right.numerator, example.right.denominator)} = __________`)
    } else {
      const problem = question as DivisionProblem
      lines.push(`${index + 1}. ${problem.dividend} ÷ ${problem.divisor} = __________ remainder __________`)
    }
    lines.push('')
  })
  return lines.join('\n')
}
