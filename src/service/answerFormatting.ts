import { questionairePredicates } from './predicates'

export function normalizeTextResponseAnswer (answer: string | string[] | null): string | string[] | null {
  return Array.isArray(answer) || typeof answer === 'string' ? answer : null
}

export function formatReviewAnswer (
  answer: string | string[] | null,
  questionTypeUri: string
): string {
  return formatReviewAnswerLines(answer, questionTypeUri).join(' · ')
}

export function formatReviewAnswerLines (
  answer: string | string[] | null,
  questionTypeUri: string
): string[] {
  if (Array.isArray(answer)) {
    return answer
      .filter(Boolean)
      .map(value => questionTypeUri === questionairePredicates.question.questionType.match.value
        ? value.split('|||').join(' → ')
        : value)
  }
  return [answer?.trim() || 'No answer']
}
