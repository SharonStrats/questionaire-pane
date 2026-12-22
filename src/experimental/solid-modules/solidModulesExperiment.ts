import { sym, type LiveStore, type NamedNode } from 'rdflib'
import { QuestionnaireDisplay } from 'solid-modules'
import { createQuestionnaireDataApi } from 'solid-modules'

const sampleQuestionnaire = {
  uri: sym('https://example.test/questionnaire#this'),
  title: 'Solid modules questionnaire',
  sections: [{
    uri: sym('https://example.test/questionnaire#section-1'),
    title: 'Interoperability check',
    information: 'This display is rendered by the solid-modules package.',
    questions: [{
      uri: sym('https://example.test/questionnaire#question-1'),
      text: 'Can questionnaire-pane render a card from solid-modules?',
      type: 'shortAnswer'
    }]
  }],
  questions: []
}

export async function renderSolidModulesExperiment (
  app: HTMLElement,
  store: LiveStore,
  subject?: NamedNode
): Promise<void> {
  app.innerHTML = ''
  const heading = document.createElement('p')
  heading.textContent = 'solid-modules integration experiment'
  app.appendChild(heading)

  const display = new QuestionnaireDisplay()
  display.questionnaire = subject
    ? await createQuestionnaireDataApi(store).read(subject)
    : sampleQuestionnaire
  app.appendChild(display)
}
