import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import { sym, Namespace } from 'rdflib'
import type { QuestionnaireEntry } from '../../../../standalone/library'
import { loadResource, questionnaireClass } from '../../../../standalone/library'
import { studyModuleStepTitle, type StudyModuleEntry, type StudyModuleStep } from '../../../../service/studyModulePersistence'
import { completeStudyModuleStep, loadStudyModuleProgress, type StudyModuleProgress } from '../../../../service/studyModuleProgress'
import type { WritingPracticeEntry } from '../../../../service/englishPracticePersistence'
import type { WorkspaceDocument } from '../../../../service/workspaceDocuments'
import { isHttpUrl } from '../../../../standalone/url'
import styles from './QuestionaireStudyModules.styles.css'

import '~icons/lucide/layers-3'
import '~icons/lucide/book-open'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/file-text'
import '~icons/lucide/lock-keyhole'
import '~icons/lucide/pencil'
import '~icons/lucide/plus'
import '~icons/lucide/arrow-right'
import '~icons/lucide/calendar-plus'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import 'solid-ui/components/spinner'

const dct = Namespace('http://purl.org/dc/terms/')
const rdf = Namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
const schema = Namespace('https://schema.org/')
const rdfs = Namespace('http://www.w3.org/2000/01/rdf-schema#')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')

interface ResourceOption {
  uri: string
  title: string
  kind: string
}

export interface OpenStudyModuleStep {
  module: StudyModuleEntry
  step: StudyModuleStep
  onComplete: (step: StudyModuleStep) => Promise<void>
  isComplete: (step: StudyModuleStep) => boolean
}

@customElement('questionaire-study-modules')
export default class QuestionaireStudyModules extends WebComponent {
  static styles = styles
  @property({ attribute: false })
  accessor modules: StudyModuleEntry[] = []

  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor writingEntries: WritingPracticeEntry[] = []

  @property({ attribute: false })
  accessor documents: WorkspaceDocument[] = []

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @property({ attribute: false })
  accessor user: NamedNode | null = null

  @property()
  accessor workspaceUrl = ''

  @property({ attribute: false })
  accessor progress: Record<string, StudyModuleProgress> = {}

  @property({ type: Boolean })
  accessor loading = false

  @property({ type: Boolean })
  accessor creator = false

  @property({ type: Boolean })
  accessor showHero = true

  @state()
  private accessor creating = false

  @state()
  private accessor creationFolderUrl = ''

  @state()
  private accessor editingResourceUri = ''

  openCreate (): void {
    this.dispatchEvent(new CustomEvent('questionaire-home-select-study-module-location', {
      bubbles: true,
      composed: true,
      detail: {
        beginCreate: (folderUrl: string, title: string) => this.beginCreate(folderUrl, title)
      }
    }))
  }

  beginCreate (folderUrl: string, title = ''): void {
    this.creating = true
    this.editingResourceUri = ''
    this.creationFolderUrl = folderUrl
    this.initialTitle = title
    this.initialDescription = ''
    this.initialRequireOrder = true
    this.selectedResources = []
    this.pendingResource = undefined
    this.resourceInput = ''
  }

  beginEdit (module: StudyModuleEntry): void {
    this.creating = true
    this.editingResourceUri = module.resource.uri
    this.creationFolderUrl = module.folderUrl
    this.initialTitle = module.title
    this.selectedResources = module.steps.map(step => ({
      uri: step.resource.uri,
      title: studyModuleStepTitle(step.resource.uri, step.title),
      kind: step.completionRule === 'submitted' ? 'practice' : 'document'
    }))
    this.pendingResource = undefined
    this.resourceInput = ''
    this.initialDescription = module.description
    this.initialRequireOrder = module.requireOrder
    this.saveStatus = 'idle'
  }

  @state()
  private accessor resourceInput = ''

  @state()
  private accessor initialTitle = ''

  @state()
  private accessor initialDescription = ''

  @state()
  private accessor initialRequireOrder = true

  @state()
  private accessor pendingResource: ResourceOption | undefined

  @state()
  private accessor selectedResources: ResourceOption[] = []

  @state()
  private accessor selectedModule: StudyModuleEntry | undefined

  private async selectModule (module: StudyModuleEntry): Promise<void> {
    this.selectedModule = module
    if (!this.user || !this.store || !this.workspaceUrl || this.progress[module.resource.uri]) return
    try {
      const saved = await loadStudyModuleProgress(this.store, this.user, this.workspaceUrl, module.resource.uri)
      const completedSteps = saved.completedSteps.filter(stepId => {
        const step = module.steps.find(candidate => candidate.id === stepId)
        return step && !(step.completionRule === 'opened' && this.isQuizStep(step))
      })
      this.progress = {
        ...this.progress,
        [module.resource.uri]: { ...saved, completedSteps }
      }
      this.dispatchEvent(new CustomEvent('questionaire-home-study-module-progress-updated', {
        bubbles: true, composed: true, detail: saved
      }))
    } catch (error) {
      this.dispatchEvent(new CustomEvent('questionaire-home-study-module-progress-error', {
        bubbles: true, composed: true, detail: error
      }))
    }
  }

  private openStep (module: StudyModuleEntry, step: StudyModuleStep): void {
    this.dispatchEvent(new CustomEvent<OpenStudyModuleStep>('questionaire-home-open-study-module-step', {
      bubbles: true, composed: true,
      detail: {
        module,
        step,
        onComplete: completed => this.recordCompletedStep(module, completed),
        isComplete: candidate => this.completedStepsFor(module).includes(candidate.id)
      }
    }))
  }

  private async recordCompletedStep (module: StudyModuleEntry, step: StudyModuleStep): Promise<void> {
    if (!this.store || !this.user || !this.workspaceUrl) {
      throw new Error('A Questionnaires workspace is required to save Study Module progress.')
    }
    const loaded = this.progress[module.resource.uri] ??
      await loadStudyModuleProgress(this.store, this.user, this.workspaceUrl, module.resource.uri)
    const current = {
      ...loaded,
      completedSteps: this.completedStepsFor(module, loaded.completedSteps)
    }
    const updated = await completeStudyModuleStep(this.store, this.user, current, step.id)
    this.progress = { ...this.progress, [module.resource.uri]: updated }
    this.dispatchEvent(new CustomEvent('questionaire-home-study-module-progress-updated', {
      bubbles: true, composed: true, detail: updated
    }))
  }

  @state()
  private accessor saveStatus: 'idle' | 'saving' | 'saved' | 'error' = 'idle'

  @state()
  private accessor addingStep = false

  @state()
  private accessor stepError = ''

  private get resources (): ResourceOption[] {
    return [
      ...this.entries.map(entry => ({ uri: entry.subject.uri, title: entry.title, kind: entry.kind })),
      ...this.writingEntries.map(entry => ({
        uri: entry.resource.uri,
        title: entry.title,
        kind: `${entry.practiceType} practice`
      })),
      ...this.documents.map(document => ({
        uri: document.resource.uri,
        title: document.title,
        kind: 'document'
      }))
    ]
  }

  private setPendingResource (resource: ResourceOption | undefined): void {
    this.pendingResource = resource
  }

  private handleResourceInput (event: Event): void {
    const value = (event.currentTarget as HTMLElement & { value?: string }).value?.trim() ?? ''
    this.resourceInput = value
    if (!isHttpUrl(value)) {
      this.pendingResource = undefined
      return
    }
    const knownResource = this.resources.find(resource => resource.uri === value)
    this.pendingResource = knownResource ?? { uri: value, title: value, kind: 'document' }
  }

  private async addStep (): Promise<void> {
    const resource = this.pendingResource
    if (!resource || this.addingStep) return
    this.addingStep = true
    this.stepError = ''
    try {
      let title = studyModuleStepTitle(resource.uri, resource.title)
      const document = sym(resource.uri.endsWith('/') ? `${resource.uri}index.ttl` : resource.uri).doc()
      const knownEntry = this.entries.find(entry => entry.subject.doc().equals(document))
      if (knownEntry) {
        title = knownEntry.title
      } else if (this.store?.fetcher && resource.title === resource.uri) {
        try {
          await loadResource(this.store, document)
          const subject = sym(`${document.uri}#this`)
          title = [dct('title'), schema('name'), rdfs('label'), quiz('name')]
            .map(predicate => this.store?.anyValue(subject, predicate, undefined, document))
            .find(value => value?.trim()) ?? title
        } catch {
          // A folder URL may not have its own index.ttl; its decoded name is still a useful step title.
        }
      }
      this.selectedResources = [...this.selectedResources, { ...resource, title }]
      this.pendingResource = undefined
      this.resourceInput = ''
    } catch (error) {
      this.stepError = `Unable to load the resource title: ${error instanceof Error ? error.message : String(error)}`
    } finally {
      this.addingStep = false
    }
    this.saveStatus = 'idle'
  }

  private removeStep (index: number): void {
    this.selectedResources = this.selectedResources.filter((_, position) => position !== index)
  }

  private submitCreation (): void {
    const title = this.querySelector<HTMLInputElement>('input[data-module-title]')?.value.trim() ?? ''
    const description = this.querySelector<HTMLTextAreaElement>('textarea[data-module-description]')?.value.trim() ?? ''
    const requireOrder = this.querySelector<HTMLInputElement>('input[data-module-require-order]')?.checked ?? true
    if (!title || !this.selectedResources.length || this.saveStatus !== 'idle') {
      if (!title || !this.selectedResources.length) this.saveStatus = 'error'
      return
    }
    this.saveStatus = 'saving'
    this.dispatchEvent(new CustomEvent('questionaire-home-create-study-module', {
      bubbles: true,
      composed: true,
      detail: {
        title,
        description,
        requireOrder,
        folderUrl: this.creationFolderUrl,
        resourceUri: this.editingResourceUri || undefined,
        onComplete: (error?: unknown) => {
          if (error) {
            this.saveStatus = 'error'
            return
          }
          this.creating = false
          this.creationFolderUrl = ''
          this.initialTitle = ''
          this.initialDescription = ''
          this.editingResourceUri = ''
          this.saveStatus = 'idle'
        },
        steps: this.selectedResources.map(resource => ({
          title: resource.title,
          resource: resource.uri,
          completionRule: resource.kind.includes('practice') || resource.kind === 'quiz' ? 'submitted' : 'opened'
        }))
      }
    }))
  }

  private renderBuilder () {
    const availableResources = this.resources
    return html`
      <section class="questionaire-study-module-builder">
        <header class="questionaire-study-module-builder-header">
          <div>
            <span class="questionaire-home-kicker">Creator workspace</span>
            <h1>Module builder</h1>
            <p>Set the goal, then put your resources in the order you want.</p>
          </div>
          <button type="button" class="questionaire-home-button"
            ?disabled=${!this.selectedResources.length || this.saveStatus !== 'idle'}
            @click=${this.submitCreation}>
            ${this.saveStatus === 'saving' ? 'Saving to your Pod…' : this.saveStatus === 'saved' ? 'Saved to your Pod' : 'Save draft'}
          </button>
        </header>
        <section class="questionaire-study-module-details">
          <h2>Module details</h2>
          <label>Module title
            <input data-module-title .value=${this.initialTitle} placeholder="e.g. From sunlight to a strong essay">
          </label>
          <label>Description
            <textarea data-module-description .value=${this.initialDescription} placeholder="What will learners do?"></textarea>
          </label>
          <label>Learning goal
            <textarea data-module-learning-goal placeholder="By the end, learners can..."></textarea>
          </label>
          <label>Estimated minutes <span>(optional)</span>
            <input data-module-estimated-minutes type="number" min="1">
          </label>
          <label class="questionaire-study-module-order">
            <input data-module-require-order type="checkbox" .checked=${this.initialRequireOrder}>
            <span>Require steps in order</span>
          </label>
          <p class="questionaire-study-module-order-help">Required steps unlock the next steps. Optional steps never block the path.</p>
        </section>
        <section class="questionaire-study-module-steps">
          <div class="questionaire-study-module-steps-heading">
            <div>
              <h2>Learning steps <span>${this.selectedResources.length}</span></h2>
              <p>Select a resource or add a document URL. Each step links to its source.</p>
            </div>
          </div>
          <span class="questionaire-study-module-resource-label">Resource or URL</span>
          <div class="questionaire-study-module-resource-row">
            <solid-ui-combobox
              aria-label="Resource or URL"
              placeholder="Choose a resource or enter a URL"
              .value=${this.resourceInput}
              @input=${this.handleResourceInput}
              @change=${(event: CustomEvent<{ option: { value: string } }>) => {
                const resource = availableResources.find(item => item.uri === event.detail.option.value)
                const selected = resource ?? {
                  uri: event.detail.option.value,
                  title: event.detail.option.value,
                  kind: 'document'
                }
                this.setPendingResource(selected)
                this.resourceInput = selected.uri
              }}>
              ${availableResources.map(resource => html`
                <solid-ui-combobox-option .value=${resource.uri}>
                  ${resource.title} · ${resource.kind}
                </solid-ui-combobox-option>
              `)}
            </solid-ui-combobox>
            <button type="button" class="questionaire-home-button" ?disabled=${!this.pendingResource || this.addingStep} @click=${this.addStep}>
              <icon-lucide-plus aria-hidden="true"></icon-lucide-plus> Add step
            </button>
          </div>
          ${this.stepError ? html`<p class="questionaire-study-module-step-error" role="alert">${this.stepError}</p>` : nothing}
          <ol>
            ${this.selectedResources.map((resource, index) => html`
              <li>
                <strong>Step ${index + 1}</strong> · ${resource.title}
                <button type="button" @click=${() => this.removeStep(index)}>Remove</button>
              </li>
            `)}
          </ol>
          ${this.selectedResources.length === 0 ? html`
            <p class="questionaire-study-module-empty-steps">
              Your sequence is empty. Add a resource to make the first step.
            </p>
          ` : nothing}
        </section>
        <footer class="questionaire-study-module-builder-footer">
          <p role="status" class=${`questionaire-study-module-save-status questionaire-study-module-save-status--${this.saveStatus}`}>
            ${this.saveStatus === 'saving'
              ? 'Saving this Study Module to your Pod…'
              : this.saveStatus === 'saved'
                ? 'Study Module saved to your Pod.'
                : this.saveStatus === 'error'
                  ? 'Study Module was not saved. Check the details and try again.'
                  : 'Add a module title and at least one fully named step to save it to your Pod.'}
          </p>
          <button type="button" class="questionaire-home-button questionaire-home-button--primary"
            ?disabled=${!this.selectedResources.length || this.saveStatus !== 'idle'}
            @click=${this.submitCreation}>
            ${this.saveStatus === 'saving' ? 'Saving…' : this.saveStatus === 'saved' ? 'Saved' : 'Save and take module'}
            ${this.saveStatus === 'idle' ? html`<icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>` : nothing}
          </button>
        </footer>
      </section>
    `
  }

  private renderCard (module: StudyModuleEntry) {
    const completed = this.progress[module.resource.uri]?.completedSteps.length ?? 0
    return html`
      <article class="questionaire-study-module-card">
        <span class="questionaire-study-module-icon"><icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3></span>
        <span class="questionaire-study-module-status">${module.status}</span>
        <h2>${module.title}</h2>
        <p>${module.description || 'Add a description to tell learners what they will do.'}</p>
        <div class="questionaire-study-module-card-meta">
          <strong>${module.steps.length} ${module.steps.length === 1 ? 'step' : 'steps'}</strong>
          <span>${module.requireOrder ? 'In order' : 'Flexible order'}</span>
        </div>
        <span class="questionaire-study-module-card-progress-label">${completed} of ${module.steps.length} steps complete</span>
        <progress max=${module.steps.length} value=${completed} aria-label=${`${completed} of ${module.steps.length} steps complete`}></progress>
        <div class="questionaire-study-module-card-actions">
          ${this.creator ? html`
            <button type="button" class="questionaire-home-button" aria-label=${`Add ${module.title} to tracker`}
              @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-add-study-module-to-tracker', {
                bubbles: true,
                composed: true,
                detail: {
                  ...module,
                  resource: module.publishedResource ?? module.resource
                }
              }))}>
              <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
            </button>
          ` : nothing}
          <button type="button" class="questionaire-home-button questionaire-home-button--primary"
            @click=${() => this.selectModule(module)}>
            ${this.creator ? 'Preview module' : 'Start module'} <icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>
          </button>
          ${this.creator ? html`
            <button type="button" class="questionaire-home-button"
              @click=${() => this.beginEdit(module)}>Edit module</button>
            <button type="button" class="questionaire-home-button"
              ?disabled=${Boolean(module.publishedResource)}
              @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-publish-study-module', {
                bubbles: true, composed: true, detail: module
              }))}>
              ${module.publishedResource ? 'Published' : 'Publish module'}
            </button>
          ` : nothing}
        </div>
      </article>
    `
  }

  private renderModuleDetail () {
    const module = this.selectedModule
    if (!module) throw new Error('Study Module detail requires a selected module.')
    return html`
      <section class="questionaire-study-module-detail">
        <button type="button" class="questionaire-home-button"
          @click=${() => { this.selectedModule = undefined }}>
          ← Back to modules
        </button>
        <span class="questionaire-home-kicker">${this.creator ? 'Module builder' : 'Learner pathway'}</span>
        <h1>${module.title}</h1>
        <p>${module.description}</p>
        <p>${this.progress[module.resource.uri]?.completedSteps.length ?? 0} of ${module.steps.length} steps complete</p>
        <h2>Learning steps</h2>
        <ol>
          ${module.steps.map((step, index) => html`
            ${this.renderLearnerStep(module, step, index)}
          `)}
        </ol>
      </section>
    `
  }

  private resourceDocumentUri (uri: string): string {
    const url = new URL(uri)
    const path = url.pathname.endsWith('/') || !/\.[^/]+$/.test(url.pathname)
      ? `${url.pathname.replace(/\/?$/, '/')}index.ttl`
      : url.pathname
    return new URL(`${path}${url.search}`, url.origin).href
  }

  private isQuizStep (step: StudyModuleStep): boolean {
    const resource = this.resources.find(candidate => candidate.uri === step.resource.uri)
      ?? this.resources.find(candidate => {
        try {
          return this.resourceDocumentUri(candidate.uri) === this.resourceDocumentUri(step.resource.uri)
        } catch {
          return false
        }
      })
    if (resource?.kind === 'quiz') return true
    if (!this.store) return false
    const document = sym(this.resourceDocumentUri(step.resource.uri))
    const subject = sym(`${document.uri}#this`)
    return this.store.holds(subject, rdf('type'), questionnaireClass, document)
  }

  private completedStepsFor (module: StudyModuleEntry, completedSteps = this.progress[module.resource.uri]?.completedSteps ?? []): string[] {
    return completedSteps.filter(stepId => {
      const step = module.steps.find(candidate => candidate.id === stepId)
      return step && !(step.completionRule === 'opened' && this.isQuizStep(step))
    })
  }

  private stepType (step: StudyModuleStep): { label: string, icon: 'book-open' | 'layers-3' | 'file-check-corner' | 'pencil' | 'file-text' } {
    const resource = this.resources.find(candidate => candidate.uri === step.resource.uri)
      ?? this.resources.find(candidate => {
        try {
          return this.resourceDocumentUri(candidate.uri) === this.resourceDocumentUri(step.resource.uri)
        } catch {
          return false
        }
      })
    if (resource?.kind.includes('practice')) {
      return resource.kind.includes('essay')
        ? { label: 'Essay', icon: 'pencil' }
        : { label: 'Paragraph', icon: 'pencil' }
    }
    if (resource?.kind === 'quiz' || this.isQuizStep(step)) return { label: 'Quiz', icon: 'file-check-corner' }
    if (resource?.kind === 'learning-module') return { label: 'Learning module', icon: 'layers-3' }
    if (resource?.kind === 'document') return { label: 'Reading', icon: 'book-open' }
    return { label: 'Resource', icon: 'file-text' }
  }

  private renderStepIcon (icon: ReturnType<QuestionaireStudyModules['stepType']>['icon']) {
    return icon === 'book-open'
      ? html`<icon-lucide-book-open aria-hidden="true"></icon-lucide-book-open>`
      : icon === 'layers-3'
        ? html`<icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3>`
        : icon === 'file-check-corner'
          ? html`<icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner>`
          : icon === 'pencil'
            ? html`<icon-lucide-pencil aria-hidden="true"></icon-lucide-pencil>`
            : html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`
  }

  private renderLearnerStep (module: StudyModuleEntry, step: StudyModuleStep, index: number) {
    const completedSteps = this.completedStepsFor(module)
    const completed = completedSteps.includes(step.id)
    const firstIncompleteIndex = module.steps.findIndex(candidate => !completedSteps.includes(candidate.id))
    const locked = !this.creator && module.requireOrder && !completed && firstIncompleteIndex >= 0 &&
      index > firstIncompleteIndex
    const upNext = !completed && index === firstIncompleteIndex
    const type = this.stepType(step)
    return html`
            <li>
              <span class="questionaire-study-module-step-number">${index + 1}</span>
              <span class="questionaire-study-module-step-icon">
                ${this.renderStepIcon(type.icon)}
              </span>
              <span class="questionaire-study-module-step-copy">
                <strong>${step.title}</strong>
                <span>${type.label}</span>
              </span>
              ${this.creator ? html`
                <span class="questionaire-study-module-step-rule">${step.completionRule === 'opened' ? 'Open to complete' : 'Submit to complete'}</span>
              ` : locked ? html`
                <span class="questionaire-study-module-step-status questionaire-study-module-step-status--locked">
                  <icon-lucide-lock-keyhole aria-hidden="true"></icon-lucide-lock-keyhole> Locked
                </span>
              ` : html`
                <button type="button" class="questionaire-study-module-step-action"
                  @click=${() => this.openStep(module, step)}>
                  ${completed ? (type.label === 'Quiz' ? 'Retake' : 'Review') : upNext ? 'Up next' : 'Open'}
                  ${completed ? nothing : html`<icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>`}
                </button>
              `}
            </li>
    `
  }

  render () {
    if (this.selectedModule) return this.renderModuleDetail()
    if (this.creating) return this.renderBuilder()
    const visibleModules = this.creator
      ? this.modules
      : this.modules.filter(module => module.status !== 'Draft')
    return html`
      <section class="questionaire-study-modules ${this.showHero ? '' : 'questionaire-study-modules--library-only'}">
        ${this.showHero ? html`
          <div class="questionaire-study-modules-hero">
            <div class="questionaire-study-modules-hero-copy">
              <span class="questionaire-home-kicker">${this.creator ? 'Creator workspace' : 'Learner pathway'}</span>
              <h1>Study Modules</h1>
              <p>${this.creator
                ? 'Turn readings, quizzes, and writing practice into one learning path.'
                : 'Work through your assigned learning paths one step at a time.'}</p>
              ${this.creator ? html`
                <button type="button" class="questionaire-home-button questionaire-home-button--primary"
                  @click=${() => this.openCreate()}>
                  <icon-lucide-plus aria-hidden="true"></icon-lucide-plus> Create a module
                </button>
              ` : nothing}
            </div>
            <div class="questionaire-study-modules-hero-art" aria-hidden="true">
              <span><icon-lucide-book-open></icon-lucide-book-open></span>
              <span><icon-lucide-file-check-corner></icon-lucide-file-check-corner></span>
              <b>✓</b>
            </div>
          </div>
        ` : html`<div class="questionaire-home-section-heading"><div><h2>Study Modules</h2><p>Learning paths you have created for learners.</p></div></div>`}
        ${this.showHero ? html`<h2>Module library</h2>` : nothing}
        <div class="questionaire-study-module-list">
          ${this.loading ? html`
            <p role="status" class="questionaire-home-status questionaire-home-loading">
              <solid-ui-spinner label="Loading your Study Modules"></solid-ui-spinner>
              <span>Loading your Study Modules…</span>
            </p>
          ` : visibleModules.length ? html`
            ${visibleModules.map(module => this.renderCard(module))}
            ${this.creator ? html`
              <button type="button" class="questionaire-study-module-create-card" @click=${() => this.openCreate()}>
                <span class="questionaire-study-module-create-icon"><icon-lucide-plus aria-hidden="true"></icon-lucide-plus></span>
                <strong>Build a Study Module</strong>
                <span>Link resources you already use.</span>
              </button>
            ` : nothing}
          ` : html`
            <p>${this.creator ? 'Create your first Study Module.' : 'Assigned Study Modules will appear here.'}</p>
          `}
        </div>
      </section>
    `
  }
}
