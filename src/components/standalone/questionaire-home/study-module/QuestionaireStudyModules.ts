import { html, nothing } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { LiveStore } from 'rdflib'
import { sym, Namespace } from 'rdflib'
import type { QuestionnaireEntry } from '../../../../standalone/library'
import { loadResource } from '../../../../standalone/library'
import type { StudyModuleEntry } from '../../../../service/studyModulePersistence'
import type { WritingPracticeEntry } from '../../../../service/englishPracticePersistence'
import type { WorkspaceDocument } from '../../../../service/workspaceDocuments'
import { isHttpUrl } from '../../../../standalone/url'

import '~icons/lucide/layers-3'
import '~icons/lucide/plus'
import '~icons/lucide/arrow-right'
import '~icons/lucide/calendar-plus'
import '~icons/lucide/printer'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import 'solid-ui/components/spinner'

const dct = Namespace('http://purl.org/dc/terms/')
const schema = Namespace('https://schema.org/')
const rdfs = Namespace('http://www.w3.org/2000/01/rdf-schema#')
const quiz = Namespace('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#')

interface ResourceOption {
  uri: string
  title: string
  kind: string
}

@customElement('questionaire-study-modules')
export default class QuestionaireStudyModules extends WebComponent {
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
      title: step.title,
      kind: step.completionRule === 'submitted' ? 'practice' : 'document'
    }))
    this.pendingResource = undefined
    this.resourceInput = ''
    this.initialDescription = module.description
    this.saveStatus = 'idle'
  }

  @state()
  private accessor resourceInput = ''

  @state()
  private accessor initialTitle = ''

  @state()
  private accessor initialDescription = ''

  @state()
  private accessor pendingResource: ResourceOption | undefined

  @state()
  private accessor selectedResources: ResourceOption[] = []

  @state()
  private accessor selectedModule: StudyModuleEntry | undefined

  @state()
  private accessor saveStatus: 'idle' | 'saving' | 'saved' | 'error' = 'idle'

  @state()
  private accessor addingStep = false

  @state()
  private accessor stepError = ''

  protected createRenderRoot (): HTMLElement {
    return this
  }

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
    if (!resource || this.selectedResources.some(item => item.uri === resource.uri)) return
    this.addingStep = true
    this.stepError = ''
    try {
      let title = resource.title
      const knownEntry = this.entries.find(entry => entry.subject.doc().uri === resource.uri || entry.subject.uri === resource.uri)
      if (knownEntry) {
        title = knownEntry.title
      } else if (this.store?.fetcher && title === resource.uri) {
        const pathParts = new URL(resource.uri).pathname.split('/').filter(Boolean)
        const pathTitle = decodeURIComponent(pathParts[pathParts.length - 1] ?? '').trim()
        if (pathTitle) title = pathTitle
        const document = sym(resource.uri.endsWith('/') ? `${resource.uri}index.ttl` : resource.uri)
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

  private removeStep (uri: string): void {
    this.selectedResources = this.selectedResources.filter(resource => resource.uri !== uri)
  }

  private submitCreation (): void {
    const title = this.querySelector<HTMLInputElement>('input[data-module-title]')?.value.trim() ?? ''
    const description = this.querySelector<HTMLTextAreaElement>('textarea[data-module-description]')?.value.trim() ?? ''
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
          completionRule: resource.kind.includes('practice') ? 'submitted' : 'opened'
        }))
      }
    }))
  }

  private renderBuilder () {
    const availableResources = this.resources.filter(resource =>
      !this.selectedResources.some(selected => selected.uri === resource.uri)
    )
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
            <input data-module-require-order type="checkbox" checked>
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
            <button type="button" class="questionaire-home-button" ?disabled=${!this.pendingResource || this.addingStep} @click=${() => { void this.addStep() }}>
              <icon-lucide-plus aria-hidden="true"></icon-lucide-plus> Add step
            </button>
          </div>
          ${this.stepError ? html`<p class="questionaire-study-module-step-error" role="alert">${this.stepError}</p>` : nothing}
          <ol>
            ${this.selectedResources.map((resource, index) => html`
              <li>
                <strong>Step ${index + 1}</strong> · ${resource.title}
                <button type="button" @click=${() => this.removeStep(resource.uri)}>Remove</button>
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
    return html`
      <article class="questionaire-study-module-card">
        <span class="questionaire-study-module-icon"><icon-lucide-layers-3 aria-hidden="true"></icon-lucide-layers-3></span>
        <span class="questionaire-study-module-status">${module.status}</span>
        <h2>${module.title}</h2>
        <p>${module.description || 'Add a description to tell learners what they will do.'}</p>
        <strong>${module.steps.length} ${module.steps.length === 1 ? 'step' : 'steps'}</strong>
        <div class="questionaire-study-module-card-actions">
          ${this.creator ? html`
            <button type="button" class="questionaire-home-button" aria-label=${`Add ${module.title} to tracker`}
              @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-add-study-module-to-tracker', {
                bubbles: true,
                composed: true,
                detail: module
              }))}>
              <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
            </button>
          ` : nothing}
          <button type="button" class="questionaire-home-button" aria-label=${`Print ${module.title}`}
            title="Print study module"
            @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-print-content', {
              bubbles: true,
              composed: true,
              detail: {
                title: module.title,
                content: `${module.description}\n\nLearning steps:\n${module.steps.map((step, index) => `${index + 1}. ${step.title}`).join('\n')}`
              }
            }))}>
            <icon-lucide-printer aria-hidden="true"></icon-lucide-printer>
          </button>
          <button type="button" class="questionaire-home-button questionaire-home-button--primary"
            @click=${() => { this.creator ? this.beginEdit(module) : this.selectedModule = module }}>
            ${this.creator ? 'Edit module' : 'Start module'} <icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right>
          </button>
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
        <h2>Learning steps</h2>
        <ol>
          ${module.steps.map((step, index) => html`
            <li>
              <span><strong>${index + 1}</strong> ${step.title}</span>
              ${this.creator
                ? html`<span>${step.completionRule === 'opened' ? 'Open to complete' : 'Submit to complete'}</span>`
                : html`<button type="button" class="questionaire-home-button questionaire-home-button--primary"
                    @click=${() => this.dispatchEvent(new CustomEvent('questionaire-home-open', {
                      bubbles: true,
                      composed: true,
                      detail: step.resource
                    }))}>
                    ${step.completionRule === 'opened' ? 'Open step' : 'Start step'}
                  </button>`}
            </li>
          `)}
        </ol>
      </section>
    `
  }

  render () {
    if (this.selectedModule) return this.renderModuleDetail()
    if (this.creating) return this.renderBuilder()
    return html`
      <section class="questionaire-study-modules ${this.showHero ? '' : 'questionaire-study-modules--library-only'}">
        ${this.showHero ? html`
          <div class="questionaire-study-modules-hero">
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
        ` : html`<div class="questionaire-home-section-heading"><div><h2>Study Modules</h2><p>Learning paths you have created for learners.</p></div></div>`}
        ${this.showHero ? html`<h2>Module library</h2>` : nothing}
        <div class="questionaire-study-module-list">
          ${this.loading ? html`
            <p role="status" class="questionaire-home-status questionaire-home-loading">
              <solid-ui-spinner label="Loading your Study Modules"></solid-ui-spinner>
              <span>Loading your Study Modules…</span>
            </p>
          ` : this.modules.length ? this.modules.map(module => this.renderCard(module)) : html`
            <p>${this.creator ? 'Create your first Study Module.' : 'Assigned Study Modules will appear here.'}</p>
          `}
        </div>
      </section>
    `
  }
}
