import { html } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import { type NamedNode } from 'rdflib'
import 'solid-ui/components/button'
import 'solid-ui/components/menu'
import 'solid-ui/components/menu-item'
import '~icons/lucide/trash-2'
import styles from '../sidebar/Sidebar.styles.css'
import learningStyles from './LearningModuleSidebar.styles.css'
import {
  getQuestionaireCreateQuestionTypesForFormat,
  getQuestionaireCreateQuestionTypeByUri,
  type QuestionaireCreateQuestionTypeDefinition
} from '../question-cards/questionaire-pane-create-question-types'

export interface LearningModuleQuestionSummary {
  question: NamedNode
  title: string
  typeUri: string
  sectionUri?: string
}

export interface LearningModuleSectionSummary {
  uri: string
  title: string
  information: string
}

@customElement('questionaire-pane-create-learning-module-sidebar')
export default class QuestionairePaneCreateLearningModuleSidebar extends WebComponent {
  static styles = [styles, learningStyles]

  @property({ attribute: false })
  accessor questions: LearningModuleQuestionSummary[] = []

  @property({ attribute: false })
  accessor sections: LearningModuleSectionSummary[] = []

  @property({ type: String, attribute: 'selected-question-uri' })
  accessor selectedQuestionUri: string | null = null

  @state()
  private accessor expandedSectionUris = new Set<string>()

  @state()
  private accessor overflowingSectionUris = new Set<string>()

  updated () {
    const overflowingSectionUris = new Set<string>()
    this.renderRoot.querySelectorAll<HTMLElement>('[data-passage-uri]').forEach((element) => {
      const previousDisplay = element.style.display
      const previousOverflow = element.style.overflow
      const previousLineClamp = element.style.getPropertyValue('-webkit-line-clamp')
      const previousBoxOrient = element.style.getPropertyValue('-webkit-box-orient')
      element.style.display = 'block'
      element.style.overflow = 'visible'
      element.style.setProperty('-webkit-line-clamp', 'unset')
      element.style.setProperty('-webkit-box-orient', 'initial')
      const naturalHeight = element.getBoundingClientRect().height
      const computed = window.getComputedStyle(element)
      const lineHeight = Number.parseFloat(computed.lineHeight) || Number.parseFloat(computed.fontSize) * 1.5
      element.style.display = previousDisplay
      element.style.overflow = previousOverflow
      if (previousLineClamp) {
        element.style.setProperty('-webkit-line-clamp', previousLineClamp)
      } else {
        element.style.removeProperty('-webkit-line-clamp')
      }
      if (previousBoxOrient) {
        element.style.setProperty('-webkit-box-orient', previousBoxOrient)
      } else {
        element.style.removeProperty('-webkit-box-orient')
      }
      if (naturalHeight > lineHeight * 3 + 1) {
        const sectionUri = element.dataset.passageUri
        if (sectionUri) overflowingSectionUris.add(sectionUri)
      }
    })
    const currentOverflow = [...this.overflowingSectionUris].sort().join('|')
    const nextOverflow = [...overflowingSectionUris].sort().join('|')
    if (currentOverflow !== nextOverflow) {
      this.overflowingSectionUris = overflowingSectionUris
    }
  }

  private togglePassage (sectionUri: string) {
    const expandedSectionUris = new Set(this.expandedSectionUris)
    if (expandedSectionUris.has(sectionUri)) {
      expandedSectionUris.delete(sectionUri)
    } else {
      expandedSectionUris.add(sectionUri)
    }
    this.expandedSectionUris = expandedSectionUris
  }

  private selectQuestion (questionUri: string) {
    this.dispatchEvent(new CustomEvent('questionaire-question-selected', {
      bubbles: true,
      composed: true,
      detail: { questionUri }
    }))
  }

  private selectSection (sectionUri: string) {
    this.dispatchEvent(new CustomEvent('questionaire-learning-passage-selected', {
      bubbles: true,
      composed: true,
      detail: { sectionUri }
    }))
  }

  private deleteSection (section: LearningModuleSectionSummary, event: Event) {
    event.stopPropagation()
    if (!window.confirm(`Delete "${section.title || 'this passage'}" and its questions?`)) return
    this.dispatchEvent(new CustomEvent('questionaire-learning-passage-delete', {
      bubbles: true,
      composed: true,
      detail: { sectionUri: section.uri }
    }))
  }

  private addQuestion (questionTypeUri: string) {
    this.dispatchEvent(new CustomEvent('questionaire-add-question', {
      bubbles: true,
      composed: true,
      detail: { questionTypeUri }
    }))
  }

  private renderTypeBadge (typeDefinition: QuestionaireCreateQuestionTypeDefinition | undefined) {
    return html`
      <span class="questionaire-pane-create-sidebar-question-type-badge ${typeDefinition?.accentClass ?? ''}">
        ${typeDefinition?.label ?? 'Question'}
      </span>
    `
  }

  render() {
    const hasSections = this.sections.length > 0

    return html`
      <aside class="questionaire-pane-create-sidebar">
        <div class="questionaire-pane-create-sidebar-heading">Learning sections</div>
        ${hasSections
          ? html`
              <div class="questionaire-pane-create-sidebar-list">
                ${this.sections.map((section, sectionIndex) => html`
                  <div class="questionaire-pane-create-sidebar-section">
                    <div
                      class="questionaire-pane-create-sidebar-section-title"
                      @click=${() => this.selectSection(section.uri)}
                    >
                      <span class="questionaire-pane-create-sidebar-passage-number">${sectionIndex + 1}</span>
                      <span class="questionaire-pane-create-sidebar-passage">
                        <strong class="questionaire-pane-create-sidebar-passage-title">${section.title || `Question set ${sectionIndex + 1}`}</strong>
                        <solid-ui-button
                          class="questionaire-pane-create-sidebar-passage-delete"
                          variant="ghost"
                          aria-label=${`Delete ${section.title || `passage ${sectionIndex + 1}`}`}
                          title=${`Delete ${section.title || `passage ${sectionIndex + 1}`}`}
                          @click=${(event: Event) => this.deleteSection(section, event)}
                        >
                          <icon-lucide-trash-2 slot="icon" aria-hidden="true"></icon-lucide-trash-2>
                        </solid-ui-button>
                        <span
                          class="questionaire-pane-create-sidebar-passage-text ${this.expandedSectionUris.has(section.uri) ? 'questionaire-pane-create-sidebar-passage-text--expanded' : ''} ${this.overflowingSectionUris.has(section.uri) ? 'questionaire-pane-create-sidebar-passage-text--overflowing' : ''}"
                          data-passage-uri=${section.uri}
                        >${section.information}</span>
                        ${this.overflowingSectionUris.has(section.uri)
                          ? html`
                              <button
                                class="questionaire-pane-create-sidebar-passage-toggle"
                                type="button"
                                aria-expanded=${this.expandedSectionUris.has(section.uri) ? 'true' : 'false'}
                                @pointerdown=${(event: Event) => event.stopPropagation()}
                                @click=${(event: Event) => {
                                  event.stopPropagation()
                                  this.togglePassage(section.uri)
                                }}
                              >${this.expandedSectionUris.has(section.uri) ? 'less' : 'more'}</button>
                            `
                          : ''}
                      </span>
                    </div>
                    ${this.questions
                      .filter(question => question.sectionUri === section.uri)
                      .map((question, index) => {
                        const typeDefinition = getQuestionaireCreateQuestionTypeByUri(question.typeUri)
                        const isSelected = question.question.uri === this.selectedQuestionUri
                        return html`
                          <button
                            class="questionaire-pane-create-sidebar-question questionaire-pane-create-sidebar-question--nested ${isSelected ? 'questionaire-pane-create-sidebar-question--selected' : ''}"
                            type="button"
                            @click=${() => this.selectQuestion(question.question.uri)}
                          >
                            <span class="questionaire-pane-create-sidebar-question-number">${index + 1}</span>
                            <span class="questionaire-pane-create-sidebar-question-copy">
                              <span class="questionaire-pane-create-sidebar-question-title">${question.title || 'Untitled question'}</span>
                              ${this.renderTypeBadge(typeDefinition)}
                            </span>
                          </button>
                        `
                      })}
                  </div>
                `)}
              </div>
              <solid-ui-menu class="questionaire-pane-create-sidebar-menu" placement="top-start" distance="8">
                <solid-ui-button slot="trigger" class="questionaire-pane-create-sidebar-add" variant="primary">
                  <span>+</span>
                  <span>Add question</span>
                </solid-ui-button>
                ${getQuestionaireCreateQuestionTypesForFormat('learning-module').map((questionType) => html`
                  <solid-ui-menu-item @solid-ui-select=${() => this.addQuestion(questionType.questionTypeUri)}>
                    <span class="questionaire-pane-create-sidebar-menu-item-title">${questionType.label}</span>
                    <span class="questionaire-pane-create-sidebar-menu-item-description">${questionType.description}</span>
                  </solid-ui-menu-item>
                `)}
              </solid-ui-menu>
              <button
                class="questionaire-pane-create-sidebar-passage-add"
                type="button"
                @click=${() => this.dispatchEvent(new CustomEvent('questionaire-learning-passage-add', {
                  bubbles: true,
                  composed: true
                }))}
              >+ Add passage</button>
            `
          : html`
              <div class="questionaire-pane-create-sidebar-empty-section">First passage</div>
            `}
      </aside>
    `
  }
}
