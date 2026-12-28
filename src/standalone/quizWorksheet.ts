import { literal, type LiveStore, type NamedNode } from 'rdflib'
import { getQuestionaireCreateQuestionTypeByUri } from '../components/create/question-cards/questionaire-pane-create-question-types'
import { questionairePredicates } from '../service/predicates'
import { readQuestionResponseKinds, readQuestionResponsePartDetails, readQuestionValue, readQuestionValues } from '../service/questionAccessors'
import { loadQuestionaireQuestionSummaries } from '../service/questionQueries'
import { shuffle, shuffleDifferent } from '../service/shuffle'

type QuestionType = NonNullable<ReturnType<typeof getQuestionaireCreateQuestionTypeByUri>>['key']

export interface WorksheetQuestion {
  type?: QuestionType
  prompt: string
  image?: string
  choices: string[]
  items: string[]
  responseKinds: Array<'short-text' | 'long-text'>
  answers: string[]
}

export interface QuizWorksheet {
  instructions: string
  questions: WorksheetQuestion[]
}

async function blobToDataUrl (blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const chunkSize = 0x8000
  const chunks = Array.from({ length: Math.ceil(bytes.length / chunkSize) }, (_, index) =>
    String.fromCharCode(...bytes.subarray(index * chunkSize, (index + 1) * chunkSize)))
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(chunks.join(''))}`
}

// Embed Pod images as data URLs so the authenticated image also appears in the print iframe and the download.
async function loadPrintableImage (store: LiveStore, src: string): Promise<string> {
  if (!src || src.startsWith('data:') || !store.fetcher?._fetch) return src
  try {
    const response = await store.fetcher._fetch(src, { method: 'GET', credentials: 'include' })
    return response.ok ? await blobToDataUrl(await response.blob()) : src
  } catch {
    return src
  }
}

export async function loadQuizWorksheet (store: LiveStore, subject: NamedNode): Promise<QuizWorksheet> {
  if (!store.fetcher) throw new Error('Unable to load this quiz: no Pod fetcher.')
  await store.fetcher.load(subject.doc())
  if (!store.holds(subject, questionairePredicates.questionnaire.status, literal('Published'), subject.doc())) {
    throw new Error('Only published questionnaires can be printed.')
  }

  const summaries = await loadQuestionaireQuestionSummaries(store, subject, { publishedOnly: true })
  if (!summaries.length) throw new Error('This published quiz has no questions to print.')
  const images = await Promise.all(summaries.map(({ question }) =>
    loadPrintableImage(store, readQuestionValue(store, question, 'image'))))
  return {
    instructions: readQuestionValue(store, subject, 'description'),
    questions: summaries.map((summary, questionIndex) => {
      const { question, typeUri } = summary
      const type = getQuestionaireCreateQuestionTypeByUri(typeUri)?.key
      const result: WorksheetQuestion = {
        type,
        prompt: readQuestionValue(store, question, 'title') || 'Untitled question',
        image: images[questionIndex] || undefined,
        choices: [],
        items: [],
        responseKinds: [],
        answers: []
      }
      if (type === 'multiple-choice' || type === 'selection') {
        result.choices = shuffle([...new Set(summary.options)])
        result.answers = summary.correctOptions
      } else if (type === 'true-false') {
        result.choices = ['True', 'False']
        result.answers = summary.correctOptions.map(value => /^true$/i.test(value) ? 'True' : /^false$/i.test(value) ? 'False' : value)
      } else if (type === 'confidence') {
        result.choices = ['1', '2', '3', '4', '5']
      } else if (type === 'ordering') {
        result.answers = summary.items ?? []
        result.items = shuffleDifferent(result.answers)
      } else if (type === 'match') {
        const right = summary.rightItems ?? []
        result.items = summary.leftItems ?? []
        result.choices = shuffleDifferent(right)
        result.answers = result.items.map((item, index) => `${item} — ${right[index] ?? ''}`)
      } else if (type === 'classification') {
        const predicates = questionairePredicates.question
        const document = question.doc()
        const position = (node: NamedNode) => Number(store.any(node, predicates.position, undefined, document)?.value ?? 0)
        const statements = store.each(question, predicates.classificationStatement, undefined, document)
          .filter((node): node is NamedNode => node.termType === 'NamedNode')
          .sort((left, right) => position(left) - position(right))
        result.choices = readQuestionValues(store, question, 'classificationOption')
        result.items = statements.map(node => store.any(node, predicates.statementText, undefined, document)?.value ?? '')
        result.answers = statements.map((node, index) =>
          `${result.items[index]} — ${store.any(node, predicates.correctClassification, undefined, document)?.value ?? ''}`)
      } else if (type === 'short-answer' || type === 'fill-in-the-blank') {
        result.responseKinds = readQuestionResponseKinds(store, question)
        const parts = readQuestionResponsePartDetails(store, question)
        result.answers = parts.length
          ? parts.map(part => part.anyAnswer ? 'Any response' : part.answers.join(' / ') || part.criteria.map(({ criterion }) => criterion).join('; ') || 'No answer provided')
          : summary.answers ?? []
      }
      return result
    })
  }
}
