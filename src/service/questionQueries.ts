import { sym, type LiveStore, type NamedNode } from 'rdflib'
import { ensureTrailingSlash } from './types'
import { questionairePredicates } from './predicates'
import { readQuestionTypeUri, readQuestionValue, readQuestionValues } from './questionAccessors'
import { error } from '../utils/debug'

export interface QuestionaireQuestionSummary {
  question: NamedNode
  title: string
  typeUri: string
  options: string[]
  items?: string[]
  correctOptions: string[]
  hint?: string
  answers?: string[]
  leftItems?: string[]
  rightItems?: string[]
  sectionUri?: string
  sectionInformation?: string
}

export async function loadQuestionaireQuestionSummaries (
  store: LiveStore, subject: NamedNode, { publishedOnly = false } = {}
): Promise<QuestionaireQuestionSummary[]> {
  const fetcher = store.fetcher
  if (!fetcher) {
    throw new Error('Missing fetcher on questionnaire store')
  }

  const baseUrl = ensureTrailingSlash(subject.doc().uri.replace(/index\.ttl$/, ''))
  const draft = sym(`${baseUrl}draft.ttl`)
  const draftDoc = draft.doc()
  const publishedQuestionStatements = store.statementsMatching(subject, questionairePredicates.questionnaire.question, undefined, subject.doc())
  const usePublished = publishedOnly || publishedQuestionStatements.length > 0
  if (!usePublished) {
    await fetcher.load(draftDoc)
  }

  let questionStatements = usePublished
    ? publishedQuestionStatements
    : store.statementsMatching(draft, questionairePredicates.questionnaire.question, undefined, draftDoc)
  const sectionStatements = store.statementsMatching(
    usePublished ? subject : draft,
    questionairePredicates.questionnaire.section,
    undefined,
    usePublished ? subject.doc() : draftDoc
  )
  const isLearningModule = getQuestionnaireFormat(store, subject) === 'learning-module'
  if (sectionStatements.length) {
    await Promise.all(sectionStatements
      .filter(statement => statement.object.termType === 'NamedNode')
      .map(statement => fetcher.load((statement.object as NamedNode).doc())))
    const nested = sectionStatements.flatMap(section =>
      section.object.termType === 'NamedNode'
        ? store.statementsMatching(section.object as NamedNode, questionairePredicates.questionnaire.question, undefined, (section.object as NamedNode).doc())
        : []
    )
    questionStatements = publishedOnly ? [...questionStatements, ...nested] : nested
  }
  const questionSummaries = (await Promise.all(
    questionStatements
      .filter(statement => statement.object.termType === 'NamedNode')
      .map(async (statement): Promise<QuestionaireQuestionSummary | null> => {
        const question = statement.object as NamedNode
        try {
          await fetcher.load(question.doc())
        } catch (loadError) {
          if (!isLearningModule) {
            throw loadError
          }
          error('Unable to load questionnaire question resource', loadError)
          return null
        }

        const correctOptions = readQuestionValues(store, question, 'correctOption')
        const options = readQuestionValues(store, question, 'option')
        const typeUri = readQuestionTypeUri(store, question)

        return {
          question,
          title: store.any(question, questionairePredicates.question.title, undefined, question.doc())?.value ?? '',
          typeUri,
          options: typeUri.endsWith('#TrueFalseQuestion')
            ? ['true', 'false']
            : [...options, ...correctOptions.filter((option) => !options.includes(option))],
          items: readQuestionValues(store, question, 'item'),
          correctOptions,
          hint: readQuestionValue(store, question, 'hint'),
          answers: readQuestionValues(store, question, 'answer'),
          leftItems: readQuestionValues(store, question, 'leftItem'),
          rightItems: readQuestionValues(store, question, 'rightItem'),
          sectionUri: store.any(question, questionairePredicates.question.isPartOf, undefined, question.doc())?.value,
          sectionInformation: (() => {
            const parent = store.any(question, questionairePredicates.question.isPartOf, undefined, question.doc())
            return parent?.termType === 'NamedNode'
              ? store.any(parent as NamedNode, questionairePredicates.questionnaire.information, undefined, (parent as NamedNode).doc())?.value
              : undefined
          })(),
        }
      })
  )).filter((summary): summary is QuestionaireQuestionSummary => summary !== null)

  return questionSummaries
}

export function getQuestionnaireFormat (store: LiveStore, subject: NamedNode): 'quiz' | 'survey' | 'learning-module' {
  if (store.holds(subject, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.learningModuleType)) {
    return 'learning-module'
  }
  if (store.holds(subject, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.surveyType)) {
    return 'survey'
  }

  if (store.holds(subject, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType)) {
    return 'quiz'
  }

  return 'quiz'
}
