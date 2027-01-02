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
import './StudyModuleBrowse'
import { userFacingError } from '../../../../utils/errorHandling'
import { mathPracticeModuleFromResource } from '../../../../service/mathAssignments'

import '~icons/lucide/layers-3'
import '~icons/lucide/book-open'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/file-text'
import '~icons/lucide/lock-keyhole'
import '~icons/lucide/pencil'
import '~icons/lucide/plus'
import '~icons/lucide/arrow-right'
import '~icons/lucide/calendar-plus'
import '~icons/lucide/trash-2'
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
  completionRule?: StudyModuleStep['completionRule']
}

export interface OpenStudyModuleStep {
  module: StudyModuleEntry
  step: StudyModuleStep
  onComplete: (step: StudyModuleStep) => Promise<void>
  isComplete: (step: StudyModuleStep) => boolean
  retake?: boolean
}

type ModuleDraft = {
  title: string
  description: string
  learningGoal: string
  estimatedMinutes: string
  requireOrder: boolean
}

export interface SaveStudyModuleRequest {
  title: string
  description: string
  learningGoal: string
  estimatedMinutes?: number
  requireOrder: boolean
  folderUrl: string
  resourceUri?: string
  steps: Array<{ title: string, resource: string, completionRule: StudyModuleStep['completionRule'] }>
  onSaved: (module: StudyModuleEntry) => void
  onError: (error: unknown) => void
}

export interface PublishStudyModuleRequest {
  module: StudyModuleEntry
  onComplete: (error?: unknown) => void
}

export interface AssignStudyModuleRequest {
  module: StudyModuleEntry
  onOpened: () => void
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
    this.draft = { title, description: '', learningGoal: '', estimatedMinutes: '', requireOrder: true }
    this.selectedResources = []
    this.savedDraft = this.draftSignature
    this.pendingResource = undefined
    this.resourceInput = ''
    this.saveStatus = 'idle'
    this.saveError = ''
  }

  beginEdit (module: StudyModuleEntry): void {
    this.creating = true
    this.editingResourceUri = module.resource.uri
    this.creationFolderUrl = module.folderUrl
    this.selectedResources = module.steps.map(step => ({
      uri: step.resource.uri,
      title: step.title,
      kind: this.resources.find(resource => resource.uri === step.resource.uri)?.kind ??
        (step.completionRule === 'submitted' ? 'practice' : 'document'),
      completionRule: step.completionRule
    }))
    this.pendingResource = undefined
    this.resourceInput = ''
    this.draft = {
      title: module.title, description: module.description, learningGoal: module.learningGoal ?? '',
      estimatedMinutes: String(module.estimatedMinutes ?? ''), requireOrder: module.requireOrder
    }
    this.savedDraft = this.draftSignature
    this.saveStatus = 'idle'
    this.saveError = ''
  }

  @state()
  private accessor resourceInput = ''

  @state()
  private accessor draft: ModuleDraft = {
    title: '', description: '', learningGoal: '', estimatedMinutes: '', requireOrder: true
  }

  private savedDraft = ''

  private get draftSignature (): string {
    return JSON.stringify([this.draft, this.selectedResources])
  }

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
      const completedSteps = saved.completedSteps.filter(stepId =>
        module.steps.some(candidate => candidate.id === stepId)
      )
      this.progress = {
        ...this.progress,
        [module.resource.uri]: { ...saved, completedSteps }
      }
      this.dispatchEvent(new CustomEvent('questionaire-home-study-module-progress-updated', {
        bubbles: true, composed: true, detail: { ...saved, completedSteps }
      }))
    } catch (error) {
      this.dispatchEvent(new CustomEvent('questionaire-home-study-module-progress-error', {
        bubbles: true, composed: true, detail: error
      }))
    }
  }

  private openStep (module: StudyModuleEntry, step: StudyModuleStep, retake = false): void {
    this.dispatchEvent(new CustomEvent<OpenStudyModuleStep>('questionaire-home-open-study-module-step', {
      bubbles: true, composed: true,
      detail: {
        module,
        step,
        onComplete: completed => this.recordCompletedStep(module, completed),
        isComplete: candidate => this.completedStepsFor(module).includes(candidate.id),
        retake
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
  private accessor saveStatus: 'idle' | 'saving' | 'saved' = 'idle'

  @state()
  private accessor saveError = ''

  @state()
  private accessor publishing = false

  @state()
  private accessor assigningModuleUri = ''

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
        kind: mathPracticeModuleFromResource(document.resource) ? 'math practice' : 'document',
        completionRule: mathPracticeModuleFromResource(document.resource) ? 'submitted' as const : undefined
      }))
    ]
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

  private handleResourceChange (event: Event, availableResources: ResourceOption[]): void {
    const value = (event.currentTarget as HTMLElement & { value?: string }).value?.trim() ?? ''
    const resource = availableResources.find(item => item.uri === value)
    const selected = resource ?? (isHttpUrl(value)
      ? { uri: value, title: value, kind: 'document' }
      : undefined)
    if (!selected) {
      this.pendingResource = undefined
      return
    }
    this.pendingResource = selected
    this.resourceInput = selected.uri
  }

  private updateDraft (change: Partial<ModuleDraft>): void {
    this.draft = { ...this.draft, ...change }
    this.saveError = ''
    this.saveStatus = 'idle'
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
    this.updateDraft({})
  }

  private removeStep (index: number): void {
    this.selectedResources = this.selectedResources.filter((_, position) => position !== index)
    this.updateDraft({})
  }

  private resourceType (resource: ResourceOption): { label: string, icon: 'book-open' | 'layers-3' | 'file-check-corner' | 'pencil' | 'file-text' } {
    if (resource.kind.includes('paragraph')) return { label: 'Paragraph', icon: 'pencil' }
    if (resource.kind.includes('essay')) return { label: 'Essay', icon: 'pencil' }
    if (resource.kind === 'quiz') return { label: 'Quiz', icon: 'file-check-corner' }
    if (resource.kind === 'learning-module') return { label: 'Learning module', icon: 'layers-3' }
    try {
      const pathSegments = decodeURIComponent(new URL(resource.uri).pathname)
        .split('/')
        .filter(Boolean)
        .map(segment => segment.trim().toLocaleLowerCase())
      if (pathSegments.includes('paragraph practice') || pathSegments.includes('paragraph')) return { label: 'Paragraph', icon: 'pencil' }
      if (pathSegments.includes('essay practice') || pathSegments.includes('essays') || pathSegments.includes('essay')) return { label: 'Essay', icon: 'pencil' }
    } catch {
      // Invalid resource URLs remain generic resources.
    }
    if (resource.kind === 'document') return { label: 'Reading', icon: 'book-open' }
    return { label: 'Resource', icon: 'file-text' }
  }

  private renderResourceIcon (icon: ReturnType<QuestionaireStudyModules['resourceType']>['icon']) {
    if (icon === 'book-open') return html`<icon-lucide-book-open aria-hidden="true"></icon-lucide-book-open>`
    if (icon === 'layers-3') return html`<icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3>`
    if (icon === 'file-check-corner') return html`<icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner>`
    if (icon === 'pencil') return html`<icon-lucide-pencil aria-hidden="true"></icon-lucide-pencil>`
    return html`<icon-lucide-file-text aria-hidden="true"></icon-lucide-file-text>`
  }

  private get canSave (): boolean {
    const minutes = Number(this.draft.estimatedMinutes)
    return this.draftSignature !== this.savedDraft && Boolean(this.draft.title.trim()) &&
      (!this.draft.estimatedMinutes || (Number.isSafeInteger(minutes) && minutes > 0)) &&
      this.selectedResources.length > 0 && this.saveStatus !== 'saving' && !this.publishing && !this.addingStep
  }

  private submitCreation (take: boolean): void {
    if (!this.canSave) return
    const { title, description, learningGoal, requireOrder, estimatedMinutes } = this.draft
    this.saveStatus = 'saving'
    this.saveError = ''
    this.dispatchEvent(new CustomEvent<SaveStudyModuleRequest>('questionaire-home-create-study-module', {
      bubbles: true,
      composed: true,
      detail: {
        title: title.trim(),
        description: description.trim(),
        learningGoal: learningGoal.trim(),
        estimatedMinutes: estimatedMinutes ? Number(estimatedMinutes) : undefined,
        requireOrder,
        folderUrl: this.creationFolderUrl,
        resourceUri: this.editingResourceUri || undefined,
        onSaved: module => {
          this.beginEdit(module)
          this.saveStatus = 'saved'
          if (take) {
            this.creating = false
            this.takeModule(module).catch(error => this.dispatchEvent(new CustomEvent('questionaire-home-study-module-progress-error', {
              bubbles: true, composed: true, detail: error
            })))
          }
        },
        onError: error => {
          this.saveStatus = 'idle'
          this.saveError = userFacingError(error, 'Unable to save the Study Module.', 'Unable to save the Study Module.')
        },
        steps: this.selectedResources.map(resource => ({
          title: resource.title,
          resource: resource.uri,
          completionRule: resource.completionRule ??
            (['Paragraph', 'Essay', 'Quiz'].includes(this.resourceType(resource).label) ? 'submitted' : 'opened')
        }))
      }
    }))
  }

  private renderBuilder () {
    const availableResources = this.resources
    const module = this.modules.find(candidate => candidate.resource.uri === this.editingResourceUri)
    const dirty = this.draftSignature !== this.savedDraft
    const busy = this.saveStatus === 'saving' || this.publishing
    return html`
      <section class="questionaire-study-module-builder">
        <header class="questionaire-study-module-builder-header">
          <div>
            <span class="questionaire-home-kicker">Creator workspace</span>
            <h1>Module builder</h1>
            <p>Set the goal, then put your resources in the order you want.</p>
          </div>
          <div class="questionaire-study-module-card-actions">
            <button type="button" class="questionaire-home-button" ?disabled=${dirty || busy}
              @click=${() => { this.creating = false }}>Back to modules</button>
            <button type="button" class="questionaire-home-button" ?disabled=${!this.canSave}
              @click=${() => this.submitCreation(false)}>Save draft</button>
            <button type="button" class="questionaire-home-button" ?disabled=${!module || dirty || busy}
              @click=${() => { if (module) this.publishModule(module) }}>
              ${this.publishing ? 'Publishing…' : module?.publishedResource ? 'Publish new version' : 'Publish module'}
            </button>
            ${module?.publishedResource ? this.renderPublishedActions(module, busy) : nothing}
          </div>
        </header>
        <section class="questionaire-study-module-details" ?inert=${busy}>
          <h2>Module details</h2>
          <label>Module title
            <input data-module-title .value=${this.draft.title} placeholder="e.g. From sunlight to a strong essay"
              @input=${(event: Event) => this.updateDraft({ title: (event.currentTarget as HTMLInputElement).value })}>
          </label>
          <label>Description
            <textarea data-module-description .value=${this.draft.description} placeholder="What will learners do?"
              @input=${(event: Event) => this.updateDraft({ description: (event.currentTarget as HTMLTextAreaElement).value })}></textarea>
          </label>
          <label>Learning goal
            <textarea data-module-learning-goal .value=${this.draft.learningGoal} placeholder="By the end, learners can..."
              @input=${(event: Event) => this.updateDraft({ learningGoal: (event.currentTarget as HTMLTextAreaElement).value })}></textarea>
          </label>
          <label>Estimated minutes <span>(optional)</span>
            <input data-module-estimated-minutes type="number" min="1" .value=${this.draft.estimatedMinutes}
              @input=${(event: Event) => this.updateDraft({ estimatedMinutes: (event.currentTarget as HTMLInputElement).value })}>
          </label>
          <label class="questionaire-study-module-order">
            <input data-module-require-order type="checkbox" .checked=${this.draft.requireOrder}
              @change=${(event: Event) => this.updateDraft({ requireOrder: (event.currentTarget as HTMLInputElement).checked })}>
            <span>Require steps in order</span>
          </label>
          <p class="questionaire-study-module-order-help">Required steps unlock the next steps. Optional steps never block the path.</p>
        </section>
        <section class="questionaire-study-module-steps" ?inert=${busy}>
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
              @change=${(event: Event) => this.handleResourceChange(event, availableResources)}>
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
                <span class="questionaire-study-module-builder-step-number">${index + 1}</span>
                <span class="questionaire-study-module-builder-step-icon questionaire-study-module-builder-step-icon--${this.resourceType(resource).icon}">
                  ${this.renderResourceIcon(this.resourceType(resource).icon)}
                </span>
                <span class="questionaire-study-module-builder-step-copy">
                  <strong>${studyModuleStepTitle(resource.uri, resource.title)}</strong>
                  <span>${this.resourceType(resource).label}</span>
                </span>
                <button type="button" aria-label=${`Remove ${resource.title}`}
                  @click=${() => this.removeStep(index)}>
                  <icon-lucide-trash-2 aria-hidden="true"></icon-lucide-trash-2>
                </button>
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
          ${this.saveError ? html`<p role="alert" class="questionaire-study-module-step-error">${this.saveError}</p>` : html`
          <p role="status" class=${`questionaire-study-module-save-status questionaire-study-module-save-status--${this.saveStatus}`}>
            ${this.saveStatus === 'saving'
              ? 'Saving this Study Module to your Pod…'
              : this.saveStatus === 'saved'
                ? 'Study Module saved to your Pod.'
                : dirty ? 'Save your changes before publishing.' : 'No unsaved changes.'}
          </p>
          `}
          <button type="button" class="questionaire-home-button questionaire-home-button--primary"
            ?disabled=${!this.canSave}
            @click=${() => this.submitCreation(true)}>
            ${this.saveStatus === 'saving' ? 'Saving…' : 'Save and take module'}
            ${this.saveStatus === 'idle' ? html`<icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>` : nothing}
          </button>
        </footer>
      </section>
    `
  }

  private publishModule (module: StudyModuleEntry): void {
    if (this.publishing) return
    this.publishing = true
    this.saveError = ''
    this.dispatchEvent(new CustomEvent<PublishStudyModuleRequest>('questionaire-home-publish-study-module', {
      bubbles: true,
      composed: true,
      detail: {
        module,
        onComplete: error => {
          this.publishing = false
          if (error) this.saveError = userFacingError(error, 'Unable to publish the Study Module.', 'Unable to publish the Study Module.')
        }
      }
    }))
  }

  private openAssignment (module: StudyModuleEntry): void {
    if (this.assigningModuleUri) return
    this.assigningModuleUri = module.resource.uri
    this.dispatchEvent(new CustomEvent<AssignStudyModuleRequest>('questionaire-home-add-study-module-to-tracker', {
      bubbles: true,
      composed: true,
      detail: {
        module,
        onOpened: () => { this.assigningModuleUri = '' }
      }
    }))
  }

  private renderPublishedActions (module: StudyModuleEntry, disabled = false) {
    const assigning = this.assigningModuleUri === module.resource.uri
    return html`
      <button type="button" class="questionaire-home-button" ?disabled=${disabled || Boolean(this.assigningModuleUri)}
        @click=${() => this.openAssignment(module)}>
        ${assigning ? html`<solid-ui-spinner label="Opening assignment"></solid-ui-spinner> Opening…` : 'Assign study task'}
      </button>
      <button type="button" class="questionaire-home-button" ?disabled=${disabled}
        @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-share-study-module', {
          bubbles: true, composed: true, detail: module
        }))}>Manage access</button>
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
          <button type="button" class="questionaire-home-button questionaire-home-button--primary"
            @click=${() => this.takeModule(module)}>
            ${this.creator ? 'Preview module' : 'Take module'} <icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>
          </button>
          ${this.creator ? nothing : html`
            <button type="button" class="questionaire-home-button"
              @click=${() => this.selectModule(module)}>
              <icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3> Browse steps
            </button>
          `}
          ${this.creator ? html`
            <button type="button" class="questionaire-home-button"
              @click=${() => this.beginEdit(module)}>Edit module</button>
            <button type="button" class="questionaire-home-button"
              ?disabled=${this.publishing}
              @click=${() => this.publishModule(module)}>
              ${module.publishedResource ? 'Publish new version' : 'Publish module'}
            </button>
            ${module.publishedResource ? this.renderPublishedActions(module) : nothing}
          ` : nothing}
        </div>
      </article>
    `
  }

  private startModule (module: StudyModuleEntry): void {
    const completedSteps = this.completedStepsFor(module)
    const next = module.steps.find(step => !completedSteps.includes(step.id))
    if (next) this.openStep(module, next)
  }

  private async takeModule (module: StudyModuleEntry): Promise<void> {
    await this.selectModule(module)
  }

  private renderModuleDetail () {
    const module = this.selectedModule
    if (!module) throw new Error('Study Module detail requires a selected module.')
    return html`<questionaire-study-module-browse
      .module=${module}
      .completedSteps=${this.completedStepsFor(module)}
      .creator=${this.creator}
      .stepType=${(step: StudyModuleStep) => this.stepType(step)}
      .onBack=${() => { this.selectedModule = undefined }}
      .onStart=${() => this.startModule(module)}
      .onOpenStep=${(step: StudyModuleStep) => this.openStep(module, step)}
      .onRetakeStep=${(step: StudyModuleStep) => this.openStep(module, step, true)}
      .onCompleteStep=${(step: StudyModuleStep) => {
        void this.recordCompletedStep(module, step).catch(error => {
          this.dispatchEvent(new CustomEvent('questionaire-home-study-module-progress-error', {
            bubbles: true, composed: true, detail: error
          }))
        })
      }}
    ></questionaire-study-module-browse>`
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

  private writingPracticeType (step: StudyModuleStep): 'paragraph' | 'essay' | undefined {
    const resource = this.resources.find(candidate => candidate.uri === step.resource.uri)
      ?? this.resources.find(candidate => {
        try {
          return this.resourceDocumentUri(candidate.uri) === this.resourceDocumentUri(step.resource.uri)
        } catch {
          return false
        }
      })
    if (resource?.kind.includes('paragraph')) return 'paragraph'
    if (resource?.kind.includes('essay')) return 'essay'

    try {
      const pathSegments = decodeURIComponent(new URL(step.resource.uri).pathname)
        .split('/')
        .filter(Boolean)
        .map(segment => segment.trim().toLocaleLowerCase())
      if (pathSegments.includes('paragraph practice') || pathSegments.includes('paragraph')) return 'paragraph'
      if (pathSegments.includes('essay practice') || pathSegments.includes('essays') || pathSegments.includes('essay')) return 'essay'
    } catch {
      // Invalid resource URLs are handled as generic resources below.
    }

    if (!this.store) return undefined
    try {
      const document = sym(this.resourceDocumentUri(step.resource.uri))
      const practiceType = [step.resource, sym(`${document.uri}#this`)]
        .map(subject => this.store?.anyValue(subject, quiz('practiceType'), undefined, document))
        .find(value => value === 'paragraph' || value === 'essay')
      return practiceType === 'paragraph' || practiceType === 'essay' ? practiceType : undefined
    } catch {
      return undefined
    }
  }

  private completedStepsFor (module: StudyModuleEntry, completedSteps = this.progress[module.resource.uri]?.completedSteps ?? []): string[] {
    return completedSteps.filter(stepId => {
      const step = module.steps.find(candidate => candidate.id === stepId)
      return Boolean(step)
    })
  }

  private stepType (step: StudyModuleStep): { label: string, icon: 'book-open' | 'layers-3' | 'file-check-corner' | 'pencil' | 'file-text' } {
    const practiceType = this.writingPracticeType(step)
    if (practiceType) return practiceType === 'essay'
      ? { label: 'Essay', icon: 'pencil' }
      : { label: 'Paragraph', icon: 'pencil' }
    const resource = this.resources.find(candidate => candidate.uri === step.resource.uri)
      ?? this.resources.find(candidate => {
        try {
          return this.resourceDocumentUri(candidate.uri) === this.resourceDocumentUri(step.resource.uri)
        } catch {
          return false
        }
      })
    if (resource?.kind === 'quiz' || this.isQuizStep(step)) return { label: 'Quiz', icon: 'file-check-corner' }
    if (resource?.kind === 'learning-module') return { label: 'Learning module', icon: 'layers-3' }
    if (resource?.kind === 'document') return { label: 'Reading', icon: 'book-open' }
      try {
        const path = decodeURIComponent(new URL(step.resource.uri).pathname).toLocaleLowerCase()
        if (/\.(?:md|txt|pdf)$/.test(path)) return { label: 'Reading', icon: 'book-open' }
        if (path.endsWith('/') || path.endsWith('/index.ttl') || path.endsWith('.ttl')) {
          return { label: 'Quiz', icon: 'file-check-corner' }
        }
      } catch {
        // Invalid resource URLs are handled as generic resources below.
      }
      if (step.completionRule === 'submitted') return { label: 'Quiz', icon: 'file-check-corner' }
    return { label: 'Resource', icon: 'file-text' }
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
