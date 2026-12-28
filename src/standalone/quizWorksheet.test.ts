import { graph, literal, sym, type LiveStore } from 'rdflib'
import { describe, expect, it, vi } from 'vitest'
import { questionairePredicates as predicates } from '../service/predicates'
import { loadQuizWorksheet } from './quizWorksheet'

function fixture () {
  const store = graph() as LiveStore
  const load = vi.fn(async () => {})
  Object.defineProperty(store, 'fetcher', { value: { load } })
  const subject = sym('https://pod.example/quiz/published/v1/index.ttl#this')
  return { store, subject, load }
}

describe('loading a paper worksheet', () => {
  it('loads published instructions and does not treat accepted written answers as choices', async () => {
    const { store, subject } = fixture()
    const question = sym('https://pod.example/quiz/published/v1/questions/1.ttl#this')
    const answer = sym(`${question.doc().uri}#answer-1`)
    store.add(subject, predicates.questionnaire.status, literal('Published'), subject.doc())
    store.add(subject, predicates.questionnaire.description, literal('Show your working.'), subject.doc())
    store.add(subject, predicates.questionnaire.question, question, subject.doc())
    store.add(question, predicates.question.title, literal('Explain the reaction.'), question.doc())
    store.add(question, predicates.question.eduQuestionType, literal('Short answer'), question.doc())
    store.add(question, predicates.question.answer, answer, question.doc())
    store.add(answer, predicates.question.answerText, literal('Model response'), question.doc())

    await expect(loadQuizWorksheet(store, subject)).resolves.toMatchObject({
      instructions: 'Show your working.',
      questions: [{ type: 'short-answer', prompt: 'Explain the reaction.', choices: [], answers: ['Model response'] }]
    })
  })

  it('rejects drafts and never falls back to draft content for an empty published quiz', async () => {
    const { store, subject, load } = fixture()
    await expect(loadQuizWorksheet(store, subject)).rejects.toThrow('Only published')
    store.add(subject, predicates.questionnaire.status, literal('Published'), subject.doc())
    await expect(loadQuizWorksheet(store, subject)).rejects.toThrow('no questions')
    expect(load.mock.calls).toEqual([[subject.doc()], [subject.doc()]])
  })

  it('embeds the authenticated diagram image for drawing questions', async () => {
    const store = graph() as LiveStore
    const _fetch = vi.fn(async () => new Response(new Blob(['png'], { type: 'image/png' })))
    Object.defineProperty(store, 'fetcher', { value: { load: vi.fn(async () => {}), _fetch } })
    const subject = sym('https://pod.example/quiz/published/v1/index.ttl#this')
    const question = sym('https://pod.example/quiz/published/v1/questions/1.ttl#this')
    store.add(subject, predicates.questionnaire.status, literal('Published'), subject.doc())
    store.add(subject, predicates.questionnaire.question, question, subject.doc())
    store.add(question, predicates.question.title, literal('Label the cell.'), question.doc())
    store.add(question, predicates.question.eduQuestionType, literal('Diagram drawing'), question.doc())
    store.add(question, predicates.question.image, sym('https://pod.example/images/cell.png'), question.doc())

    const worksheet = await loadQuizWorksheet(store, subject)
    expect(_fetch).toHaveBeenCalledWith('https://pod.example/images/cell.png', { method: 'GET', credentials: 'include' })
    expect(worksheet.questions[0]).toMatchObject({ type: 'diagram-drawing', image: expect.stringMatching(/^data:image\/png;base64,/) })
  })
})
