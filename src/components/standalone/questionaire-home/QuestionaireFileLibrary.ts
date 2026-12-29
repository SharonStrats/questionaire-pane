import { html, nothing } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import type { QuestionnaireEntry } from '../../../standalone/library'
import cardFolderIcon from '../../../assets/questionnaire-home/card-folder.svg'
import workspaceIcon from '../../../assets/questionnaire-home/workspace.svg'
import infoIcon from '../../../assets/questionnaire-home/info.svg'
import discoverPublicIcon from '../../../assets/questionnaire-home/discover-public.svg'
import discoverPrivateIcon from '../../../assets/questionnaire-home/discover-private.svg'
import discoverPublicActiveIcon from '../../../assets/questionnaire-home/discover-public-active.svg'
import discoverPrivateMutedIcon from '../../../assets/questionnaire-home/discover-private-muted.svg'

import 'solid-ui/components/button'
import '~icons/lucide/file-check-corner'
import '~icons/lucide/square-pen'

@customElement('questionaire-file-library')
export default class QuestionaireFileLibrary extends WebComponent {
  @property({ attribute: false })
  accessor entries: QuestionnaireEntry[] = []

  @property({ attribute: false })
  accessor quizAverages: Record<string, number> = {}

  protected createRenderRoot (): HTMLElement {
    return this
  }

  private dispatchAction (name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }))
  }

  private folderLabel (entry: QuestionnaireEntry): string {
    const segments = new URL(entry.subject.uri).pathname.split('/').filter(Boolean).map(segment => decodeURIComponent(segment))
    const index = segments.findIndex(segment => segment.toLocaleLowerCase() === 'questionnaires')
    const publishedIndex = segments.findIndex(segment => segment.toLocaleLowerCase() === 'published')
    if (index >= 0 && publishedIndex > index + 1) return segments.slice(index + 1, publishedIndex - 1).join(' / ') || 'Questionnaires'
    const resourceFolderEnd = Math.max(0, segments.length - 2)
    const folderSegments = index >= 0
      ? segments.slice(index + 1, resourceFolderEnd)
      : segments.slice(Math.max(0, resourceFolderEnd - 2), resourceFolderEnd)
    return folderSegments.join(' / ') || 'Questionnaires'
  }

  private groupedEntries (): Array<[string, QuestionnaireEntry[]]> {
    const groups = new Map<string, QuestionnaireEntry[]>()
    this.entries.forEach(entry => {
      const folder = this.folderLabel(entry)
      groups.set(folder, [...(groups.get(folder) ?? []), entry])
    })
    return [...groups.entries()]
  }

  private renderCard (entry: QuestionnaireEntry) {
    const kind = entry.kind
    const kindLabel = kind === 'learning-module' ? 'learning module' : kind
    const discoveryButton = (scope: 'public' | 'private', indexed: boolean) => {
      const icon = scope === 'public'
        ? (indexed ? discoverPublicActiveIcon : discoverPublicIcon)
        : (indexed ? discoverPrivateIcon : discoverPrivateMutedIcon)
      return html`
        <button class="questionaire-home-discovery ${indexed ? 'questionaire-home-discovery--active' : ''}" type="button"
          @click=${() => this.dispatchAction('questionaire-home-add-index', { subject: entry.subject, kind: scope })}>
          <img src=${icon} alt="" aria-hidden="true">
          ${scope === 'public' ? 'Discover publicly' : 'Discover privately'}
        </button>
      `
    }
    return html`
      <article class="questionaire-home-card">
        ${this.quizAverages[entry.subject.uri] !== undefined
          ? html`<span class="questionaire-home-average questionaire-home-average--plain">AVG ${this.quizAverages[entry.subject.uri]}%</span>` : nothing}
        <div class="questionaire-home-card-heading">
          <div class="questionaire-home-card-icon">
            ${kind === 'quiz' ? html`<icon-lucide-file-check-corner aria-hidden="true"></icon-lucide-file-check-corner>` : html`<img src=${workspaceIcon} alt="" aria-hidden="true">`}
          </div>
          <div class="questionaire-home-card-copy">
            <button class="questionaire-home-card-title" type="button" @click=${() => this.dispatchAction('questionaire-home-open', entry.subject)}>${entry.title}</button>
            <span class="questionaire-home-kind questionaire-home-kind--${kind}">${kindLabel}</span>
            <p class="questionaire-home-card-description">${entry.description || 'A questionnaire ready to share and respond to.'}</p>
          </div>
          <solid-ui-button class="questionaire-home-edit" variant="ghost" aria-label="Edit questionnaire"
            @click=${() => this.dispatchAction('questionaire-home-open', entry.subject)}>
            <icon-lucide-square-pen slot="icon"></icon-lucide-square-pen>
          </solid-ui-button>
        </div>
        <div class="questionaire-home-card-meta"><span>${entry.questionCount} questions</span><span>Updated recently</span></div>
        <div class="questionaire-home-card-actions">
          ${discoveryButton('public', entry.indexes.public)}
          ${discoveryButton('private', entry.indexes.private)}
        </div>
      </article>
    `
  }

  render () {
    return html`
      <section class="questionaire-home-files" aria-labelledby="questionnaire-files">
        <div class="questionaire-home-section-heading">
          <div><h2 id="questionnaire-files">Questionnaire files <span>${this.groupedEntries().length}</span></h2>
            <p>Your editable working copies. Open one to change its questions or publish a new version.</p></div>
          <img src=${infoIcon} alt="" aria-hidden="true">
        </div>
        <div class="questionaire-home-file-grid">
          ${this.groupedEntries().map(([folder, entries]) => html`
            <div class="questionaire-home-file-group">
              <div class="questionaire-home-file-group-heading"><img src=${cardFolderIcon} alt="" aria-hidden="true">
                <span>${folder}</span><small>${entries.length} item${entries.length === 1 ? '' : 's'}</small></div>
              <div class="questionaire-home-file-group-cards">${entries.map(entry => this.renderCard(entry))}</div>
            </div>
          `)}
        </div>
      </section>
    `
  }
}
