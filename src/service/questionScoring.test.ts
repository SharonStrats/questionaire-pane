import { graph, literal, st, sym, type LiveStore, type NamedNode } from 'rdflib'
import { describe, expect, it } from 'vitest'
import { questionairePredicates } from './predicates'
import { calculateQuestionnaireScore, evaluateQuestionAnswer } from './questionScoring'
import type { ShortAnswerEvaluation } from './quizAiService'

function addMatchPair (
  store: LiveStore,
  question: NamedNode,
  position: number,
  left: string,
  right: string
) {
  const doc = question.doc()
  const pair = sym(`${question.uri}#match-pair-${position}`)
  store.add(st(question, questionairePredicates.question.matchPair, pair, doc))
  store.add(st(pair, questionairePredicates.question.position, literal(String(position)), doc))
  store.add(st(pair, questionairePredicates.question.sourceItem, literal(left), doc))
  store.add(st(pair, questionairePredicates.question.targetItem, literal(right), doc))
}

function addOrderingQuestion (
  store: LiveStore,
  questionnaire: NamedNode,
  question: NamedNode,
  items: string[]
) {
  const indexDoc = questionnaire.doc()
  const questionDoc = question.doc()
  const list = sym(`${question.doc().uri}#ordered-items`)

  store.add(st(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, indexDoc))
  store.add(st(questionnaire, questionairePredicates.questionnaire.question, question, indexDoc))
  store.add(st(question, questionairePredicates.question.isPartOf, sym(`${questionnaire.uri.replace(/index\.ttl#this$/, '')}draft.ttl`), questionDoc))
  store.add(st(question, questionairePredicates.question.eduQuestionType, literal('Ordering'), questionDoc))
  store.add(st(question, questionairePredicates.question.orderedItems, list, questionDoc))

  // Insert list elements out of order to ensure scoring follows schema:position,
  // not RDF statement iteration order.
  items.map((item, index) => ({ item, index })).reverse().forEach(({ item, index }) => {
    const listItem = sym(`${question.doc().uri}#ordered-item-${index + 1}`)
    const value = sym(`${question.doc().uri}#ordered-value-${index + 1}`)
    store.add(st(list, questionairePredicates.question.itemListElement, listItem, questionDoc))
    store.add(st(listItem, questionairePredicates.question.position, literal(String(index + 1)), questionDoc))
    store.add(st(listItem, questionairePredicates.question.item, value, questionDoc))
    store.add(st(value, questionairePredicates.question.answerText, literal(item), questionDoc))
  })
}

describe('calculateQuestionnaireScore', () => {
  it('scores a correctly ordered answer from the persisted item list', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/ordering-questionnaire/index.ttl#this')
    const question = sym('https://pod.example/ordering-questionnaire/draft/questions/q1.ttl')
    addOrderingQuestion(store, questionnaire, question, ['First step', 'Second step', 'Final step'])

    const score = calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: [' First   step ', 'second step', 'FINAL STEP']
    })

    expect(score.questionScores[0]).toEqual(expect.objectContaining({
      correct: true,
      earnedPoints: 1
    }))
  })

  it('rejects an answer with the right items in the wrong order', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/ordering-questionnaire-wrong/index.ttl#this')
    const question = sym('https://pod.example/ordering-questionnaire-wrong/draft/questions/q1.ttl')
    addOrderingQuestion(store, questionnaire, question, ['First step', 'Second step', 'Final step'])

    const score = calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: ['First step', 'Final step', 'Second step']
    })

    expect(score.questionScores[0]).toEqual(expect.objectContaining({
      correct: false,
      earnedPoints: 1 / 3
    }))
  })

  it('scores every correct match pair when separate source and target triples have a different order', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/questionnaire/index.ttl#this')
    const draft = sym('https://pod.example/questionnaire/draft.ttl')
    const question = sym('https://pod.example/questionnaire/draft/questions/q1.ttl')
    const indexDoc = questionnaire.doc()
    const questionDoc = question.doc()

    store.add(st(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, indexDoc))
    store.add(st(questionnaire, questionairePredicates.questionnaire.question, question, indexDoc))
    store.add(st(question, questionairePredicates.question.isPartOf, draft, questionDoc))
    store.add(st(question, questionairePredicates.question.eduQuestionType, literal('Match'), questionDoc))

    // Legacy top-level triples can be reordered by an RDF store. Pair resources
    // retain the author-defined source/target identity independently of that order.
    store.add(st(question, questionairePredicates.question.sourceItem, literal('Pizza'), questionDoc))
    store.add(st(question, questionairePredicates.question.sourceItem, literal('Running'), questionDoc))
    store.add(st(question, questionairePredicates.question.sourceItem, literal('Swimming'), questionDoc))
    store.add(st(question, questionairePredicates.question.sourceItem, literal('Tennis'), questionDoc))
    store.add(st(question, questionairePredicates.question.targetItem, literal('Racket'), questionDoc))
    store.add(st(question, questionairePredicates.question.targetItem, literal('bathers'), questionDoc))
    store.add(st(question, questionairePredicates.question.targetItem, literal('tennis shoes'), questionDoc))
    store.add(st(question, questionairePredicates.question.targetItem, literal('Mozzerella'), questionDoc))

    addMatchPair(store, question, 1, 'Pizza', 'Mozzerella')
    addMatchPair(store, question, 2, 'Running', 'tennis shoes')
    addMatchPair(store, question, 3, 'Swimming', 'bathers')
    addMatchPair(store, question, 4, 'Tennis', 'Racket')

    const score = calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: [
        'Pizza|||Mozzerella',
        'Running|||tennis shoes',
        'Swimming|||bathers',
        'Tennis|||Racket'
      ]
    })

    expect(score.earnedPoints).toBe(1)
    expect(score.questionScores).toEqual([expect.objectContaining({
      questionUri: question.uri,
      correct: true,
      earnedPoints: 1
    })])
  })

  it('scores match pairs whose labels are linked answer resources', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/linked-match/index.ttl#this')
    const question = sym('https://pod.example/linked-match/draft/questions/q1.ttl')
    const questionDoc = question.doc()
    store.add(st(questionnaire, questionairePredicates.questionnaire.question, question, questionnaire.doc()))
    store.add(st(question, questionairePredicates.question.isPartOf, sym('https://pod.example/linked-match/draft.ttl'), questionDoc))
    store.add(st(question, questionairePredicates.question.eduQuestionType, literal('Match'), questionDoc))
    const left = sym(`${question.uri}#left`)
    const right = sym(`${question.uri}#right`)
    const pair = sym(`${question.uri}#pair`)
    store.add(st(question, questionairePredicates.question.matchPair, pair, questionDoc))
    store.add(st(pair, questionairePredicates.question.position, literal('1'), questionDoc))
    store.add(st(pair, questionairePredicates.question.sourceItem, left, questionDoc))
    store.add(st(pair, questionairePredicates.question.targetItem, right, questionDoc))
    store.add(st(left, questionairePredicates.question.answerText, literal('Term'), questionDoc))
    store.add(st(right, questionairePredicates.question.answerText, literal('Definition'), questionDoc))

    expect(evaluateQuestionAnswer(store, question, ['Term|||Definition'])).toMatchObject({
      correct: true,
      earnedPoints: 1
    })
  })

  it('awards one point per fill-in-the-blank answer', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/fill-questionnaire/index.ttl#this')
    const draft = sym('https://pod.example/fill-questionnaire/draft.ttl')
    const question = sym('https://pod.example/fill-questionnaire/draft/questions/q1.ttl')
    const indexDoc = questionnaire.doc()
    const questionDoc = question.doc()

    store.add(st(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, indexDoc))
    store.add(st(questionnaire, questionairePredicates.questionnaire.question, question, indexDoc))
    store.add(st(question, questionairePredicates.question.isPartOf, draft, questionDoc))
    store.add(st(question, questionairePredicates.question.eduQuestionType, literal('Fill in the blank'), questionDoc))
    store.add(st(question, questionairePredicates.question.title, literal('The [____] is [____].'), questionDoc))
    store.add(st(question, questionairePredicates.question.points, literal('2'), questionDoc))
    store.add(st(question, questionairePredicates.question.answer, literal('sky'), questionDoc))
    store.add(st(question, questionairePredicates.question.answer, literal('blue'), questionDoc))

    const partial = calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: ['sky', 'green']
    })

    expect(partial.questionScores[0]).toEqual(expect.objectContaining({
      availablePoints: 2,
      earnedPoints: 1,
      correct: false
    }))

    const complete = calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: ['sky', 'blue']
    })

    expect(complete.questionScores[0]).toEqual(expect.objectContaining({
      availablePoints: 2,
      earnedPoints: 2,
      correct: true
    }))
  })

  it('awards partial credit for correct selections', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/selection/index.ttl#this')
    const question = sym('https://pod.example/selection/draft/questions/q1.ttl')
    store.add(st(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, questionnaire.doc()))
    store.add(st(questionnaire, questionairePredicates.questionnaire.question, question, questionnaire.doc()))
    store.add(st(question, questionairePredicates.question.isPartOf, sym('https://pod.example/selection/draft.ttl'), question.doc()))
    store.add(st(question, questionairePredicates.question.eduQuestionType, literal('Selection'), question.doc()))
    store.add(st(question, questionairePredicates.question.points, literal('3'), question.doc()))
    store.add(st(question, questionairePredicates.question.correctOption, literal('Red'), question.doc()))
    store.add(st(question, questionairePredicates.question.correctOption, literal('Blue'), question.doc()))
    expect(evaluateQuestionAnswer(store, question, ['red'])).toMatchObject({ correct: false, earnedPoints: 1.5 })
  })

  it('awards partial credit for matching pairs and ordered positions', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/partial/index.ttl#this')
    const match = sym('https://pod.example/partial/draft/questions/match.ttl')
    const order = sym('https://pod.example/partial/draft/questions/order.ttl')
    store.add(st(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, questionnaire.doc()))
    store.add(st(questionnaire, questionairePredicates.questionnaire.question, match, questionnaire.doc()))
    store.add(st(questionnaire, questionairePredicates.questionnaire.question, order, questionnaire.doc()))
    for (const question of [match, order]) store.add(st(question, questionairePredicates.question.isPartOf, sym('https://pod.example/partial/draft.ttl'), question.doc()))
    store.add(st(match, questionairePredicates.question.eduQuestionType, literal('Match'), match.doc()))
    store.add(st(match, questionairePredicates.question.points, literal('2'), match.doc()))
    addMatchPair(store, match, 1, 'A', '1')
    addMatchPair(store, match, 2, 'B', '2')
    store.add(st(order, questionairePredicates.question.eduQuestionType, literal('Ordering'), order.doc()))
    store.add(st(order, questionairePredicates.question.points, literal('2'), order.doc()))
    const list = sym(`${order.doc().uri}#list`)
    store.add(st(order, questionairePredicates.question.orderedItems, list, order.doc()))
    ;['One', 'Two'].forEach((value, index) => {
      const item = sym(`${order.doc().uri}#item-${index}`)
      const text = sym(`${order.doc().uri}#text-${index}`)
      store.add(st(list, questionairePredicates.question.itemListElement, item, order.doc()))
      store.add(st(item, questionairePredicates.question.position, literal(String(index + 1)), order.doc()))
      store.add(st(item, questionairePredicates.question.item, text, order.doc()))
      store.add(st(text, questionairePredicates.question.answerText, literal(value), order.doc()))
    })
    expect(evaluateQuestionAnswer(store, match, ['A|||1'])).toMatchObject({ correct: false, earnedPoints: 1 })
    expect(evaluateQuestionAnswer(store, order, ['One', 'Wrong'])).toMatchObject({ correct: false, earnedPoints: 1 })
  })

  it('accepts any non-empty short answer without automatic evaluation', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/any-answer/index.ttl#this')
    const question = sym('https://pod.example/any-answer/questions/q1.ttl#this')
    store.add(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, questionnaire.doc())
    store.add(questionnaire, questionairePredicates.questionnaire.question, question, questionnaire.doc())
    store.add(question, questionairePredicates.question.eduQuestionType, literal('Short Answer'), question.doc())
    store.add(question, questionairePredicates.question.points, literal('2'), question.doc())
    store.add(question, questionairePredicates.question.anyAnswer, literal('true'), question.doc())

    expect(calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: 'A learner-authored response'
    }).questionScores[0]).toMatchObject({ correct: true, earnedPoints: 2 })
    expect(calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: ''
    }).questionScores[0]).toMatchObject({ correct: false, earnedPoints: 0 })
  })

  it('matches accepted short answers after normalizing punctuation and Unicode width', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/normalized/index.ttl#this')
    const question = sym('https://pod.example/normalized/questions/q1.ttl#this')
    store.add(st(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, questionnaire.doc()))
    store.add(st(questionnaire, questionairePredicates.questionnaire.question, question, questionnaire.doc()))
    store.add(st(question, questionairePredicates.question.isPartOf, sym('https://pod.example/normalized/draft.ttl'), question.doc()))
    store.add(st(question, questionairePredicates.question.eduQuestionType, literal('Short Answer'), question.doc()))
    store.add(st(question, questionairePredicates.question.answer, literal('Paris'), question.doc()))

    expect(evaluateQuestionAnswer(store, question, ' ＰＡＲＩＳ！ ')).toMatchObject({
      correct: true,
      earnedPoints: 1
    })

  })

  it('matches any persisted fill-in-the-blank alternative after normalizing text', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/alternatives/index.ttl#this')
    const question = sym('https://pod.example/alternatives/questions/q1.ttl')
    const part = sym(`${question.doc().uri}#response-part-1`)
    store.add(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, questionnaire.doc())
    store.add(questionnaire, questionairePredicates.questionnaire.question, question, questionnaire.doc())
    store.add(question, questionairePredicates.question.eduQuestionType, literal('Fill in the blank'), question.doc())
    store.add(question, questionairePredicates.question.title, literal('The [____] is blue.'), question.doc())
    store.add(question, questionairePredicates.question.responsePart, part, question.doc())
    store.add(part, questionairePredicates.question.position, literal('1'), question.doc())
    store.add(part, questionairePredicates.question.responseKind, questionairePredicates.question.shortTextResponse, question.doc())
    for (const [index, value] of ['sky', 'heaven'].entries()) {
      const answer = sym(`${part.uri}-answer-${index + 1}`)
      store.add(part, questionairePredicates.question.answer, answer, question.doc())
      store.add(answer, questionairePredicates.question.answerText, literal(value), question.doc())
      store.add(answer, questionairePredicates.question.position, literal(String(index + 1)), question.doc())
    }

    expect(evaluateQuestionAnswer(store, question, [' HEAVEN! '])).toMatchObject({ correct: true, earnedPoints: 1 })
    expect(evaluateQuestionAnswer(store, question, ['cloud'])).toMatchObject({ correct: false, earnedPoints: 0 })
  })

  it('accepts any non-empty fill-in explanation without AI review', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/any-explanation/index.ttl#this')
    const question = sym('https://pod.example/any-explanation/questions/q1.ttl#this')
    const part = sym(`${question.doc().uri}#response-part-1`)
    store.add(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, questionnaire.doc())
    store.add(questionnaire, questionairePredicates.questionnaire.question, question, questionnaire.doc())
    store.add(question, questionairePredicates.question.eduQuestionType, literal('Fill in the blank'), question.doc())
    store.add(question, questionairePredicates.question.title, literal('Explain [____].'), question.doc())
    store.add(question, questionairePredicates.question.points, literal('1'), question.doc())
    store.add(question, questionairePredicates.question.responsePart, part, question.doc())
    store.add(part, questionairePredicates.question.position, literal('1'), question.doc())
    store.add(part, questionairePredicates.question.responseKind, questionairePredicates.question.longTextResponse, question.doc())
    store.add(part, questionairePredicates.question.anyAnswer, literal('true'), question.doc())

    expect(calculateQuestionnaireScore(store, questionnaire, {
      [question.uri]: ['Any explanation']
    }).questionScores[0]).toMatchObject({ correct: true, earnedPoints: 1 })
  })

  it('applies weighted partial scores and withholds provisional needs-review scores', () => {
    const store = graph() as LiveStore
    const questionnaire = sym('https://pod.example/rubric-questionnaire/index.ttl#this')
    const question = sym('https://pod.example/rubric-questionnaire/draft/questions/q1.ttl#this')
    const questionDoc = question.doc()
    store.add(st(questionnaire, questionairePredicates.question.rdfType, questionairePredicates.questionnaire.quizType, questionnaire.doc()))
    store.add(st(question, questionairePredicates.question.isPartOf, sym('https://pod.example/rubric-questionnaire/draft.ttl'), questionDoc))
    store.add(st(question, questionairePredicates.question.eduQuestionType, literal('Short Answer'), questionDoc))
    store.add(st(question, questionairePredicates.question.points, literal('6'), questionDoc))

    const partial: ShortAnswerEvaluation = {
      correct: false, score: 2, maxScore: 3, feedback: 'Partial credit.',
      confidence: 0.9, needsReview: false, method: 'sidecar'
    }
    expect(evaluateQuestionAnswer(store, question, 'partial', {}, partial)).toMatchObject({
      availablePoints: 6,
      earnedPoints: 4,
      correct: false
    })

    const needsReview: ShortAnswerEvaluation = {
      ...partial, correct: true, score: 3, needsReview: true
    }
    expect(evaluateQuestionAnswer(store, question, 'uncertain', {}, needsReview)).toMatchObject({
      availablePoints: 6,
      earnedPoints: 0,
      correct: false
    })
  })
})
