import { Collection, graph, Namespace, type LiveStore, type NamedNode, literal, serialize, st, sym, type Statement } from 'rdflib'
import { ns } from 'solid-ui'
import { DISCO_URI, disco } from '../namespaces'
import {
  buildTurtleDocument,
  createContainerIfMissing,
  createDocumentIfMissing,
  ensureTrailingSlash,
  type QuestionaireQuestionOptions,
  type QuestionaireQuestionResult,
  type QuestionaireStructureOptions,
  type QuestionaireStructureResult
} from './types'
import { questionairePredicates } from './predicates'
import { nextPublishedVersion } from './publishedVersion'
import { nextQuestionNumber } from './questionNumbering'
import { error } from '../utils/debug'
import type { GradingCriterion } from './shortAnswerSidecarClient'
import type { ResponsePartDetails } from './questionAccessors'
import {
  publishQuestionnaireReferences,
  questionnaireReferenceStatements,
  readQuestionnaireReferences,
  validateQuestionnaireReferences,
  type QuestionnaireReference
} from './questionnaireReferences'

const dct = Namespace('http://purl.org/dc/terms/')
const schema = Namespace('https://schema.org/')
const xsd = Namespace('http://www.w3.org/2001/XMLSchema#')

function questionTypeLabel (questionType: NamedNode) {
  const labels: Record<string, string> = {
    MultipleChoiceQuestion: 'Multiple choice',
    SelectionQuestion: 'Selection',
    TrueFalseQuestion: 'True or false',
    FillInTheBlankQuestion: 'Fill in the blank',
    ShortAnswerQuestion: 'Short answer',
    OrderingQuestion: 'Ordering',
    MatchQuestion: 'Match',
    ClassificationQuestion: 'Classification',
    DiagramDrawingQuestion: 'Diagram drawing',
    ConfidenceQuestion: 'Confidence'
  }

  return labels[questionType.value.split('#').pop() ?? ''] ?? 'Custom'
}

const quiz = (fragment: string) => {
  switch (fragment) {
    case 'question':
      return questionairePredicates.questionnaire.question
    case 'hint':
      return questionairePredicates.question.hint
    case 'explanation':
      return questionairePredicates.question.explanation
    case 'points':
      return questionairePredicates.question.points
    case 'option':
      return questionairePredicates.question.option
    case 'correctOption':
      return questionairePredicates.question.correctOption
    case 'answer':
      return questionairePredicates.question.answer
    case 'item':
      return questionairePredicates.question.item
    case 'leftItem':
      return questionairePredicates.question.sourceItem
    case 'rightItem':
      return questionairePredicates.question.targetItem
    case 'MultipleChoiceQuestion':
      return questionairePredicates.question.questionType.multipleChoice
    case 'SelectionQuestion':
      return questionairePredicates.question.questionType.selection
    case 'TrueFalseQuestion':
      return questionairePredicates.question.questionType.trueFalse
    case 'FillInTheBlankQuestion':
      return questionairePredicates.question.questionType.fillInBlank
    case 'ShortAnswerQuestion':
      return questionairePredicates.question.questionType.shortAnswer
    case 'OrderingQuestion':
      return questionairePredicates.question.questionType.ordering
    case 'MatchQuestion':
      return questionairePredicates.question.questionType.match
    case 'ClassificationQuestion':
      return questionairePredicates.question.questionType.classification
    case 'ConfidenceQuestion':
      return questionairePredicates.question.questionType.confidence
    case 'Quiz':
      return questionairePredicates.questionnaire.quizType
    case 'QuizDraft':
      return questionairePredicates.questionnaire.quizType
    case 'Survey':
      return questionairePredicates.questionnaire.surveyType
    case 'LearningModule':
      return questionairePredicates.questionnaire.learningModuleType
    case 'PublishedQuiz':
      return questionairePredicates.questionnaire.quizType
    default:
      throw new Error(`Unsupported quiz predicate fragment: ${fragment}`)
  }
}

const quizQuestion = questionairePredicates.questionnaire.question
const quizHint = quiz('hint')
const quizExplanation = quiz('explanation')
const quizPoints = quiz('points')
const quizOption = quiz('option')
const quizCorrectOption = quiz('correctOption')
const quizAnswer = quiz('answer')
const answerClass = questionairePredicates.question.answerClass
const answerText = questionairePredicates.question.answerText
const gradingCriterionClass = sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#GradingCriterion')
const eduQuestionType = questionairePredicates.question.eduQuestionType
const questionImage = questionairePredicates.question.image
const orderedItems = questionairePredicates.question.orderedItems
const itemListElement = questionairePredicates.question.itemListElement
const listItemClass = questionairePredicates.question.listItemClass
const itemPredicate = questionairePredicates.question.item
const itemPosition = questionairePredicates.question.position
const quizLeftItem = quiz('leftItem')
const quizRightItem = quiz('rightItem')
const quizMatchPair = questionairePredicates.question.matchPair
const multipleChoiceQuestionTypeUri = quiz('MultipleChoiceQuestion').value
const documentUpdateQueues = new Map<string, Promise<unknown>>()

function isNotFoundError (value: unknown): boolean {
  const failure = value as { status?: number, response?: { status?: number }, message?: string } | null
  return failure?.status === 404 ||
    failure?.response?.status === 404 ||
    /\b404\b/.test(failure?.message ?? '')
}

function answerResource (question: NamedNode, kind: 'option' | 'answer', index: number) {
  return sym(`${question.doc().uri}#${kind}-${index + 1}`)
}

function registerQuestionairePrefix (store: LiveStore) {
  const registerPrefix = (store as LiveStore & {
    setPrefixForURI?: (prefix: string, uri: string) => void
  }).setPrefixForURI
  registerPrefix?.call(store, 'disco', DISCO_URI)
}

async function enqueueDocumentUpdate<T> (
  document: NamedNode,
  update: () => Promise<T>
): Promise<T> {
  const previous = documentUpdateQueues.get(document.value)
  const current = (previous
    ? previous.then(update, update)
    : update())
  documentUpdateQueues.set(document.value, current)

  try {
    return await current
  } finally {
    if (documentUpdateQueues.get(document.value) === current) {
      documentUpdateQueues.delete(document.value)
    }
  }
}

export interface QuestionaireMutationService {
  createQuestionnaireDocument(doc: NamedNode, turtle: string): Promise<boolean>
  updateQuestionnaireTitle(options: { baseUrl: string, title: string }): Promise<void>
  updateQuestionnaireDescription(options: { baseUrl: string, description: string, references?: QuestionnaireReference[], keepQuestionsInOrder?: boolean }): Promise<void>
  updateQuestionnaireFormat(options: { baseUrl: string, format: 'quiz' | 'survey' | 'learning-module' }): Promise<void>
  addLearningSection(options: { baseUrl: string, title?: string, information?: string }): Promise<{ section: NamedNode }>
  updateLearningSection(options: { section: NamedNode, title: string, information: string }): Promise<void>
  repairLeadingLearningSection(options: { baseUrl: string, target: NamedNode, source: NamedNode }): Promise<void>
  deleteLearningSection(options: { baseUrl: string, section: NamedNode }): Promise<void>
  updateLearningSectionInformation(options: { section: NamedNode, information: string }): Promise<void>
  addQuestionToQuestionnaire(options: QuestionaireQuestionOptions): Promise<QuestionaireQuestionResult>
  createQuestionnaireStructure(options: QuestionaireStructureOptions): Promise<QuestionaireStructureResult>
  publishQuestionnaire(options: { subject: NamedNode }): Promise<{ snapshot: NamedNode, responseContainer: NamedNode, version: string }>
  updateQuestionText(options: { question: NamedNode, title: string }): Promise<void>
  updateQuestionImage(options: { question: NamedNode, image: string }): Promise<void>
  updateQuestionHint(options: { question: NamedNode, hint: string }): Promise<void>
  updateQuestionExplanation(options: { question: NamedNode, explanation: string }): Promise<void>
  updateQuestionGradingCriteria(options: { question: NamedNode, criteria: GradingCriterion[] }): Promise<void>
  updateQuestionPoints(options: { question: NamedNode, points: number }): Promise<void>
  updateQuestionOptions(options: { question: NamedNode, options: string[], correctOption?: string | null, correctOptions?: string[] | null }): Promise<void>
  updateQuestionAnswers(options: {
    question: NamedNode
    answers: string[]
    anyAnswer?: boolean
    responseKinds?: Array<'short-text' | 'long-text'>
    responsePartDetails?: Array<ResponsePartDetails | undefined>
  }): Promise<void>
  updateQuestionItems(options: { question: NamedNode, items: string[] }): Promise<void>
  updateQuestionMatchPairs(options: { question: NamedNode, leftItems: string[], rightItems: string[] }): Promise<void>
  updateQuestionClassification(options: { question: NamedNode, options: string[], statements: Array<{ statement: string, classification: string }> }): Promise<void>
  deleteQuestionFromQuestionnaire(options: { baseUrl: string, question: NamedNode }): Promise<void>
}

export function createQuestionaireMutations (store: LiveStore): QuestionaireMutationService {
  registerQuestionairePrefix(store)

  async function createQuestionnaireDocument (doc: NamedNode, turtle: string) {
    return createDocumentIfMissing(store, doc, turtle)
  }

  async function updateQuestionnaireTitle (options: { baseUrl: string, title: string }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const index = sym(`${baseUrl}index.ttl#this`)
    const indexDoc = index.doc()

    await fetcher.load(indexDoc)

    const del = [
      ...store.statementsMatching(index, questionairePredicates.questionnaire.title, undefined, indexDoc)
    ]
    const ins = [
      st(index, questionairePredicates.questionnaire.title, literal(options.title), indexDoc)
    ]

    await updater.update(del, ins)
  }

  async function updateQuestionnaireDescription (options: { baseUrl: string, description: string, references?: QuestionnaireReference[], keepQuestionsInOrder?: boolean }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()

    if (options.references) validateQuestionnaireReferences(options.references)
    await fetcher.load(draftDoc)

    const del = [
      ...store.statementsMatching(draft, dct('description'), undefined, draftDoc),
      ...store.statementsMatching(draft, questionairePredicates.questionnaire.keepQuestionsInOrder, undefined, draftDoc)
    ]
    const ins = options.description.trim()
      ? [st(draft, dct('description'), literal(options.description), draftDoc)]
      : []
    if (options.keepQuestionsInOrder) {
      ins.push(st(draft, questionairePredicates.questionnaire.keepQuestionsInOrder, literal('true'), draftDoc))
    }
    if (options.references) {
      for (const reference of readQuestionnaireReferences(store, draft)) {
        const resource = sym(reference.url)
        del.push(...store.statementsMatching(resource, questionairePredicates.questionnaire.referenceName, undefined, draftDoc))
        del.push(...store.statementsMatching(resource, questionairePredicates.questionnaire.referenceMediaType, undefined, draftDoc))
      }
      del.push(...store.statementsMatching(draft, questionairePredicates.questionnaire.references, undefined, draftDoc))
      ins.push(...questionnaireReferenceStatements(draft, options.references))
    }

    await updater.update(del, ins)
  }

  async function updateQuestionnaireFormat (options: { baseUrl: string, format: 'quiz' | 'survey' | 'learning-module' }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const index = sym(`${baseUrl}index.ttl#this`)
    const indexDoc = index.doc()

    await fetcher.load(indexDoc)

    const nextType = options.format === 'survey' ? quiz('Survey') : options.format === 'learning-module' ? quiz('LearningModule') : quiz('Quiz')
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()
    await fetcher.load(draftDoc)
    const indexDel = [
      ...store.statementsMatching(index, ns.rdf('type'), quiz('Quiz'), indexDoc),
      ...store.statementsMatching(index, ns.rdf('type'), quiz('Survey'), indexDoc),
      ...store.statementsMatching(index, ns.rdf('type'), quiz('LearningModule'), indexDoc)
    ]
    const draftDel = [
      ...store.statementsMatching(draft, ns.rdf('type'), quiz('Quiz'), draftDoc),
      ...store.statementsMatching(draft, ns.rdf('type'), quiz('Survey'), draftDoc)
      ,...store.statementsMatching(draft, ns.rdf('type'), quiz('LearningModule'), draftDoc)
    ]

    await updater.update(indexDel, [st(index, ns.rdf('type'), nextType, indexDoc)])
    await updater.update(draftDel, [st(draft, ns.rdf('type'), nextType, draftDoc)])

    if (options.format === 'learning-module') {
      const sections = store.each(draft, questionairePredicates.questionnaire.section, undefined, draftDoc) as NamedNode[]
      const section = sections[0] ?? (await addLearningSection({ baseUrl })).section
      const questionStatements = store.statementsMatching(draft, questionairePredicates.questionnaire.question, undefined, draftDoc)
      const questionsToMove = questionStatements
        .map(statement => statement.object)
        .filter((question): question is NamedNode => question.termType === 'NamedNode')
        .filter(question => store.statementsMatching(
          question,
          questionairePredicates.question.isPartOf,
          draft,
          question.doc()
        ).length > 0)

      if (questionsToMove.length > 0) {
        await updater.update(
          [],
          questionsToMove.map(question => st(section, questionairePredicates.questionnaire.question, question, section.doc()))
        )
        for (const question of questionsToMove) {
          const questionDoc = question.doc()
          const partOfStatements = store.statementsMatching(question, questionairePredicates.question.isPartOf, draft, questionDoc)
          await updater.update(
            partOfStatements,
            [st(question, questionairePredicates.question.isPartOf, section, questionDoc)]
          )
        }
      }
    }
  }

  async function addLearningSection (options: { baseUrl: string, title?: string, information?: string }) {
    const updater = store.updater
    if (!updater) throw new Error('Missing updater on questionnaire store')
    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()
    const sectionsUrl = `${baseUrl}draft/sections/`
    await createContainerIfMissing(store, sectionsUrl)
    await store.fetcher?.load(draftDoc)
    const existing = store.each(draft, questionairePredicates.questionnaire.section, undefined, draftDoc)
    let number = existing.reduce((highest, term) => {
      const match = term.value.match(/\/s(\d+)\.ttl$/)
      const position = Number(match?.[1])
      return Number.isSafeInteger(position) ? Math.max(highest, position) : highest
    }, 0) + 1
    let section: NamedNode | undefined
    for (let attempt = 0; !section && attempt < 5; attempt++, number++) {
      const candidate = sym(`${sectionsUrl}s${number}.ttl`)
      const turtle = buildTurtleDocument(candidate, scratch => {
        scratch.add(candidate, ns.rdf('type'), questionairePredicates.questionnaire.sectionClass, candidate)
        if (options.title?.trim()) {
          scratch.add(candidate, questionairePredicates.questionnaire.title, literal(options.title.trim()), candidate)
        }
        scratch.add(candidate, questionairePredicates.questionnaire.information, literal(options.information ?? ''), candidate)
        scratch.add(candidate, dct('isPartOf'), draft, candidate)
      })
      if (await createDocumentIfMissing(store, candidate, turtle)) section = candidate
    }
    if (!section) throw new Error('Unable to find an unused passage filename. Reload the learning module and try again.')
    const sectionDoc = section.doc()
    await updater.update([], [st(draft, questionairePredicates.questionnaire.section, section, draftDoc)])

    const directQuestions = store.statementsMatching(
      draft,
      questionairePredicates.questionnaire.question,
      undefined,
      draftDoc
    )
      .map(statement => statement.object)
      .filter((question): question is NamedNode => question.termType === 'NamedNode')
      .filter(question => store.statementsMatching(
        question,
        questionairePredicates.question.isPartOf,
        draft,
        question.doc()
      ).length > 0)

    if (directQuestions.length > 0) {
      await updater.update(
        [],
        directQuestions.map(question =>
          st(section, questionairePredicates.questionnaire.question, question, sectionDoc)
        )
      )
      for (const question of directQuestions) {
        const questionDoc = question.doc()
        const partOfStatements = store.statementsMatching(
          question,
          questionairePredicates.question.isPartOf,
          draft,
          questionDoc
        )
        await updater.update(
          partOfStatements,
          [st(question, questionairePredicates.question.isPartOf, section, questionDoc)]
        )
      }
    }

    return { section }
  }

  async function updateLearningSectionInformation (options: { section: NamedNode, information: string }) {
    const updater = store.updater
    if (!updater) throw new Error('Missing updater on questionnaire store')
    const doc = options.section.doc()
    const del = store.statementsMatching(options.section, questionairePredicates.questionnaire.information, undefined, doc)
    const ins = options.information.trim()
      ? [st(options.section, questionairePredicates.questionnaire.information, literal(options.information), doc)]
      : []
    await updater.update(del, ins)
  }

  async function updateLearningSection (options: { section: NamedNode, title: string, information: string }) {
    const updater = store.updater
    if (!updater) throw new Error('Missing updater on questionnaire store')
    const doc = options.section.doc()
    const del = [
      ...store.statementsMatching(options.section, questionairePredicates.questionnaire.title, undefined, doc),
      ...store.statementsMatching(options.section, questionairePredicates.questionnaire.information, undefined, doc),
    ]
    const ins: Statement[] = []
    if (options.title.trim()) {
      ins.push(st(options.section, questionairePredicates.questionnaire.title, literal(options.title.trim()), doc))
    }
    if (options.information.trim()) {
      ins.push(st(options.section, questionairePredicates.questionnaire.information, literal(options.information), doc))
    }
    await updater.update(del, ins)
  }

  async function deleteLearningSection (options: { baseUrl: string, section: NamedNode }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()
    const section = options.section
    const sectionDoc = section.doc()
    await fetcher.load(draftDoc)
    await fetcher.load(sectionDoc)

    const questions = store.each(section, questionairePredicates.questionnaire.question, undefined, sectionDoc)
      .filter((question): question is NamedNode => question.termType === 'NamedNode')
    const draftSectionLinks = store.statementsMatching(
      draft,
      questionairePredicates.questionnaire.section,
      section,
      draftDoc
    )
    const draftSectionLinksByDocument = new Map<string, Statement[]>()
    for (const statement of draftSectionLinks) {
      const documentUri = statement.graph.value
      const statements = draftSectionLinksByDocument.get(documentUri) ?? []
      statements.push(statement)
      draftSectionLinksByDocument.set(documentUri, statements)
    }
    for (const statements of draftSectionLinksByDocument.values()) {
      await updater.update(statements, [])
    }

    for (const question of questions) {
      const questionDoc = question.doc()
      const questionLinks = store.statementsMatching(
        draft,
        quizQuestion,
        question,
        draftDoc
      )
      const sectionQuestionLinks = store.statementsMatching(
        section,
        quizQuestion,
        question,
        sectionDoc
      )
      const questionDeletionGroups = new Map<string, Statement[]>()
      for (const statement of [...questionLinks, ...sectionQuestionLinks]) {
        const documentUri = statement.graph.value
        const statements = questionDeletionGroups.get(documentUri) ?? []
        statements.push(statement)
        questionDeletionGroups.set(documentUri, statements)
      }
      for (const statements of questionDeletionGroups.values()) {
        await updater.update(statements, [])
      }
      try {
        await fetcher.webOperation('DELETE', questionDoc.uri, {})
      } catch (deleteError) {
        if (!isNotFoundError(deleteError)) throw deleteError
        error('Question resource was already missing while deleting its passage', deleteError)
      }
      store.removeDocument(questionDoc)
    }

    try {
      await fetcher.webOperation('DELETE', sectionDoc.uri, {})
    } catch (deleteError) {
      if (!isNotFoundError(deleteError)) throw deleteError
      error('Passage resource was already missing while deleting the passage', deleteError)
    }
    store.removeDocument(sectionDoc)
  }

  async function repairLeadingLearningSection (options: { baseUrl: string, target: NamedNode, source: NamedNode }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()
    const targetDoc = options.target.doc()
    const sourceDoc = options.source.doc()
    await fetcher.load(draftDoc)
    await fetcher.load(targetDoc)
    await fetcher.load(sourceDoc)

    const title = store.any(options.source, questionairePredicates.questionnaire.title, undefined, sourceDoc)
    const information = store.any(options.source, questionairePredicates.questionnaire.information, undefined, sourceDoc)
    const sourceQuestions = store.each(options.source, questionairePredicates.questionnaire.question, undefined, sourceDoc)
      .filter((question): question is NamedNode => question.termType === 'NamedNode')
    const draftSourceLink = store.statementsMatching(
      draft,
      questionairePredicates.questionnaire.section,
      options.source,
      draftDoc
    )
    const sourceQuestionLinks = store.statementsMatching(
      options.source,
      questionairePredicates.questionnaire.question,
      undefined,
      sourceDoc
    )
    const targetStatements: Statement[] = []
    if (title) targetStatements.push(st(options.target, questionairePredicates.questionnaire.title, title, targetDoc))
    if (information) targetStatements.push(st(options.target, questionairePredicates.questionnaire.information, information, targetDoc))
    targetStatements.push(...sourceQuestions.map(question =>
      st(options.target, questionairePredicates.questionnaire.question, question, targetDoc)
    ))
    await updater.update(
      [
        ...store.statementsMatching(options.target, questionairePredicates.questionnaire.title, undefined, targetDoc),
        ...store.statementsMatching(options.target, questionairePredicates.questionnaire.information, undefined, targetDoc),
        ...sourceQuestionLinks,
        ...draftSourceLink
      ],
      targetStatements
    )

    for (const question of sourceQuestions) {
      const questionDoc = question.doc()
      const sourcePartOf = store.statementsMatching(
        question,
        questionairePredicates.question.isPartOf,
        options.source,
        questionDoc
      )
      await updater.update(sourcePartOf, [
        st(question, questionairePredicates.question.isPartOf, options.target, questionDoc)
      ])
    }

    await fetcher.webOperation('DELETE', sourceDoc.uri, {})
    store.removeDocument(sourceDoc)
  }

  async function addQuestionToQuestionnaire (
    options: QuestionaireQuestionOptions
  ): Promise<QuestionaireQuestionResult> {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()
    const draftQuestionsUri = `${baseUrl}draft/questions/`
    const questionPredicate = sym(options.questionPredicateUri || quizQuestion.value)
    const questionType = sym(options.questionTypeUri || multipleChoiceQuestionTypeUri)
    const isMultipleChoice = questionType.value === multipleChoiceQuestionTypeUri

    await createContainerIfMissing(store, draftQuestionsUri)
    await fetcher.load(draftDoc)
    const learningSection = options.sectionUri
      ? options.sectionUri
      : store.holds(draft, ns.rdf('type'), questionairePredicates.questionnaire.learningModuleType, draftDoc)
        ? (store.any(draft, questionairePredicates.questionnaire.section, undefined, draftDoc)?.value ?? undefined)
        : undefined

    const existingQuestionUris = store
      .statementsMatching(draft, questionPredicate, undefined, draftDoc)
      .map((statement) => statement.object.value)
    const questionNumber = nextQuestionNumber(existingQuestionUris)
    const questionIdentifier = `q${questionNumber}`
    const question = sym(`${draftQuestionsUri}q${questionNumber}.ttl`)
    const questionDoc = question.doc()
    const created = options.created ?? new Date()

    const questionTurtle = buildTurtleDocument(questionDoc, scratch => {
      scratch.add(question, ns.rdf('type'), schema('Question'), questionDoc)
      if (questionType.value === questionairePredicates.question.questionType.classification.value) {
        scratch.add(question, ns.rdf('type'), questionairePredicates.question.questionType.classification, questionDoc)
      }
      scratch.add(question, questionairePredicates.question.title, literal(options.title), questionDoc)
      if (options.image?.trim()) {
        scratch.add(question, questionImage, sym(options.image.trim()), questionDoc)
      }
      scratch.add(question, eduQuestionType, literal(questionTypeLabel(questionType)), questionDoc)
      scratch.add(question, dct('created'), created as any, questionDoc)
      scratch.add(question, dct('isPartOf'), learningSection ? sym(learningSection) : draft, questionDoc)
      if (options.author) {
        scratch.add(question, dct('creator'), options.author, questionDoc)
      }
      scratch.add(question, dct('identifier'), literal(questionIdentifier), questionDoc)
      if (options.hint?.trim()) {
        scratch.add(question, quizHint, literal(options.hint), questionDoc)
      }
      if (options.explanation?.trim()) {
        scratch.add(question, quizExplanation, literal(options.explanation), questionDoc)
      }
      if (options.importProvenance?.sourceDocumentUri?.trim()) {
        scratch.add(question, dct('source'), sym(options.importProvenance.sourceDocumentUri.trim()), questionDoc)
      }
      const questionPoints = options.points ?? 1
      scratch.add(question, quizPoints, literal(String(questionPoints)), questionDoc)
      const questionOptions = options.options ?? []
      const correctOption = options.correctOption ?? (isMultipleChoice ? questionOptions[0] : null)
      questionOptions.forEach((option, index) => {
        const answer = answerResource(question, 'option', index)
        scratch.add(question, option === correctOption ? quizCorrectOption : quizOption, answer, questionDoc)
        scratch.add(answer, ns.rdf('type'), answerClass, questionDoc)
        scratch.add(answer, answerText, literal(option), questionDoc)
      })
      options.answers?.forEach((answerValue, index) => {
        const answer = answerResource(question, 'answer', index)
        scratch.add(question, quizAnswer, answer, questionDoc)
        scratch.add(answer, ns.rdf('type'), answerClass, questionDoc)
        scratch.add(answer, answerText, literal(answerValue), questionDoc)
      })
      if (options.items?.length) {
        const list = sym(`${question.doc().uri}#ordered-items`)
        scratch.add(question, orderedItems, list, questionDoc)
        scratch.add(list, ns.rdf('type'), schema('ItemList'), questionDoc)
        const listItems: NamedNode[] = []
        options.items.forEach((item, index) => {
          const listItem = sym(`${question.doc().uri}#ordered-item-${index + 1}`)
          const itemResource = sym(`${question.doc().uri}#ordered-value-${index + 1}`)
          listItems.push(listItem)
          scratch.add(listItem, ns.rdf('type'), listItemClass, questionDoc)
          scratch.add(listItem, itemPosition, literal(String(index + 1)), questionDoc)
          scratch.add(listItem, itemPredicate, itemResource, questionDoc)
          scratch.add(itemResource, answerText, literal(item), questionDoc)
        })
        listItems.forEach((listItem) => {
          scratch.add(list, itemListElement, listItem, questionDoc)
        })
      }
      const matchPairs = (options.leftItems ?? [])
        .map((leftItem, index) => ({
          leftItem: leftItem.trim(),
          rightItem: options.rightItems?.[index]?.trim() ?? ''
        }))
        .filter(({ leftItem, rightItem }) => leftItem.length > 0 && rightItem.length > 0)
      matchPairs.forEach(({ leftItem }) => {
        scratch.add(question, quizLeftItem, literal(leftItem), questionDoc)
      })
      matchPairs.forEach(({ rightItem }) => {
        scratch.add(question, quizRightItem, literal(rightItem), questionDoc)
      })
      matchPairs.forEach(({ leftItem, rightItem }, index) => {
        const pair = sym(`${question.doc().uri}#match-pair-${index + 1}`)
        scratch.add(question, quizMatchPair, pair, questionDoc)
        scratch.add(pair, quizLeftItem, literal(leftItem), questionDoc)
        scratch.add(pair, quizRightItem, literal(rightItem), questionDoc)
        scratch.add(pair, itemPosition, literal(String(index + 1)), questionDoc)
      })
      ;(options.classificationOptions ?? []).forEach(option => {
        scratch.add(question, questionairePredicates.question.classificationOption, literal(option.trim()), questionDoc)
      })
      ;(options.classificationStatements ?? []).forEach(({ statement, classification }, index) => {
        if (!statement.trim() || !classification.trim()) return
        const resource = sym(`${question.doc().uri}#classification-statement-${index + 1}`)
        scratch.add(question, questionairePredicates.question.classificationStatement, resource, questionDoc)
        scratch.add(resource, ns.rdf('type'), sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#ClassificationStatement'), questionDoc)
        scratch.add(resource, questionairePredicates.question.statementText, literal(statement.trim()), questionDoc)
        scratch.add(resource, questionairePredicates.question.correctClassification, literal(classification.trim()), questionDoc)
        scratch.add(resource, itemPosition, literal(String(index + 1)), questionDoc)
      })
    })

    await createDocumentIfMissing(store, questionDoc, questionTurtle)
    await updater.update([], [st(draft, questionPredicate, question, draftDoc)])
    if (learningSection) {
      const section = sym(learningSection)
      await updater.update(
        [],
        [st(section, questionairePredicates.questionnaire.question, question, section.doc())]
      )
    }

    return { question, questionDoc, questionNumber }
  }

  async function createQuestionnaireStructure (options: QuestionaireStructureOptions): Promise<QuestionaireStructureResult> {
    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const index = sym(`${baseUrl}index.ttl#this`)
    const indexDoc = index.doc()
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()
    const draftQuestions = sym(`${baseUrl}draft/questions/`)
    const format = options.format ?? 'quiz'

    await createContainerIfMissing(store, baseUrl)
    await createContainerIfMissing(store, `${baseUrl}draft/`)
    await createContainerIfMissing(store, `${baseUrl}draft/questions/`)
    if (format === 'learning-module') await createContainerIfMissing(store, `${baseUrl}draft/sections/`)
    await createContainerIfMissing(store, `${baseUrl}images/`)

    const created = options.created ?? new Date()
    const author = options.author ?? null
    const questionnaireType = format === 'survey'
      ? questionairePredicates.questionnaire.surveyType
      : format === 'learning-module'
        ? questionairePredicates.questionnaire.learningModuleType
        : questionairePredicates.questionnaire.quizType
    const indexTurtle = buildTurtleDocument(indexDoc, scratch => {
      scratch.add(index, ns.rdf('type'), disco('Questionnaire'), indexDoc)
      scratch.add(index, ns.rdf('type'), questionnaireType, indexDoc)
      scratch.add(index, questionairePredicates.questionnaire.title, literal(options.title), indexDoc)
      scratch.add(index, questionairePredicates.questionnaire.status, literal('Draft'), indexDoc)
      scratch.add(index, dct('created'), created as any, indexDoc)
      if (author) {
        scratch.add(index, dct('creator'), author, indexDoc)
      }
      scratch.add(index, dct('hasPart'), draft, indexDoc)
      scratch.add(index, dct('hasPart'), draftQuestions, indexDoc)
      scratch.add(index, dct('hasPart'), sym(`${baseUrl}images/`), indexDoc)
    })

    const draftTurtle = buildTurtleDocument(draftDoc, scratch => {
      scratch.add(draft, ns.rdf('type'), questionnaireType, draftDoc)
      scratch.add(draft, questionairePredicates.questionnaire.status, literal('Draft'), draftDoc)
      scratch.add(draft, dct('isPartOf'), index, draftDoc)
      scratch.add(draft, dct('hasPart'), draftQuestions, draftDoc)
    })

    await createDocumentIfMissing(store, indexDoc, indexTurtle)
    await createDocumentIfMissing(store, draftDoc, draftTurtle)

    return { index, draft, draftQuestions, draftSections: format === 'learning-module' ? sym(`${baseUrl}draft/sections/`) : undefined }
  }

  async function publishQuestionnaire (options: { subject: NamedNode }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const index = options.subject
    const indexDoc = index.doc()
    const baseUrl = ensureTrailingSlash(indexDoc.uri.replace(/index\.ttl$/, ''))
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()

    await fetcher.load(indexDoc)
    await fetcher.load(draftDoc)

    const publishedRootUrl = `${baseUrl}published/`
    await createContainerIfMissing(store, publishedRootUrl)
    const publishedRoot = sym(publishedRootUrl)
    await fetcher.load(publishedRoot)
    const existingVersions = store.each(index, dct('hasVersion'), undefined, indexDoc)
      .filter((version): version is NamedNode => version.termType === 'NamedNode')
      .map((version) => version.uri)
    const publishedContainers = store.each(publishedRoot, ns.ldp('contains'))
      .filter((container): container is NamedNode => container.termType === 'NamedNode')
      .filter((container) => container.uri.endsWith('/'))
      .map((container) => `${container.uri}index.ttl#this`)
    const initialVersion = nextPublishedVersion([...existingVersions, ...publishedContainers])
    const allocatePublishedVersion = async (candidate: string, attempts: number): Promise<string> => {
      const created = await createContainerIfMissing(store, `${baseUrl}published/${candidate}/`)
      if (created) {
        return candidate
      }
      if (attempts >= 5) {
        throw new Error('Unable to allocate a new published questionnaire version after several attempts.')
      }
      const nextCandidate = nextPublishedVersion([
        ...existingVersions,
        ...publishedContainers,
        `${baseUrl}published/${candidate}/index.ttl#this`
      ])
      return allocatePublishedVersion(nextCandidate, attempts + 1)
    }
    const version = await allocatePublishedVersion(initialVersion, 0)
    const publishedBaseUrl = `${baseUrl}published/${version}/`
    const publishedQuestionsUrl = `${publishedBaseUrl}questions/`
    const publishedResponsesUrl = `${publishedBaseUrl}responses/`
    const snapshot = sym(`${publishedBaseUrl}index.ttl#this`)
    const snapshotDoc = snapshot.doc()
    const responseContainer = sym(publishedResponsesUrl)

    await createContainerIfMissing(store, publishedQuestionsUrl)
    await createContainerIfMissing(store, publishedResponsesUrl)
    const publishedImagesUrl = `${publishedBaseUrl}images/`
    await createContainerIfMissing(store, publishedImagesUrl)

    const questionStatements = [...store.statementsMatching(draft, quizQuestion, undefined, draftDoc)]
    const title = store.any(index, questionairePredicates.questionnaire.title, undefined, indexDoc)
    const description = store.any(draft, questionairePredicates.questionnaire.description, undefined, draftDoc)
    const keepQuestionsInOrder = store.any(draft, questionairePredicates.questionnaire.keepQuestionsInOrder, undefined, draftDoc)
    const creator = store.any(index, questionairePredicates.questionnaire.creator, undefined, indexDoc)
    const questionLinks: NamedNode[] = []
    const references = await publishQuestionnaireReferences(
      store, baseUrl, publishedBaseUrl, readQuestionnaireReferences(store, draft)
    )

    for (const statement of questionStatements) {
      if (statement.object.termType !== 'NamedNode') {
        continue
      }

      const sourceQuestion = statement.object
      const sourceQuestionDoc = sourceQuestion.doc()
      await fetcher.load(sourceQuestionDoc)

      const questionFile = sourceQuestionDoc.uri.split('/').pop() ?? 'question.ttl'
      const publishedQuestion = sym(`${publishedQuestionsUrl}${questionFile}`)
      const publishedQuestionDoc = publishedQuestion.doc()
      const questionGraph = graph()
      // Published questions must be self-contained.  In particular, options,
      // accepted answers, and ItemList entries are blank resources in the
      // draft document; copying only the question's direct triples leaves the
      // published take view with no labels or ordering values.
      const copied = new Set<string>()
      const mapNode = (node: NamedNode) => {
        if (node.value.startsWith(`${baseUrl}images/`)) {
          return sym(`${publishedImagesUrl}${node.value.split('/').pop()}`)
        }
        return sym(`${publishedQuestionDoc.uri}${node.value.slice(sourceQuestionDoc.uri.length)}`)
      }
      const copyResource = (source: NamedNode, target: NamedNode) => {
        if (copied.has(source.value)) return
        copied.add(source.value)
        store.statementsMatching(source, undefined, undefined, sourceQuestionDoc).forEach((questionStatement) => {
          const object = questionStatement.predicate.equals(questionairePredicates.question.isPartOf)
            ? snapshot
            : questionStatement.object.termType === 'NamedNode' &&
                questionStatement.object.value.startsWith(`${baseUrl}images/`)
              ? mapNode(questionStatement.object as NamedNode)
              : questionStatement.object.termType === 'NamedNode'
                ? mapNode(questionStatement.object as NamedNode)
                : (questionStatement.object as any).termType === 'Collection'
                  ? new Collection(((questionStatement.object as any).elements ?? []).map((member: any) =>
                    member.termType === 'NamedNode' ? mapNode(member) : member
                  ))
                : questionStatement.object
          questionGraph.add(target, questionStatement.predicate, object, publishedQuestionDoc)
          if (questionStatement.object.termType === 'NamedNode' &&
              !questionStatement.predicate.equals(questionairePredicates.question.isPartOf) &&
              !(questionStatement.object as NamedNode).value.startsWith(`${baseUrl}images/`)) {
            copyResource(questionStatement.object as NamedNode, object as NamedNode)
          }
          // rdflib Collections are serialized through their RDF list members.
          if ((questionStatement.object as any).termType === 'Collection') {
            for (const member of ((questionStatement.object as any).elements ?? [])) {
              if (member.termType === 'NamedNode') {
                copyResource(member, mapNode(member))
              }
            }
          }
        })
      }
      copyResource(sourceQuestion, publishedQuestion)
      const questionTurtle = serialize(
        publishedQuestionDoc,
        questionGraph,
        publishedQuestionDoc.uri,
        'text/turtle'
      ) as string

      await createDocumentIfMissing(store, publishedQuestionDoc, questionTurtle)
      const image = store.any(sourceQuestion, questionImage, undefined, sourceQuestionDoc)
      if (image?.termType === 'NamedNode' && image.value.startsWith(`${baseUrl}images/`)) {
        // webOperation consumes successful response bodies as text before
        // returning them, so use the raw authenticated fetch for binary data.
        const imageResponse = await fetcher._fetch(image.value, {
          method: 'GET',
          credentials: 'include'
        })
        if (!imageResponse.ok) {
          throw new Error(`Unable to read questionnaire image ${image.value}`)
        }
        const imageUri = `${publishedImagesUrl}${image.value.split('/').pop()}`
        const imageData = await imageResponse.arrayBuffer()
        await fetcher.webOperation('PUT', imageUri, {
          data: imageData,
          contentType: imageResponse.headers.get('content-type') || 'application/octet-stream'
        } as any)
      }
      questionLinks.push(publishedQuestion)
    }

    const publishedType = store.holds(index, ns.rdf('type'), questionairePredicates.questionnaire.surveyType, indexDoc)
      ? questionairePredicates.questionnaire.surveyType
      : questionairePredicates.questionnaire.quizType
    const snapshotTurtle = buildTurtleDocument(snapshotDoc, scratch => {
      scratch.add(snapshot, ns.rdf('type'), publishedType, snapshotDoc)
      scratch.add(snapshot, questionairePredicates.questionnaire.status, literal('Published'), snapshotDoc)
      if (title) {
        scratch.add(snapshot, questionairePredicates.questionnaire.title, title, snapshotDoc)
      }
      if (description) {
        scratch.add(snapshot, questionairePredicates.questionnaire.description, description, snapshotDoc)
      }
      if (keepQuestionsInOrder) {
        scratch.add(snapshot, questionairePredicates.questionnaire.keepQuestionsInOrder, keepQuestionsInOrder, snapshotDoc)
      }
      if (creator) {
        scratch.add(snapshot, dct('creator'), creator, snapshotDoc)
      }
      for (const reference of questionnaireReferenceStatements(snapshot, references)) {
        scratch.add(reference.subject, reference.predicate, reference.object, snapshotDoc)
      }
      scratch.add(snapshot, dct('created'), literal(new Date().toISOString()), snapshotDoc)
      scratch.add(snapshot, dct('hasPart'), responseContainer, snapshotDoc)
      questionLinks.forEach((question) => {
        scratch.add(snapshot, questionairePredicates.questionnaire.question, question, snapshotDoc)
      })
    })

    await createDocumentIfMissing(store, snapshotDoc, snapshotTurtle)

    await updater.update([], [
      st(index, dct('hasVersion'), snapshot, indexDoc),
      st(index, dct('modified'), literal(new Date().toISOString()), indexDoc)
    ])

    return { snapshot, responseContainer, version }
  }

  async function updateQuestionText (options: { question: NamedNode, title: string }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const del = [
        ...store.statementsMatching(options.question, questionairePredicates.question.title, undefined, questionDoc)
      ]
      const title = options.title.trim()
      const ins = title
        ? [st(options.question, questionairePredicates.question.title, literal(title), questionDoc)]
        : []

      await updater.update(del, ins)
    })
  }

  async function updateQuestionImage (options: { question: NamedNode, image: string }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)
      const del = [...store.statementsMatching(options.question, questionImage, undefined, questionDoc)]
      const image = options.image.trim()
      const ins = image ? [st(options.question, questionImage, sym(image), questionDoc)] : []
      await updater.update(del, ins)
    })
  }

  async function updateQuestionHint (options: { question: NamedNode, hint: string }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const del = [
        ...store.statementsMatching(options.question, quizHint, undefined, questionDoc)
      ]
      const hint = options.hint.trim()
      const ins = hint
        ? [st(options.question, quizHint, literal(hint), questionDoc)]
        : []

      await updater.update(del, ins)
    })
  }

  async function updateQuestionExplanation (options: { question: NamedNode, explanation: string }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const del = [
        ...store.statementsMatching(options.question, quizExplanation, undefined, questionDoc)
      ]
      const explanation = options.explanation.trim()
      const ins = explanation
        ? [st(options.question, quizExplanation, literal(explanation), questionDoc)]
        : []

      await updater.update(del, ins)
    })
  }

  async function updateQuestionGradingCriteria (options: { question: NamedNode, criteria: GradingCriterion[] }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)
      const legacyPredicate = questionairePredicates.question.gradingCriteria
      const linkPredicate = questionairePredicates.question.gradingCriterion
      const criteria = options.criteria
        .map(({ criterion, points }) => ({ criterion: criterion.trim(), points }))
        .filter(({ criterion }) => criterion.length > 0)
      if (criteria.some(({ points }) => !Number.isInteger(points) || points < 1)) {
        throw new Error('Each grading criterion must have a positive whole-number weight.')
      }
      const oldResources = store.each(options.question, linkPredicate, undefined, questionDoc)
        .filter((resource): resource is NamedNode => resource.termType === 'NamedNode')
      const del = [
        ...store.statementsMatching(options.question, legacyPredicate, undefined, questionDoc),
        ...store.statementsMatching(options.question, linkPredicate, undefined, questionDoc),
        ...oldResources.flatMap(resource => store.statementsMatching(resource, undefined, undefined, questionDoc))
      ]
      const criterionClass = gradingCriterionClass
      const ins = criteria.flatMap(({ criterion, points }, index) => {
        const questionFragment = new URL(options.question.uri).hash.slice(1) || 'question'
        const resource = sym(`${questionDoc.uri}#grading-criterion-${encodeURIComponent(questionFragment)}-${index + 1}`)
        return [
          st(options.question, linkPredicate, resource, questionDoc),
          st(resource, questionairePredicates.question.rdfType, criterionClass, questionDoc),
          st(resource, questionairePredicates.question.criterionText, literal(criterion), questionDoc),
          st(resource, questionairePredicates.question.criterionPoints, literal(String(points), xsd('integer')), questionDoc),
          st(resource, questionairePredicates.question.position, literal(String(index + 1)), questionDoc)
        ]
      })
      await updater.update(del, ins)
    })
  }

  async function updateQuestionPoints (options: { question: NamedNode, points: number }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const del = [
        ...store.statementsMatching(options.question, quizPoints, undefined, questionDoc)
      ]
      const ins = [
        st(options.question, quizPoints, literal(String(options.points)), questionDoc)
      ]

      await updater.update(del, ins)
    })
  }

  async function updateQuestionOptions (options: { question: NamedNode, options: string[], correctOption?: string | null, correctOptions?: string[] | null }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const normalizedOptions = options.options.map((option) => option.trim())
      const desiredCorrectOptions = options.correctOptions?.map((option) => option.trim()).filter((option) => option.length > 0)
      const desiredCorrectOption = options.correctOption?.trim()
      const desiredCorrectValues = desiredCorrectOptions ?? (
        desiredCorrectOption
          ? [desiredCorrectOption]
          : (normalizedOptions.length > 0 ? [normalizedOptions[0]] : [])
      )

      const currentOptionStatements = store.statementsMatching(options.question, quizOption, undefined, questionDoc)
      const currentCorrectOptionStatements = store.statementsMatching(options.question, quizCorrectOption, undefined, questionDoc)
      const del: Statement[] = []
      const ins: Statement[] = []

      const currentAnswerStatements = [...currentOptionStatements, ...currentCorrectOptionStatements]
      currentAnswerStatements.forEach((statement) => {
        del.push(statement)
        if (statement.object.termType === 'NamedNode') {
          del.push(...store.statementsMatching(statement.object, undefined, undefined, questionDoc))
        }
      })
      normalizedOptions.forEach((value, index) => {
        const answer = answerResource(options.question, 'option', index)
        const predicate = desiredCorrectValues.includes(value) ? quizCorrectOption : quizOption
        ins.push(st(options.question, predicate, answer, questionDoc))
        ins.push(st(answer, ns.rdf('type'), answerClass, questionDoc))
        ins.push(st(answer, answerText, literal(value), questionDoc))
      })

      await updater.update(del, ins)
    })
  }

  async function updateQuestionAnswers (options: {
    question: NamedNode
    answers: string[]
    anyAnswer?: boolean
    responseKinds?: Array<'short-text' | 'long-text'>
    responsePartDetails?: Array<ResponsePartDetails | undefined>
  }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const del: Statement[] = []
      del.push(...store.statementsMatching(options.question, questionairePredicates.question.anyAnswer, undefined, questionDoc))
      const currentAnswers = store.statementsMatching(options.question, quizAnswer, undefined, questionDoc)
      currentAnswers.forEach((statement) => {
        del.push(statement)
        if (statement.object.termType === 'NamedNode') {
          del.push(...store.statementsMatching(statement.object, undefined, undefined, questionDoc))
        }
      })
      const partCount = Math.max(options.answers.length, options.responseKinds?.length ?? 0)
      const ins = Array.from({ length: partCount }, (_, index) => {
          const answer = options.answers[index]?.trim() ?? ''
          const answerResourceNode = answerResource(options.question, 'answer', index)
          const responseKind = options.responseKinds?.[index] === 'long-text'
            ? questionairePredicates.question.longTextResponse
            : questionairePredicates.question.shortTextResponse
          const responsePart = sym(`${options.question.doc().uri}#response-part-${index + 1}`)
          const answerStatements = answer.length > 0
            ? [
              st(options.question, quizAnswer, answerResourceNode, questionDoc),
              st(answerResourceNode, ns.rdf('type'), answerClass, questionDoc),
              st(answerResourceNode, answerText, literal(answer), questionDoc)
            ]
            : []
          const details = options.responsePartDetails?.[index]
          const partAnswers = (details?.answers ?? []).map(value => value.trim()).filter(Boolean)
          const partCriteria = (details?.criteria ?? [])
            .map(({ criterion, points }) => ({ criterion: criterion.trim(), points }))
            .filter(({ criterion }) => criterion.length > 0)
          if (partCriteria.some(({ points }) => !Number.isInteger(points) || points < 1)) {
            throw new Error('Each grading criterion must have a positive whole-number weight.')
          }
          const partAnswerStatements = partAnswers.flatMap((value, answerIndex) => {
            const resource = sym(`${responsePart.uri}-answer-${answerIndex + 1}`)
            return [
              st(responsePart, quizAnswer, resource, questionDoc),
              st(resource, ns.rdf('type'), answerClass, questionDoc),
              st(resource, answerText, literal(value), questionDoc),
              st(resource, questionairePredicates.question.position, literal(String(answerIndex + 1)), questionDoc)
            ]
          })
          const partCriterionStatements = partCriteria.flatMap(({ criterion, points }, criterionIndex) => {
            const resource = sym(`${responsePart.uri}-criterion-${criterionIndex + 1}`)
            return [
              st(responsePart, questionairePredicates.question.gradingCriterion, resource, questionDoc),
              st(resource, questionairePredicates.question.rdfType, gradingCriterionClass, questionDoc),
              st(resource, questionairePredicates.question.criterionText, literal(criterion), questionDoc),
              st(resource, questionairePredicates.question.criterionPoints, literal(String(points), xsd('integer')), questionDoc),
              st(resource, questionairePredicates.question.position, literal(String(criterionIndex + 1)), questionDoc)
            ]
          })
          return [
            ...answerStatements,
            ...(options.anyAnswer ? [st(options.question, questionairePredicates.question.anyAnswer, literal('true'), questionDoc)] : []),
            st(options.question, questionairePredicates.question.responsePart, responsePart, questionDoc),
            st(responsePart, questionairePredicates.question.position, literal(String(index + 1)), questionDoc),
            st(responsePart, questionairePredicates.question.responseKind, responseKind, questionDoc),
            ...(details?.anyAnswer ? [st(responsePart, questionairePredicates.question.anyAnswer, literal('true'), questionDoc)] : []),
            ...partAnswerStatements,
            ...partCriterionStatements
          ]
        }).flat()

      const currentParts = store.statementsMatching(options.question, questionairePredicates.question.responsePart, undefined, questionDoc)
      currentParts.forEach((statement) => {
        del.push(statement)
        if (statement.object.termType === 'NamedNode') {
          const partStatements = store.statementsMatching(statement.object, undefined, undefined, questionDoc)
          del.push(...partStatements)
          partStatements
            .map(partStatement => partStatement.object)
            .filter((object): object is NamedNode => object.termType === 'NamedNode' && object.uri.startsWith(`${questionDoc.uri}#`))
            .forEach(child => del.push(...store.statementsMatching(child, undefined, undefined, questionDoc)))
        }
      })

      await updater.update(del, ins)
    })
  }

  async function updateQuestionItems (options: { question: NamedNode, items: string[] }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const del: Statement[] = []
      const lists = store.statementsMatching(options.question, orderedItems, undefined, questionDoc)
      lists.forEach((statement) => {
        del.push(statement)
        if (statement.object.termType !== 'NamedNode') {
          return
        }

        const listItems = store.statementsMatching(statement.object, itemListElement, undefined, questionDoc)
        del.push(...listItems)
        listItems.forEach((listItemStatement) => {
          if (listItemStatement.object.termType !== 'NamedNode') {
            return
          }

          del.push(...store.statementsMatching(listItemStatement.object, undefined, undefined, questionDoc))
          const itemStatement = store.statementsMatching(
            listItemStatement.object,
            itemPredicate,
            undefined,
            questionDoc
          )[0]
          if (itemStatement?.object.termType === 'NamedNode') {
            del.push(...store.statementsMatching(itemStatement.object, undefined, undefined, questionDoc))
          }
        })
      })
      const orderedResourcePrefix = `${questionDoc.uri}#ordered-`
      store.statementsMatching(undefined, undefined, undefined, questionDoc).forEach((statement) => {
        const subjectUri = statement.subject.termType === 'NamedNode' ? statement.subject.uri : ''
        const objectUri = statement.object.termType === 'NamedNode' ? statement.object.uri : ''
        if (subjectUri.startsWith(orderedResourcePrefix) || objectUri.startsWith(orderedResourcePrefix)) {
          del.push(statement)
        }
      })

      const list = sym(`${options.question.doc().uri}#ordered-items`)
      const listItems: NamedNode[] = []
      const ins: Statement[] = [
        st(options.question, orderedItems, list, questionDoc),
        st(list, ns.rdf('type'), schema('ItemList'), questionDoc)
      ]
      options.items
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
        .forEach((item, index) => {
          const listItem = sym(`${options.question.doc().uri}#ordered-item-${index + 1}`)
          const itemResource = sym(`${options.question.doc().uri}#ordered-value-${index + 1}`)
          listItems.push(listItem)
          ins.push(
            st(listItem, ns.rdf('type'), listItemClass, questionDoc),
            st(listItem, itemPosition, literal(String(index + 1)), questionDoc),
            st(listItem, itemPredicate, itemResource, questionDoc),
            st(itemResource, answerText, literal(item), questionDoc)
          )
        })
      listItems.forEach((listItem) => {
        ins.push(st(list, itemListElement, listItem, questionDoc))
      })

      await updater.update(del, ins)
    })
  }

  async function updateQuestionMatchPairs (options: { question: NamedNode, leftItems: string[], rightItems: string[] }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)

      const del = [
        ...store.statementsMatching(options.question, quizLeftItem, undefined, questionDoc),
        ...store.statementsMatching(options.question, quizRightItem, undefined, questionDoc),
        ...store.statementsMatching(options.question, quizMatchPair, undefined, questionDoc)
      ]
      store.statementsMatching(options.question, quizMatchPair, undefined, questionDoc).forEach((statement) => {
        if (statement.object.termType === 'NamedNode') {
          del.push(...store.statementsMatching(statement.object, undefined, undefined, questionDoc))
        }
      })
      const matchPairs = options.leftItems
        .map((leftItem, index) => ({
          leftItem: leftItem.trim(),
          rightItem: options.rightItems[index]?.trim() ?? ''
        }))
        .filter(({ leftItem, rightItem }) => leftItem.length > 0 && rightItem.length > 0)
      const ins = [
        ...matchPairs.map(({ leftItem }) => st(options.question, quizLeftItem, literal(leftItem), questionDoc)),
        ...matchPairs.map(({ rightItem }) => st(options.question, quizRightItem, literal(rightItem), questionDoc)),
        ...matchPairs.flatMap(({ leftItem, rightItem }, index) => {
          const pair = sym(`${options.question.doc().uri}#match-pair-${index + 1}`)
          return [
            st(options.question, quizMatchPair, pair, questionDoc),
            st(pair, quizLeftItem, literal(leftItem), questionDoc),
            st(pair, quizRightItem, literal(rightItem), questionDoc),
            st(pair, itemPosition, literal(String(index + 1)), questionDoc)
          ]
        })
      ]

      await updater.update(del, ins)
    })
  }

  async function updateQuestionClassification (options: { question: NamedNode, options: string[], statements: Array<{ statement: string, classification: string }> }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) throw new Error('Missing fetcher or updater on questionnaire store')
    const questionDoc = options.question.doc()
    await enqueueDocumentUpdate(questionDoc, async () => {
      await fetcher.load(questionDoc)
      const del = [
        ...store.statementsMatching(options.question, questionairePredicates.question.classificationOption, undefined, questionDoc),
        ...store.statementsMatching(options.question, questionairePredicates.question.classificationStatement, undefined, questionDoc)
      ]
      store.statementsMatching(options.question, questionairePredicates.question.classificationStatement, undefined, questionDoc).forEach(statement => {
        if (statement.object.termType === 'NamedNode') {
          del.push(...store.statementsMatching(statement.object, undefined, undefined, questionDoc))
        }
      })
      const ins = [
        ...options.options.map(value => st(options.question, questionairePredicates.question.classificationOption, literal(value.trim()), questionDoc)),
        ...options.statements.flatMap(({ statement, classification }, index) => {
          const resource = sym(`${options.question.doc().uri}#classification-statement-${index + 1}`)
          return [
            st(options.question, questionairePredicates.question.classificationStatement, resource, questionDoc),
            st(resource, ns.rdf('type'), sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#ClassificationStatement'), questionDoc),
            st(resource, questionairePredicates.question.statementText, literal(statement.trim()), questionDoc),
            st(resource, questionairePredicates.question.correctClassification, literal(classification.trim()), questionDoc),
            st(resource, itemPosition, literal(String(index + 1)), questionDoc)
          ]
        })
      ]
      await updater.update(del, ins)
    })
  }

  async function deleteQuestionFromQuestionnaire (options: { baseUrl: string, question: NamedNode }) {
    const fetcher = store.fetcher
    const updater = store.updater
    if (!fetcher || !updater) {
      throw new Error('Missing fetcher or updater on questionnaire store')
    }

    const baseUrl = ensureTrailingSlash(options.baseUrl)
    const draft = sym(`${baseUrl}draft.ttl`)
    const draftDoc = draft.doc()
    const questionPredicate = quizQuestion
    const questionDoc = options.question.doc()

    await fetcher.load(draftDoc)
    await fetcher.load(questionDoc)
    const sectionUris = store.each(
      options.question,
      questionairePredicates.question.isPartOf,
      undefined,
      questionDoc
    ).filter((section): section is NamedNode => section.termType === 'NamedNode')
    await Promise.all(sectionUris.map(section => fetcher.load(section.doc())))

    const statementsByDocument = new Map<string, { document: NamedNode, statements: Statement[] }>()
    store.statementsMatching(undefined, questionPredicate, options.question, undefined).forEach((statement) => {
      const document = statement.graph.termType === 'NamedNode' ? statement.graph.doc() : draftDoc
      const existing = statementsByDocument.get(document.value)
      if (existing) {
        existing.statements.push(statement)
      } else {
        statementsByDocument.set(document.value, { document, statements: [statement] })
      }
    })

    await Promise.all(Array.from(statementsByDocument.values()).map(({ document, statements }) =>
      enqueueDocumentUpdate(document, async () => {
        await updater.update(statements, [])
      })
    ))

    try {
      await fetcher.webOperation('DELETE', questionDoc.uri, {})
    } finally {
      store.removeDocument(questionDoc)
    }
  }

  return {
    createQuestionnaireDocument,
    updateQuestionnaireTitle,
    updateQuestionnaireDescription,
    updateQuestionnaireFormat,
    addQuestionToQuestionnaire,
    createQuestionnaireStructure,
    publishQuestionnaire,
    updateQuestionText,
    updateQuestionImage,
    updateQuestionHint,
    updateQuestionExplanation,
    updateQuestionGradingCriteria,
    updateQuestionPoints,
    updateQuestionOptions,
    updateQuestionAnswers,
    updateQuestionItems,
    updateQuestionMatchPairs,
    updateQuestionClassification,
    deleteQuestionFromQuestionnaire,
    addLearningSection,
    updateLearningSection,
    repairLeadingLearningSection,
    deleteLearningSection,
    updateLearningSectionInformation
  }
}
