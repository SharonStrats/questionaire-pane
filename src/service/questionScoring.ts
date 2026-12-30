import { sym, type LiveStore, type NamedNode } from 'rdflib'
import { questionairePredicates } from './predicates'
import {
  readQuestionTypeUri as readQuestionTypeUriFromStore,
  readQuestionValues,
  readQuestionResponseKinds,
  readQuestionAnswerValuesByPosition,
  readQuestionAllowsAnyAnswer,
  readQuestionResponsePartDetails
} from './questionAccessors'
import { getQuestionnaireFormat } from './questionQueries'
import type { ShortAnswerEvaluation } from './quizAiService'

export interface QuestionaireAnswerValue {
  questionUri: string
  answer: string | string[] | null
}

export interface QuestionaireQuestionScore {
  questionUri: string
  questionTypeUri: string
  availablePoints: number
  earnedPoints: number
  correct: boolean
  evaluation?: ShortAnswerEvaluation
}

export type SemanticAnswerResults = Record<string, boolean>

export interface QuestionaireScoreSummary {
  totalQuestions: number
  answeredQuestions: number
  availablePoints: number
  earnedPoints: number
  questionScores: QuestionaireQuestionScore[]
}

function normalizeTextAnswer (value: string) {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?;:]+$/g, '')
    .toLowerCase()
}

function getQuestionPointsFromStore (store: LiveStore, question: any) {
  const raw = store.any(question, questionairePredicates.question.points, undefined, question.doc())?.value ?? '1'
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) ? parsed : 1
}

function readQuestionTypeUri (store: LiveStore, question: any) {
  return readQuestionTypeUriFromStore(store, question)
}

function readQuestionValueList (store: LiveStore, question: any, predicate: any) {
  return store
    .statementsMatching(question, predicate, undefined, question.doc())
    .map((statement) => statement.object.termType === 'NamedNode'
      ? store.any(statement.object, questionairePredicates.question.answerText, undefined, question.doc())?.value ?? ''
      : statement.object.value)
}

function readMatchPairs (store: LiveStore, question: NamedNode) {
  const doc = question.doc()
  const readMatchValue = (
    subject: Parameters<LiveStore['any']>[0],
    predicate: Parameters<LiveStore['any']>[1]
  ) => {
    const value = store.any(subject, predicate, undefined, doc)
    if (!value) return ''
    return value.termType === 'NamedNode'
      ? store.any(value as Parameters<LiveStore['any']>[0], questionairePredicates.question.answerText, undefined, doc)?.value ?? ''
      : value.value
  }
  const pairStatements = store.statementsMatching(
    question,
    questionairePredicates.question.matchPair,
    undefined,
    doc
  )
  if (pairStatements.length === 0) {
    const leftItems = readQuestionValueList(store, question, questionairePredicates.question.sourceItem)
    const rightItems = readQuestionValueList(store, question, questionairePredicates.question.targetItem)
    return leftItems.map((left, index) => [left, rightItems[index] ?? ''] as const)
  }

  return pairStatements
    .map((statement) => statement.object as NamedNode)
    .sort((left, right) => {
      const leftPosition = Number(store.any(left, questionairePredicates.question.position, undefined, doc)?.value ?? 0)
      const rightPosition = Number(store.any(right, questionairePredicates.question.position, undefined, doc)?.value ?? 0)
      return leftPosition - rightPosition
    })
    .map((pair) => [
      readMatchValue(pair, questionairePredicates.question.sourceItem),
      readMatchValue(pair, questionairePredicates.question.targetItem)
    ] as const)
}

function sameStringSet (left: string[], right: string[]) {
  if (left.length !== right.length) {
    return false
  }

  const leftSorted = left.slice().sort()
  const rightSorted = right.slice().sort()
  return leftSorted.every((value, index) => value === rightSorted[index])
}

function answerAsArray (answer: string | string[] | null) {
  if (Array.isArray(answer)) {
    return answer.filter((value) => value.trim().length > 0)
  }

  return answer && answer.trim().length > 0 ? [answer] : []
}

function countFillInBlankSlots (title: string) {
  return Math.max(1, title.match(/\[_{2,}\]|_{3,}/g)?.length ?? 0)
}

function responseEvaluationForFillInTheBlank (
  evaluation: ShortAnswerEvaluation | undefined,
  explanationSlotCount: number
) {
  if (!evaluation || explanationSlotCount === 0) {
    return 0
  }

  return Math.max(0, Math.min(explanationSlotCount, evaluation.score / Math.max(1, evaluation.maxScore) * explanationSlotCount))
}

export function evaluateQuestionAnswer (
  store: LiveStore,
  question: NamedNode,
  answer: string | string[] | null,
  semanticAnswerResults: SemanticAnswerResults = {},
  answerEvaluation?: ShortAnswerEvaluation
): QuestionaireQuestionScore {
  const parent = store.any(question, questionairePredicates.question.isPartOf, undefined, question.doc())
  const parentNode = parent?.termType === 'NamedNode' ? parent as NamedNode : null
  const questionnaire = parentNode?.uri.endsWith('draft.ttl')
    ? sym(parentNode.uri.replace(/draft\.ttl$/, 'index.ttl'))
    : parentNode
  const format = questionnaire ? getQuestionnaireFormat(store, questionnaire) : 'quiz'
  const availablePoints = format === 'survey' ? 0 : getQuestionPointsFromStore(store, question)
  const questionTypeUri = readQuestionTypeUri(store, question)
  const normalizedAnswer = answerAsArray(answer)
  let correct = false

  if (format === 'survey') {
    return {
      questionUri: question.uri,
      questionTypeUri,
      availablePoints,
      earnedPoints: 0,
      correct: normalizedAnswer.length > 0
    }
  }

  const correctOptionValues = readQuestionValueList(store, question, questionairePredicates.question.correctOption)
  const answerValues = readQuestionAnswerValuesByPosition(store, question)
  // Ordering questions store their values under schema:hasPart/itemListElement,
  // rather than as direct schema:item triples on the question.
  const itemValues = readQuestionValues(store, question, 'item')
  const expected = answerValues.length > 0 ? answerValues : correctOptionValues
  let earnedPoints = 0

  if (questionTypeUri === questionairePredicates.question.questionType.multipleChoice.value || questionTypeUri === questionairePredicates.question.questionType.trueFalse.value) {
    correct = normalizedAnswer.length === 1 && correctOptionValues.some((value) => normalizeTextAnswer(value) === normalizeTextAnswer(normalizedAnswer[0]))
  } else if (questionTypeUri === questionairePredicates.question.questionType.selection.value) {
    const expected = correctOptionValues.map(normalizeTextAnswer)
    const actual = normalizedAnswer.map(normalizeTextAnswer)
    correct = expected.length > 0 && sameStringSet(expected, actual)
    const correctSelectionCount = actual.filter(value => expected.includes(value)).length
    earnedPoints = expected.length > 0
      ? availablePoints * Math.min(correctSelectionCount, expected.length) / expected.length
      : 0
  } else if (questionTypeUri === questionairePredicates.question.questionType.fillInBlank.value) {
    const title = store.any(question, questionairePredicates.question.title, undefined, question.doc())?.value ?? ''
    const slotCount = Math.max(countFillInBlankSlots(title), expected.length)
    const responseKinds = readQuestionResponseKinds(store, question)
    const responsePartDetails = readQuestionResponsePartDetails(store, question)
    const acceptedAnswers = Array.from({ length: slotCount }, (_, index) => {
      const alternatives = responsePartDetails[index]?.answers ?? []
      return alternatives.length > 0 ? alternatives : (expected[index] ? [expected[index]] : [])
    })
    const rawAnswers = Array.isArray(answer) ? answer : answer ? [answer] : []
    const anyAnswerSlots = Array.from({ length: slotCount }, (_, index) => responsePartDetails[index]?.anyAnswer === true)
    const automaticallyScoredSlots = Array.from({ length: slotCount }, (_, index) =>
      responseKinds[index] !== 'long-text' || anyAnswerSlots[index])
    const correctAnswerCount = automaticallyScoredSlots.filter((isAutomatic, index) =>
      isAutomatic &&
      (anyAnswerSlots[index]
        ? normalizeTextAnswer(rawAnswers[index] ?? '').length > 0
        : acceptedAnswers[index].some(value =>
          normalizeTextAnswer(value) === normalizeTextAnswer(rawAnswers[index] ?? '') &&
          normalizeTextAnswer(value).length > 0))
    ).length
    const hasUnreviewedExplanation = responseKinds
      .slice(0, slotCount)
      .some((kind, index) => kind === 'long-text' &&
        !anyAnswerSlots[index] &&
        normalizeTextAnswer(rawAnswers[index] ?? '').length > 0 &&
        (!answerEvaluation || answerEvaluation.needsReview))
    const automaticSlotCount = automaticallyScoredSlots.filter(Boolean).length
    const requiresExplanationEvaluation = responseKinds
      .slice(0, slotCount)
      .some((kind, index) => kind === 'long-text' && !anyAnswerSlots[index])
    const aiScore = responseEvaluationForFillInTheBlank(answerEvaluation, slotCount - automaticSlotCount)
    correct = slotCount > 0 && !hasUnreviewedExplanation &&
      correctAnswerCount === automaticSlotCount &&
      (!requiresExplanationEvaluation || !answerEvaluation || (answerEvaluation.correct && !answerEvaluation.needsReview))
    return {
      questionUri: question.uri,
      questionTypeUri,
      availablePoints,
      earnedPoints: slotCount > 0 ? availablePoints * (correctAnswerCount + aiScore) / slotCount : 0,
      ...(answerEvaluation ? { evaluation: answerEvaluation } : {}),
      correct
    }
  } else if (questionTypeUri === questionairePredicates.question.questionType.shortAnswer.value) {
    correct = readQuestionAllowsAnyAnswer(store, question)
      ? normalizedAnswer.length > 0
      : answerEvaluation
      ? answerEvaluation.correct && !answerEvaluation.needsReview
      : question.uri in semanticAnswerResults
        ? semanticAnswerResults[question.uri]
        : expected.some(value =>
            normalizeTextAnswer(value) === normalizeTextAnswer(normalizedAnswer[0] ?? ''))
  } else if (questionTypeUri === questionairePredicates.question.questionType.ordering.value) {
    correct = itemValues.length > 0 && normalizedAnswer.length === itemValues.length && normalizedAnswer.every((value, index) => normalizeTextAnswer(value) === normalizeTextAnswer(itemValues[index] ?? ''))
    const correctlyPlacedCount = normalizedAnswer.filter((value, index) => normalizeTextAnswer(value) === normalizeTextAnswer(itemValues[index] ?? '')).length
    earnedPoints = itemValues.length > 0 ? availablePoints * correctlyPlacedCount / itemValues.length : 0
  } else if (questionTypeUri === questionairePredicates.question.questionType.match.value) {
    const expectedPairs = readMatchPairs(store, question)
      .map(([left, right]) => `${normalizeTextAnswer(left)}|||${normalizeTextAnswer(right)}`)
    const actualPairs = normalizedAnswer.map(normalizeTextAnswer)
    correct = expectedPairs.length > 0 && sameStringSet(expectedPairs, actualPairs)
    const expectedPairSet = new Set(expectedPairs)
    const correctlyMatchedCount = actualPairs.filter(pair => expectedPairSet.has(pair)).length
    earnedPoints = expectedPairs.length > 0 ? availablePoints * Math.min(correctlyMatchedCount, expectedPairs.length) / expectedPairs.length : 0
  } else if (questionTypeUri === questionairePredicates.question.questionType.classification.value) {
    const statementResources = store.each(question, questionairePredicates.question.classificationStatement, undefined, question.doc())
      .filter((resource): resource is NamedNode => resource.termType === 'NamedNode')
      .sort((left, right) => Number(store.any(left, questionairePredicates.question.position, undefined, question.doc())?.value ?? 0) - Number(store.any(right, questionairePredicates.question.position, undefined, question.doc())?.value ?? 0))
    const expectedClassifications = statementResources.map(resource =>
      normalizeTextAnswer(store.any(resource, questionairePredicates.question.correctClassification, undefined, question.doc())?.value ?? ''))
    const actualClassifications = normalizedAnswer.map(normalizeTextAnswer)
    const correctlyClassifiedCount = expectedClassifications.filter((value, index) => value.length > 0 && value === actualClassifications[index]).length
    correct = expectedClassifications.length > 0 && correctlyClassifiedCount === expectedClassifications.length
    earnedPoints = expectedClassifications.length > 0
      ? availablePoints * correctlyClassifiedCount / expectedClassifications.length
      : 0
  } else {
    correct = false
  }

  return {
    questionUri: question.uri,
    questionTypeUri,
    availablePoints,
    earnedPoints: earnedPoints > 0
      ? earnedPoints
      : answerEvaluation && answerEvaluation.maxScore > 0
      ? answerEvaluation.needsReview
        ? 0
        : availablePoints * Math.max(0, Math.min(1, answerEvaluation.score / answerEvaluation.maxScore))
      : correct ? availablePoints : 0,
    correct,
    ...(answerEvaluation ? { evaluation: answerEvaluation } : {})
  }
}

export function calculateQuestionnaireScore (
  store: LiveStore,
  subject: any,
  answersByQuestionUri: Record<string, string | string[] | null>,
  semanticAnswerResults: SemanticAnswerResults = {},
  answerEvaluations: Record<string, ShortAnswerEvaluation> = {}
): QuestionaireScoreSummary {
  const questionStatements = store.statementsMatching(subject, questionairePredicates.questionnaire.question, undefined, subject.doc())
  let availablePoints = 0
  let earnedPoints = 0
  const questionScores = questionStatements.map((statement) => {
    const question = statement.object as NamedNode
    const answer = answersByQuestionUri[question.uri] ?? null
    const score = evaluateQuestionAnswer(store, question, answer, semanticAnswerResults, answerEvaluations[question.uri])
    availablePoints += score.availablePoints
    earnedPoints += score.earnedPoints
    return score
  })

  return {
    totalQuestions: questionStatements.length,
    answeredQuestions: Object.values(answersByQuestionUri).filter((value) => {
      if (Array.isArray(value)) {
        return value.length > 0
      }

      return Boolean(value && value.trim().length > 0)
    }).length,
    availablePoints,
    earnedPoints,
    questionScores
  }
}
