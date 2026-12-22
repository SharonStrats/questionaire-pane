/*   Questionnaire pane
 **
 **  This allows a user to build and publish a questionnaire
 */
import { literal, type LiveStore } from 'rdflib'
import { icons, ns } from 'solid-ui'
import { createQuestionaireLogic } from './service/questionaireLogic'
import { questionairePredicates } from './service/predicates'
import { disco } from './namespaces'
import { configureQuizAiService } from './service/quizAiService'
import './components/provider/QuestionaireProvider'
import './components/create/main-view/MainView'
import './components/take/main-view/MainView'
import './questionairePane.css'

const configuredAiEndpoint = typeof import.meta.env?.VITE_SOLID_APP_SERVICES_ENDPOINT === 'string'
  ? import.meta.env.VITE_SOLID_APP_SERVICES_ENDPOINT.trim()
  : typeof import.meta.env?.VITE_QUIZ_SIDECAR_ENDPOINT === 'string'
    ? import.meta.env.VITE_QUIZ_SIDECAR_ENDPOINT.trim()
    : ''
if (configuredAiEndpoint) {
  configureQuizAiService({
    sidecarEndpoint: configuredAiEndpoint,
    quizImportEndpoint: configuredAiEndpoint
  })
}

export default {
  icon: icons.iconBase + 'noun_Document_998605.svg',
  name: 'questionaire',

  mintClass: disco('Questionnaire'),

  // Create a new questionnaire
  mintNew: async function (context, newPaneOptions) {
    const store = context.session.store as LiveStore
    if (newPaneOptions.me && !newPaneOptions.me.uri) {
      throw new Error('questionaire mintNew:  Invalid userid')
    }

    const questionaireLogic = createQuestionaireLogic(store)
    const structure = await questionaireLogic.createQuestionnaireStructure({
      baseUrl: newPaneOptions.newBase,
      title: newPaneOptions.title || 'Untitled Questionaire',
      author: newPaneOptions.me ?? null,
      created: new Date(),
      format: newPaneOptions.format ?? 'quiz'
    })
    newPaneOptions.newInstance = structure.index

    return newPaneOptions
  },

  label: function (subject, context) {
    const kb = context.session.store
    if (kb.holds(subject, ns.rdf('type'), disco('Questionnaire'))) {
      return 'Questionnaire'
    }
    if (kb.holds(subject, ns.rdf('type'), questionairePredicates.questionnaire.quizType) &&
        kb.holds(subject, questionairePredicates.questionnaire.status, literal('Published'))) {
      return 'Quiz'
    }
    if (kb.holds(subject, ns.rdf('type'), questionairePredicates.questionnaire.surveyType) &&
        kb.holds(subject, questionairePredicates.questionnaire.status, literal('Published'))) {
      return 'Survey'
    }
    if (kb.holds(subject, ns.rdf('type'), questionairePredicates.questionnaire.learningModuleType) &&
        kb.holds(subject, questionairePredicates.questionnaire.status, literal('Published'))) {
      return 'Learning Module'
    }
    return null
  },

  render: function (subject, context) {
    const dom = context.dom
    const kb = context.session.store
    const div = dom.createElement('div')
    div.classList.add('questionaire-pane')

    const provider = dom.createElement('questionaire-provider') as unknown as HTMLElement & { store?: LiveStore | null, subject?: typeof subject | null, acl?: unknown }
    provider.store = context.session.store as LiveStore
    provider.subject = subject
    provider.acl = context.session.acl

    const isPublished = (
      kb.holds(subject, ns.rdf('type'), questionairePredicates.questionnaire.quizType) ||
      kb.holds(subject, ns.rdf('type'), questionairePredicates.questionnaire.surveyType)
      || kb.holds(subject, ns.rdf('type'), questionairePredicates.questionnaire.learningModuleType)
    ) &&
      kb.holds(subject, questionairePredicates.questionnaire.status, literal('Published'))
    const mainView = isPublished
      ? dom.createElement('questionaire-pane-take-main-view')
      : dom.createElement('questionaire-pane-create-main-view')
    provider.appendChild(mainView)
    div.appendChild(provider)

    return div
  }
}
