import { isBlankNode, isNamedNode, Namespace, sym, type LiveStore, type NamedNode } from 'rdflib'
import { formatReviewAnswerLines } from './answerFormatting'
import { questionairePredicates } from './predicates'
import { readQuestionCorrectAnswers, readQuestionTypeUri, readQuestionValue } from './questionAccessors'
import { evaluateQuestionAnswer } from './questionScoring'
import { ensureTrailingSlash } from './types'
import type { ShortAnswerEvaluation } from './quizAiService'

const dct = Namespace('http://purl.org/dc/terms/')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const schema = Namespace('https://schema.org/')
const space = Namespace('http://www.w3.org/ns/pim/space#')

export interface QuestionnaireResultSummary {
  container: NamedNode
  questionnaire: NamedNode
  title: string
  createdAt: string
  earnedPoints?: number
  availablePoints?: number
}

export interface QuestionnaireResultHistoryEntry extends QuestionnaireResultSummary {
  questionsToReview: SavedQuestionReview[]
  unavailableResponses: number
}

interface SavedQuestionReview {
  title: string
  answers: string[]
  correctAnswers: string[]
  questionTypeUri: string
  answerReview: AnswerReviewItem[]
  explanation: string
  drawing?: string
  aiEvaluation?: ShortAnswerEvaluation
}

export interface AnswerReviewItem {
  label: string
  answer: string
  expected: string
  correct: boolean
  missing?: boolean
}

function normalizeReviewText (value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function createAnswerReview (
  questionTypeUri: string,
  answers: string[],
  correctAnswers: string[]
): AnswerReviewItem[] {
  const types = questionairePredicates.question.questionType
  if (questionTypeUri === types.ordering.value) {
    const length = Math.max(answers.length, correctAnswers.length)
    return Array.from({ length }, (_, index) => {
      const answer = answers[index] ?? 'No answer'
      const expected = correctAnswers[index] ?? 'No item'
      return {
        label: `Position ${index + 1}`,
        answer,
        expected,
        correct: normalizeReviewText(answer) === normalizeReviewText(expected)
      }
    })
  }

  if (questionTypeUri === types.match.value) {
    const expectedSet = new Set(correctAnswers.map(normalizeReviewText))
    const review: AnswerReviewItem[] = answers.map((answer, index) => ({
      label: `Your match ${index + 1}`,
      answer,
      expected: expectedSet.has(normalizeReviewText(answer))
        ? answer
        : correctAnswers.find(expected => normalizeReviewText(expected).startsWith(
          `${normalizeReviewText(answer.split(' → ')[0])} →`
        )) ?? 'No matching pair',
      correct: expectedSet.has(normalizeReviewText(answer))
    }))
    const submitted = new Set(answers.map(normalizeReviewText))
    correctAnswers.forEach(expected => {
      if (!submitted.has(normalizeReviewText(expected))) {
        review.push({
          label: 'Missing match',
          answer: 'Not matched',
          expected,
          correct: false,
          missing: true
        })
      }
    })
    return review
  }

  if (questionTypeUri === types.selection.value) {
    const expectedSet = new Set(correctAnswers.map(normalizeReviewText))
    const review: AnswerReviewItem[] = answers.map(answer => ({
      label: 'Selected',
      answer,
      expected: expectedSet.has(normalizeReviewText(answer)) ? answer : 'Not a correct option',
      correct: expectedSet.has(normalizeReviewText(answer))
    }))
    const selected = new Set(answers.map(normalizeReviewText))
    correctAnswers.forEach(expected => {
      if (!selected.has(normalizeReviewText(expected))) {
        review.push({
          label: 'Missing selection',
          answer: 'Not selected',
          expected,
          correct: false,
          missing: true
        })
      }
    })
    return review
  }

  return []
}

function numberValue (store: LiveStore, subject: NamedNode, predicate: ReturnType<typeof quiz>, document: NamedNode): number | undefined {
  const rawValue = store.anyValue(subject, predicate, undefined, document)
  if (rawValue === undefined) return undefined
  const value = Number(rawValue)
  return Number.isFinite(value) ? value : undefined
}

async function loadDocument (store: LiveStore, document: NamedNode, refresh = false): Promise<void> {
  if (!store.fetcher) throw new Error('Unable to load quiz results because the Solid fetcher is unavailable.')
  await store.fetcher.load(document, refresh ? { force: true, clearPreviousData: true } : undefined)
}

function isNotFoundError (error: unknown): boolean {
  const failure = error as { status?: number, response?: { status?: number } } | null | undefined
  return failure?.status === 404 || failure?.response?.status === 404
}

function isUnavailableError (error: unknown): boolean {
  const failure = error as { status?: number, response?: { status?: number } } | null | undefined
  const status = failure?.status ?? failure?.response?.status
  return status === 403 || status === 404
}

function questionnaireTitle (store: LiveStore, questionnaire: NamedNode): string | undefined {
  const title = store.anyValue(questionnaire, schema('name'), undefined, questionnaire.doc()) ??
    store.anyValue(questionnaire, dct('title'), undefined, questionnaire.doc())
  if (title) return title

  try {
    const segments = new URL(questionnaire.uri).pathname.split('/').filter(Boolean)
    const publishedIndex = segments.lastIndexOf('published')
    return publishedIndex > 0 ? decodeURIComponent(segments[publishedIndex - 1]) : undefined
  } catch {
    return undefined
  }
}

export async function loadQuestionnaireResults (
  store: LiveStore,
  user: NamedNode
): Promise<QuestionnaireResultSummary[]> {
  await loadDocument(store, user.doc())
  const storage = store.any(user, space('storage'), undefined, user.doc())
  if (storage?.termType !== 'NamedNode') return []
  const container = sym(`${ensureTrailingSlash(storage.value)}questionnaire-results/`)
  try {
    await loadDocument(store, container, true)
  } catch (error) {
    if (isNotFoundError(error)) return []
    throw error
  }

  const resultContainers = store.each(container, ldp('contains'), undefined, container)
    .filter(term => term.termType === 'NamedNode' && term.value.endsWith('/'))
    .map(term => sym(term.value))
  const entries = await Promise.all(resultContainers.map(async resultContainer => {
    const indexDocument = sym(`${resultContainer.uri}index.ttl`)
    await loadDocument(store, indexDocument)
    const index = sym(`${indexDocument.uri}#this`)
    const questionnaireValue = store.any(index, quiz('questionnaire'), undefined, indexDocument)
    const questionnaire = questionnaireValue?.termType === 'NamedNode' ? sym(questionnaireValue.value) : undefined
    if (!questionnaire || questionnaire.termType !== 'NamedNode') throw new Error(`Result ${resultContainer.uri} has no questionnaire reference.`)
    const resultValue = store.any(index, quiz('result'), undefined, indexDocument)
    const result = resultValue?.termType === 'NamedNode' ? sym(resultValue.value) : undefined
    if (!result || result.termType !== 'NamedNode') throw new Error(`Result ${resultContainer.uri} has no score reference.`)
    const savedTitle = store.anyValue(index, dct('title'), undefined, indexDocument)?.trim()
    const hasSavedTitle = savedTitle && savedTitle.toLowerCase() !== 'quiz'
    const [, title] = await Promise.all([
      loadDocument(store, result.doc()),
      hasSavedTitle ? savedTitle : loadQuestionnaireTitle(store, questionnaire)
    ])
    return {
      container: resultContainer,
      questionnaire,
      title,
      createdAt: store.anyValue(index, dct('created'), undefined, indexDocument) || '',
      earnedPoints: numberValue(store, result, quiz('score'), result.doc()),
      availablePoints: numberValue(store, result, quiz('outOf'), result.doc())
    }
  }))

  return entries.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}

async function loadQuestionnaireTitle (store: LiveStore, questionnaire: NamedNode): Promise<string> {
  try {
    await loadDocument(store, questionnaire.doc())
  } catch (error) {
    if (!isUnavailableError(error)) throw error
  }
  return questionnaireTitle(store, questionnaire) ?? 'Quiz'
}

export async function loadQuestionnaireResultDetails (
  store: LiveStore,
  summary: QuestionnaireResultSummary
): Promise<QuestionnaireResultHistoryEntry> {
  const indexDocument = sym(`${summary.container.uri}index.ttl`)
  const index = sym(`${indexDocument.uri}#this`)
  const responseNodes = store.each(index, quiz('response'), undefined, indexDocument)
    .filter(term => term.termType === 'NamedNode')
    .map(term => sym(term.value))
  const responses = await Promise.all(responseNodes.map(response => loadSavedQuestionReview(store, response)))
  return {
    ...summary,
    questionsToReview: responses.flatMap(response => response ? [response] : []),
    unavailableResponses: responses.filter(response => response === undefined).length
  }
}

// Undefined means the saved answer could not be reviewed; null means the answer was correct.
async function loadSavedQuestionReview (store: LiveStore, response: NamedNode): Promise<SavedQuestionReview | null | undefined> {
  const document = response.doc()
  try {
    await loadDocument(store, document)
    const questionRef = store.any(response, quiz('questionRef'), undefined, document)
    if (questionRef?.termType !== 'NamedNode') return undefined
    const question = sym(questionRef.value)
    await loadDocument(store, question.doc())
    const title = readQuestionValue(store, question, 'title')
    if (!title) return undefined

    const selected = store.any(response, quiz('selectedAnswer'), undefined, document)
    const text = selected?.termType === 'Literal' ? selected.value
      : isNamedNode(selected) || isBlankNode(selected)
        ? store.anyValue(selected, schema('text'), undefined, document) ??
          store.anyValue(selected, schema('text'), undefined, question.doc())
        : undefined
    const drawing = store.anyValue(response, quiz('drawingData'), undefined, document)
    const typeUri = readQuestionTypeUri(store, question)
    const types = questionairePredicates.question.questionType
    if (text === undefined && !drawing && typeUri !== types.diagramDrawing.value) return undefined
    const isMultipart = [types.selection, types.ordering, types.match, types.fillInBlank].some(type => type.value === typeUri)
    const answer = text === 'No answer' ? null : isMultipart ? text?.split(' → ') ?? null : text ?? null
    const score = evaluateQuestionAnswer(store, question, drawing || answer)
    const aiEvaluation = readSavedEvaluation(store, response, document)
    if (score.correct && !aiEvaluation?.feedback) return null

    return {
      title,
      answers: formatReviewAnswerLines(answer, typeUri),
      correctAnswers: readQuestionCorrectAnswers(store, question, typeUri),
      questionTypeUri: typeUri,
      answerReview: createAnswerReview(
        typeUri,
        formatReviewAnswerLines(answer, typeUri),
        readQuestionCorrectAnswers(store, question, typeUri)
      ),
      explanation: readQuestionValue(store, question, 'explanation').trim(),
      drawing: drawing?.startsWith('data:image/png;base64,') ? drawing : undefined,
      ...(aiEvaluation ? { aiEvaluation } : {})
    }
  } catch (error) {
    if (isUnavailableError(error)) return undefined
    throw error
  }

  function readSavedEvaluation (
    store: LiveStore,
    response: NamedNode,
    document: NamedNode
  ): ShortAnswerEvaluation | undefined {
    const feedback = store.anyValue(response, quiz('aiFeedback'), undefined, document)
    const method = store.anyValue(response, quiz('aiMethod'), undefined, document)
    const score = numberValue(store, response, quiz('aiScore'), document)
    const maxScore = numberValue(store, response, quiz('aiMaxScore'), document)
    const confidence = numberValue(store, response, quiz('aiConfidence'), document)
    const needsReview = store.anyValue(response, quiz('aiNeedsReview'), undefined, document)
    if (feedback === undefined || method === undefined || score === undefined || maxScore === undefined || confidence === undefined) {
      return undefined
    }
    if (method !== 'exact' && method !== 'semantic' && method !== 'sidecar') return undefined
    return {
      correct: score >= maxScore && needsReview !== 'true',
      score,
      maxScore,
      feedback,
      confidence,
      needsReview: needsReview === 'true',
      method
    }
  }
}
