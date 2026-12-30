import { Fetcher, graph, literal, Namespace, sym, UpdateManager } from 'rdflib'
import { describe, expect, it, vi } from 'vitest'
import { questionairePredicates } from './predicates'
import { createAnswerReview, loadQuestionnaireResultDetails, loadQuestionnaireResults } from './questionnaireResults'

const dct = Namespace('http://purl.org/dc/terms/')
const ldp = Namespace('http://www.w3.org/ns/ldp#')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')
const schema = Namespace('https://schema.org/')
const space = Namespace('http://www.w3.org/ns/pim/space#')

describe('loadQuestionnaireResults', () => {
  it('lists attempt summaries without fetching answers or question details', async () => {
    const graphStore = graph()
    const fetcher = new Fetcher(graphStore)
    const store = Object.assign(graphStore, { fetcher, updater: new UpdateManager(graphStore) })
    const user = sym('https://taker.example/profile/card#me')
    const storage = sym('https://taker.example/storage/')
    const workspace = sym('https://taker.example/storage/Questionnaires/')
    const preferences = sym('https://taker.example/settings/preferences.ttl')
    const workspaceNode = sym(`${preferences.uri}#questionnaires-workspace`)
    const resultsContainer = sym(`${workspace.uri}questionnaire-results/`)
    const resultContainer = sym(`${resultsContainer.uri}saved-attempt/`)
    const indexDocument = sym(`${resultContainer.uri}index.ttl`)
    const index = sym(`${indexDocument.uri}#this`)
    const resultDocument = sym(`${resultContainer.uri}result.ttl`)
    const result = sym(`${resultDocument.uri}#this`)
    const questionnaire = sym('https://creator.example/published/index.ttl#this')
    const question = sym('https://creator.example/published/questions/q1.ttl#this')
    const response = sym(`${resultContainer.uri}responses/r1.ttl#this`)
    const correctQuestion = sym('https://creator.example/published/questions/q2.ttl#this')
    const correctResponse = sym(`${resultContainer.uri}responses/r2.ttl#this`)
    const missingResponse = sym(`${resultContainer.uri}responses/r3.ttl#this`)

    store.add(user, space('storage'), storage, user.doc())
    store.add(user, space('preferencesFile'), preferences, user.doc())
    store.add(user, space('workspace'), workspaceNode, preferences.doc())
    store.add(workspaceNode, space('uriPrefix'), literal(workspace.uri), preferences.doc())
    store.add(resultsContainer, ldp('contains'), resultContainer, resultsContainer)
    store.add(index, quiz('questionnaire'), questionnaire, indexDocument)
    store.add(index, quiz('result'), result, indexDocument)
    store.add(index, quiz('response'), response, indexDocument)
    store.add(index, quiz('response'), correctResponse, indexDocument)
    store.add(index, quiz('response'), missingResponse, indexDocument)
    store.add(index, dct('title'), literal('Quiz'), indexDocument)
    store.add(index, dct('created'), literal('2026-12-18T10:00:00.000Z'), indexDocument)
    store.add(result, quiz('score'), literal('1'), resultDocument)
    store.add(result, quiz('outOf'), literal('3'), resultDocument)
    store.add(questionnaire, schema('name'), literal('Actual quiz title'), questionnaire.doc())
    store.add(response, quiz('questionRef'), question, response.doc())
    const answer = sym(`${response.doc().uri}#answer`)
    store.add(response, quiz('selectedAnswer'), answer, response.doc())
    store.add(answer, schema('text'), literal('Their saved answer'), response.doc())
    store.add(response, quiz('aiScore'), literal('1'), response.doc())
    store.add(response, quiz('aiMaxScore'), literal('2'), response.doc())
    store.add(response, quiz('aiConfidence'), literal('0.88'), response.doc())
    store.add(response, quiz('aiFeedback'), literal('Add evidence from the passage.'), response.doc())
    store.add(response, quiz('aiMethod'), literal('sidecar'), response.doc())
    store.add(response, quiz('aiNeedsReview'), literal('true'), response.doc())
    const correctAnswer = sym(`${correctQuestion.doc().uri}#answer`)
    store.add(correctResponse, quiz('questionRef'), correctQuestion, correctResponse.doc())
    store.add(correctResponse, quiz('selectedAnswer'), correctAnswer, correctResponse.doc())
    store.add(correctAnswer, schema('text'), literal('Correct'), correctQuestion.doc())
    const predicates = questionairePredicates.question
    for (const [node, title] of [[question, 'Review this question'], [correctQuestion, 'Do not review this question']] as const) {
      store.add(node, predicates.title, literal(title), node.doc())
      store.add(node, predicates.eduQuestionType, literal('Multiple choice'), node.doc())
      store.add(node, predicates.correctOption, node === question ? literal('Correct') : correctAnswer, node.doc())
    }

    const load = vi.spyOn(fetcher, 'load').mockImplementation(async document => {
      if (document.toString() === missingResponse.doc().toString()) throw { status: 404 }
      if (document.toString() === questionnaire.doc().toString()) throw { status: 403 }
      return new Response()
    })

    const entries = await loadQuestionnaireResults(store, user)

    expect(entries).toHaveLength(1)
    expect(entries[0].title).toBe('Actual quiz title')
    expect(entries[0].earnedPoints).toBe(1)
    expect(entries[0].availablePoints).toBe(3)
    expect(load.mock.calls.map(([document]) => document.toString())).toEqual([
      user.doc(), user.doc(), preferences, resultsContainer, indexDocument, resultDocument, questionnaire.doc()
    ].map(document => document.toString()))

    load.mockClear()
    const details = await loadQuestionnaireResultDetails(store, entries[0])
    expect(details).toMatchObject({
      earnedPoints: 1,
      availablePoints: 3,
      unavailableResponses: 1,
      questionsToReview: [{
        title: 'Review this question',
        answers: ['Their saved answer'],
        correctAnswers: ['Correct'],
        aiEvaluation: {
          score: 1,
          maxScore: 2,
          feedback: 'Add evidence from the passage.',
          method: 'sidecar'
        }
      }]
    })
    expect(new Set(load.mock.calls.map(([document]) => document.toString()))).toEqual(new Set([
      response.doc(), correctResponse.doc(), missingResponse.doc(), question.doc(), correctQuestion.doc()
    ].map(document => document.toString())))

    load.mockImplementation(async document => {
      if (document.toString() === missingResponse.doc().toString()) throw { status: 500 }
      if (document.toString() === questionnaire.doc().toString()) throw { status: 403 }
      return new Response()
    })
    await expect(loadQuestionnaireResultDetails(store, entries[0])).rejects.toEqual({ status: 500 })
  })
})

describe('createAnswerReview', () => {
  const types = questionairePredicates.question.questionType

  it('explains incorrect positions, pairs, and missing selections', () => {
    expect(createAnswerReview(types.ordering.value, ['A', 'C', 'B'], ['A', 'B', 'C'])).toEqual([
      { label: 'Position 1', answer: 'A', expected: 'A', correct: true },
      { label: 'Position 2', answer: 'C', expected: 'B', correct: false },
      { label: 'Position 3', answer: 'B', expected: 'C', correct: false }
    ])
    expect(createAnswerReview(types.match.value, ['A → 2'], ['A → 1', 'B → 2'])).toEqual([
      { label: 'Your match 1', answer: 'A → 2', expected: 'A → 1', correct: false },
      { label: 'Missing match', answer: 'Not matched', expected: 'A → 1', correct: false, missing: true },
      { label: 'Missing match', answer: 'Not matched', expected: 'B → 2', correct: false, missing: true }
    ])
    expect(createAnswerReview(types.selection.value, ['Red'], ['Red', 'Blue'])).toEqual([
      { label: 'Selected', answer: 'Red', expected: 'Red', correct: true },
      { label: 'Missing selection', answer: 'Not selected', expected: 'Blue', correct: false, missing: true }
    ])
  })
})
