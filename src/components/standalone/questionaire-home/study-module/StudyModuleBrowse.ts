import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import { studyModuleStepTitle, type StudyModuleEntry, type StudyModuleStep } from '../../../../service/studyModulePersistence'
import styles from './StudyModuleBrowse.styles.css'

import '~icons/lucide/arrow-left'
import '~icons/lucide/arrow-right'
import '~icons/lucide/book-open'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/file-text'
import '~icons/lucide/grid-2x2'
import '~icons/lucide/layers-3'
import '~icons/lucide/lock-keyhole'
import '~icons/lucide/pencil'
import '~icons/lucide/list'

export type StudyModuleBrowseStepType = {
  label: string
  icon: 'book-open' | 'layers-3' | 'file-check-corner' | 'pencil' | 'file-text'
}

@customElement('questionaire-study-module-browse')
export default class StudyModuleBrowse extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor module: StudyModuleEntry | null = null

  @property({ attribute: false })
  accessor completedSteps: string[] = []

  @property({ type: Boolean })
  accessor creator = false

  @property({ attribute: false })
  accessor stepType: (step: StudyModuleStep) => StudyModuleBrowseStepType = () => ({ label: 'Resource', icon: 'file-text' })

  @property({ attribute: false })
  accessor onBack: (() => void) | undefined

  @property({ attribute: false })
  accessor onStart: (() => void) | undefined

  @property({ attribute: false })
  accessor onOpenStep: ((step: StudyModuleStep) => void) | undefined

  @property({ attribute: false })
  accessor onRetakeStep: ((step: StudyModuleStep) => void) | undefined

  @property({ attribute: false })
  accessor onCompleteStep: ((step: StudyModuleStep) => void) | undefined

  @state()
  private accessor view: 'grid' | 'list' = 'grid'

  private renderIcon (icon: StudyModuleBrowseStepType['icon']) {
    if (icon === 'book-open') return html`<icon-lucide-book-open aria-hidden="true"></icon-lucide-book-open>`
    if (icon === 'layers-3') return html`<icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3>`
    if (icon === 'file-check-corner') return html`<icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner>`
    if (icon === 'pencil') return html`<icon-lucide-pencil aria-hidden="true"></icon-lucide-pencil>`
    return html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`
  }

  private renderStep (step: StudyModuleStep, index: number, firstIncompleteIndex: number) {
    const type = this.stepType(step)
    const completed = this.completedSteps.includes(step.id)
    const locked = !this.creator && this.module?.requireOrder === true && !completed &&
      firstIncompleteIndex >= 0 && index > firstIncompleteIndex
    const upNext = !completed && index === firstIncompleteIndex
    const title = studyModuleStepTitle(step.resource.uri, step.title)
    return html`
      <article class="step-card${completed ? ' step-card--completed' : ''}${locked ? ' step-card--locked' : ''}">
        <div class="step-card-header">
          <span class="step-icon step-icon--${type.icon}">${this.renderIcon(type.icon)}</span>
          <span class="step-number">STEP ${index + 1}</span>
        </div>
        <h3>${title}</h3>
        <footer>
          <span>${type.label}</span>
          ${this.creator ? nothing : locked
            ? html`<span class="step-status"><icon-lucide-lock-keyhole aria-hidden="true"></icon-lucide-lock-keyhole> Locked</span>`
            : html`
              <span class="step-actions">
                ${completed && type.label === 'Paragraph'
                  ? html`
                    <button type="button" class="step-action" @click=${() => this.onOpenStep?.(step)}>Review</button>
                    <button type="button" class="step-action" @click=${() => this.onRetakeStep?.(step)}>Retake</button>
                  `
                  : html`
                    <button type="button" class="step-action" @click=${() => this.onOpenStep?.(step)}>
                      ${completed ? (type.label === 'Quiz' ? 'Retake' : 'Review') : upNext ? 'Up next' : 'Open'}
                      ${completed || !upNext ? nothing : html`<icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>`}
                    </button>
                  `}
                ${type.label === 'Quiz' && !completed && this.onCompleteStep
                  ? html`<button type="button" class="step-action step-action--recovery"
                      @click=${() => this.onCompleteStep?.(step)}>Mark complete</button>`
                  : nothing}
              </span>
            `}
        </footer>
      </article>
    `
  }

  render () {
    const module = this.module
    if (!module) return html``
    const firstIncompleteIndex = module.steps.findIndex(step => !this.completedSteps.includes(step.id))
    const completed = this.completedSteps.length
    return html`
      <section class="browse-page" aria-labelledby="browse-heading">
        <header class="breadcrumbs">
          <button type="button" @click=${this.onBack}>
            <icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3> Study Modules
          </button>
          <span aria-hidden="true">›</span>
          <strong>Learner view</strong>
        </header>
        <section class="browse-summary">
          <div>
            <span class="browse-kicker"><icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text> Module contents</span>
            <h1 id="browse-heading">${module.title}</h1>
          </div>
          <div class="browse-progress">
            <strong>${completed} of ${module.steps.length} steps complete</strong>
            <progress max=${module.steps.length} value=${completed} aria-label=${`${completed} of ${module.steps.length} steps complete`}></progress>
            <button type="button" class="primary-button" @click=${this.onStart}>
              ${completed ? 'Continue module' : 'Start module'} <icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>
            </button>
          </div>
        </section>
        <div class="steps-heading">
          <div>
            <h2>Learning steps</h2>
            <p>Follow the sequence. You can revisit completed steps anytime.</p>
          </div>
          <div class="view-toggle" role="group" aria-label="Step layout">
            <button type="button" class=${this.view === 'list' ? 'selected' : ''} @click=${() => { this.view = 'list' }}>
              <icon-lucide-list aria-hidden="true">List</icon-lucide-list> List
            </button>
            <button type="button" class=${this.view === 'grid' ? 'selected' : ''} @click=${() => { this.view = 'grid' }}>
              <icon-lucide-grid-2x2 aria-hidden="true">Grid</icon-lucide-grid-2x2> Grid
            </button>
          </div>
        </div>
        <div class="steps ${this.view === 'list' ? 'steps--list' : 'steps--grid'}">
          ${module.steps.map((step, index) => this.renderStep(step, index, firstIncompleteIndex))}
        </div>
      </section>
    `
  }
}
