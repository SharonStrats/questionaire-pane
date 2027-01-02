import { html, nothing } from 'lit'
import { customElement, WebComponent } from 'solid-ui'
import { property, state } from 'lit/decorators.js'
import styles from './SentenceWorkshop.styles.css'
import { SentenceWorkshopClient, type SentenceWorkshopResponse } from '../../../service/sentenceWorkshopClient'
import {
  SentenceLinkWorkshopClient,
  type SentenceLinkWorkshopAssistanceLevel,
  type SentenceLinkWorkshopResponse
} from '../../../service/sentenceLinkWorkshopClient'
import type { EssayFeedback } from '../../../service/essayFeedbackClient'
import type { SentenceWorkshopAttempt } from '../../../service/englishPracticePersistence'
import { workshopFeedbackUnavailable } from '../../../service/sentenceWorkshopFeedbackError'

interface SentenceEntry {
  original: string
  revision: string
  assessment?: SentenceWorkshopResponse
  assistanceLevel?: 'identify' | 'hint' | 'example'
  reviewed: boolean
}

export interface SentenceWorkshopCompletedDetail {
  paragraph: string
  selectedIndex: number
  sentences: Array<{
    originalText: string
    revision: string
    position: number
    reviewed: boolean
    assessment?: SentenceWorkshopResponse
  }>
  linkReview?: {
    positions: number[]
    originalText: string
    revision: string
    reviewed: boolean
    assessment?: SentenceLinkWorkshopResponse
  }
}

interface SentenceSegment {
  segment: string
}

interface IntlWithSentenceSegmenter {
  Segmenter?: new (locale?: string, options?: { granularity: 'sentence' }) => {
    segment: (input: string) => Iterable<SentenceSegment>
  }
}

function segmentSentences (paragraph: string): string[] {
  const intl = Intl as typeof Intl & IntlWithSentenceSegmenter
  if (typeof intl.Segmenter === 'function') {
    return Array.from(new intl.Segmenter('en', { granularity: 'sentence' }).segment(paragraph), item => item.segment.trim())
      .filter(Boolean)
  }
  return paragraph.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map(sentence => sentence.trim()).filter(Boolean) ?? []
}

@customElement('questionaire-sentence-workshop')
export default class SentenceWorkshop extends WebComponent {
  static styles = styles

  @property({ type: String })
  accessor endpoint = ''

  @property({ type: String })
  accessor paragraph = ''

  @property({ type: String })
  accessor assignment = ''

  @property({ type: Number })
  accessor grade = 10

  @property({ attribute: false })
  accessor paragraphFeedback: EssayFeedback | undefined

  @property({ attribute: false })
  accessor initialAttempt: SentenceWorkshopAttempt | undefined

  @state()
  private accessor sentences: SentenceEntry[] = []

  @state()
  private accessor selectedIndex = 0

  @state()
  private accessor loading = false

  @state()
  private accessor error = ''

  @state()
  private accessor showLinkWorkshop = false

  @state()
  private accessor linkAssessment: SentenceLinkWorkshopResponse | undefined

  @state()
  private accessor linkRevision = ''

  @state()
  private accessor linkAssistanceLevel: SentenceLinkWorkshopAssistanceLevel | undefined

  @state()
  private accessor linkReviewed = false

  @state()
  private accessor linkRevisionEvaluated = false

  @state()
  private accessor linkSentencePositions: number[] = []

  private saveReviewImmediately = false

  protected willUpdate (changed: Map<PropertyKey, unknown>): void {
    if (changed.has('paragraph')) {
      this.sentences = segmentSentences(this.paragraph).map(original => ({ original, revision: '', reviewed: false }))
      this.selectedIndex = 0
      this.showLinkWorkshop = false
      this.linkAssessment = undefined
      this.linkRevision = ''
      this.linkAssistanceLevel = undefined
      this.linkReviewed = false
      this.linkRevisionEvaluated = false
      this.linkSentencePositions = []
    }
    if (changed.has('initialAttempt') && this.initialAttempt &&
        this.initialAttempt.originalParagraph === this.paragraph) {
      this.sentences = segmentSentences(this.paragraph).map((original, position) => {
        const saved = this.initialAttempt?.sentences.find(sentence => sentence.position === position)
        return {
          original,
          revision: saved?.reviewed && !saved.revision.trim() ? original : saved?.revision ?? '',
          ...(saved?.assessment ? { assessment: saved.assessment } : {}),
          ...(saved?.assessment ? { assistanceLevel: 'identify' as const } : {}),
          reviewed: saved?.reviewed ?? false
        }
      })
      this.selectedIndex = Math.min(
        Math.max(this.initialAttempt.selectedIndex ?? 0, 0),
        Math.max(this.sentences.length - 1, 0)
      )
      this.linkSentencePositions = this.initialAttempt.linkReview?.positions ?? []
      if (this.initialAttempt.linkReview) {
        this.linkAssessment = this.initialAttempt.linkReview.assessment
        this.linkRevision = this.initialAttempt.linkReview.revision
        this.linkReviewed = this.initialAttempt.linkReview.reviewed
        this.linkRevisionEvaluated = this.initialAttempt.linkReview.reviewed
        this.showLinkWorkshop = true
      }
    }
  }

  private get selectedSentence (): SentenceEntry | undefined {
    return this.sentences[this.selectedIndex]
  }

  private async requestAnalysis (assistanceLevel: 'identify' | 'hint' | 'example', revision?: string): Promise<void> {
    const sentence = this.selectedSentence
    if (!sentence || this.loading) return
    if (!this.endpoint) {
      this.error = workshopFeedbackUnavailable
      return
    }
    const sentenceIndex = this.selectedIndex
    this.loading = true
    this.error = ''
    try {
      const score = this.paragraphFeedback?.criterionFeedback
        ?.filter(item => item.score !== undefined)
        .reduce((total, item) => total + (item.score ?? 0), 0)
      const max = this.paragraphFeedback?.criterionFeedback
        ?.filter(item => item.score !== undefined)
        .reduce((total, item) => total + (item.maxScore ?? 5), 0)
      const assessment = await new SentenceWorkshopClient({ endpoint: this.endpoint }).assess({
        paragraph: this.paragraph,
        assignment: this.assignment,
        grade: this.grade,
        paragraphAssessment: this.paragraphFeedback
          ? {
              ...(score !== undefined && max ? { score: Math.round(score / max * 100) } : {}),
              feedback: this.paragraphFeedback.overallFeedback
            }
          : undefined,
        sentence: sentence.original,
        sentenceIndex,
        sentenceCount: this.sentences.length,
        assistanceLevel,
        ...(revision !== undefined ? { revision } : {})
      })
      this.sentences = this.sentences.map((entry, index) => index === sentenceIndex
        ? {
            ...entry,
            assessment,
            assistanceLevel,
            revision: revision ?? entry.revision,
            reviewed: Boolean(assessment.revisionReady || entry.reviewed)
          }
        : entry)
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to analyse this sentence.'
    } finally {
      this.loading = false
    }
  }

  private updateRevision (value: string): void {
    this.sentences = this.sentences.map((entry, index) =>
      index === this.selectedIndex ? { ...entry, revision: value } : entry)
  }

  private markSentenceReviewed (): void {
    this.saveReviewImmediately = true
    this.sentences = this.sentences.map((entry, index) => index === this.selectedIndex
      ? { ...entry, revision: entry.revision.trim() ? entry.revision : entry.original, reviewed: true }
      : entry)
  }

  private get reviewedSentences (): SentenceEntry[] {
    return this.sentences.filter(sentence => sentence.reviewed)
  }

  private get linkSentences (): SentenceEntry[] {
    return this.sentences.filter((_sentence, position) => this.linkSentencePositions.includes(position))
  }

  private paragraphAssessment (): { score?: number, feedback?: string } | undefined {
    if (!this.paragraphFeedback) return undefined
    const scored = this.paragraphFeedback.criterionFeedback?.filter(item => item.score !== undefined) ?? []
    const score = scored.reduce((total, item) => total + (item.score ?? 0), 0)
    const max = scored.reduce((total, item) => total + (item.maxScore ?? 5), 0)
    return {
      ...(score !== undefined && max ? { score: Math.round(score / max * 100) } : {}),
      feedback: this.paragraphFeedback.overallFeedback
    }
  }

  private openLinkWorkshop (): void {
    if (this.reviewedSentences.length < 2) {
      this.error = 'Review at least two sentences before checking how they link together.'
      return
    }
    this.showLinkWorkshop = true
    this.linkSentencePositions = this.sentences
      .map((_sentence, position) => position)
      .filter(position => this.sentences[position]?.reviewed)
    this.linkRevision = this.linkSentences
      .map(sentence => sentence.revision.trim() || sentence.original)
      .join(' ')
    this.linkReviewed = false
    this.linkRevisionEvaluated = false
    void this.requestLinkAnalysis('identify')
  }

  private async requestLinkAnalysis (
    assistanceLevel: SentenceLinkWorkshopAssistanceLevel,
    revision?: string
  ): Promise<void> {
    if (this.linkSentences.length < 2 || this.loading) return
    if (!this.endpoint) {
      this.error = workshopFeedbackUnavailable
      return
    }
    this.loading = true
    this.error = ''
    try {
      const response = await new SentenceLinkWorkshopClient({ endpoint: this.endpoint }).assess({
        paragraph: this.paragraph,
        assignment: this.assignment,
        grade: this.grade,
        paragraphAssessment: this.paragraphAssessment(),
        reviewedSentences: this.linkSentences.map((sentence, index) => ({
          position: this.linkSentencePositions[index],
          text: sentence.revision.trim() || sentence.original
        })),
        assistanceLevel,
        ...(revision !== undefined ? { revision } : {})
      })
      this.linkAssessment = response
      this.linkAssistanceLevel = assistanceLevel
      if (revision !== undefined) this.linkRevision = revision
      this.linkRevisionEvaluated = revision !== undefined
      this.linkReviewed = Boolean(response.revisionReady || this.linkReviewed)
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to analyse the sentence links.'
    } finally {
      this.loading = false
    }
  }

  private updateLinkRevision (value: string): void {
    this.linkRevision = value
    this.linkReviewed = false
    this.linkRevisionEvaluated = false
  }

  private get hasCompletedLinkReview (): boolean {
    return this.linkReviewed || this.linkRevisionEvaluated || Boolean(this.linkAssessment?.revisionReady)
  }

  private assembledParagraph (): string {
    if (!this.hasCompletedLinkReview || !this.linkRevision.trim()) {
      return this.sentences.map(sentence => sentence.revision.trim() || sentence.original).join(' ')
    }
    const reviewed = new Set(this.linkSentences)
    let inserted = false
    return this.sentences
      .map(sentence => {
        if (!reviewed.has(sentence)) return sentence.revision.trim() || sentence.original
        if (inserted) return ''
        inserted = true
        return this.linkRevision.trim()
      })
      .filter(Boolean)
      .join(' ')
  }

  private finishWorkshop (): void {
    if (!this.sentences.length || this.sentences.some(sentence => !sentence.reviewed)) {
      this.error = 'Review and revise each sentence before putting your paragraph back together.'
      return
    }
    if (this.showLinkWorkshop && !this.hasCompletedLinkReview) {
      this.error = 'Finish reviewing the sentence links before putting your paragraph back together.'
      return
    }
    this.emitProgress('questionaire-sentence-workshop-completed')
  }

  protected updated (changed: Map<PropertyKey, unknown>): void {
    if (changed.has('paragraph') || changed.has('initialAttempt') || !this.sentences.length) return
    if (['sentences', 'selectedIndex', 'showLinkWorkshop', 'linkAssessment', 'linkRevision',
      'linkReviewed', 'linkRevisionEvaluated'].some(key => changed.has(key))) {
      const event = this.saveReviewImmediately
        ? 'questionaire-sentence-workshop-reviewed'
        : 'questionaire-sentence-workshop-progress'
      this.saveReviewImmediately = false
      this.emitProgress(event)
    }
  }

  private emitProgress (type: 'questionaire-sentence-workshop-completed' | 'questionaire-sentence-workshop-progress' |
    'questionaire-sentence-workshop-reviewed'): void {
    this.dispatchEvent(new CustomEvent(type, {
      bubbles: true,
      composed: true,
      detail: {
        paragraph: this.assembledParagraph(),
        selectedIndex: this.selectedIndex,
        sentences: this.sentences.map((sentence, position) => ({
          originalText: sentence.original,
          revision: sentence.revision,
          position,
          reviewed: sentence.reviewed,
          ...(sentence.assessment ? { assessment: sentence.assessment } : {})
        })),
        ...(this.showLinkWorkshop
          ? {
              linkReview: {
                positions: [...this.linkSentencePositions],
                originalText: this.linkSentences
                  .map(sentence => sentence.revision.trim() || sentence.original)
                  .join(' '),
                revision: this.linkRevision,
                reviewed: this.hasCompletedLinkReview,
                ...(this.linkAssessment ? { assessment: this.linkAssessment } : {})
              }
            }
          : {})
      } satisfies SentenceWorkshopCompletedDetail
    }))
  }

  private renderLinkWorkshop () {
    return html`
      <section class="sentence-workshop-link-card" aria-labelledby="sentence-link-heading">
        <div class="sentence-workshop-link-header">
          <div>
            <p>LINK THE SENTENCES</p>
            <h2 id="sentence-link-heading">How do these sentences work together?</h2>
          </div>
          <button type="button" @click=${() => { this.showLinkWorkshop = false }}>Close</button>
        </div>
        <div class="sentence-workshop-reviewed-sequence">
          ${this.linkSentences.map((sentence, index) => html`
            <article>
              <span>Sentence ${index + 1}</span>
              <p>${sentence.revision.trim() || sentence.original}</p>
            </article>
          `)}
        </div>
        ${this.linkAssessment ? html`
          <p class="sentence-workshop-link-feedback">${this.linkAssessment.overallFeedback}</p>
          <p><strong>Focus:</strong> ${this.linkAssessment.focus}</p>
          <div class="sentence-workshop-actions">
            <button type="button" @click=${() => { void this.requestLinkAnalysis('hint') }} ?disabled=${this.loading}>Give me a linking hint</button>
            <button type="button" @click=${() => { void this.requestLinkAnalysis('example') }} ?disabled=${this.loading}>Show a linking example</button>
          </div>
          <label>
            <strong>Rewrite the sequence so the ideas flow together</strong>
            <textarea .value=${this.linkRevision}
              placeholder="Rewrite the reviewed sentences so the connection between ideas is clear…"
              @input=${(event: Event) => this.updateLinkRevision((event.target as HTMLTextAreaElement).value)}></textarea>
          </label>
          ${this.linkAssistanceLevel === 'hint'
            ? html`<p class="sentence-workshop-guidance"><strong>Hint:</strong> ${this.linkAssessment.hint}</p>`
            : nothing}
          ${this.linkAssistanceLevel === 'example'
            ? html`<p class="sentence-workshop-guidance"><strong>Example revision:</strong> ${this.linkAssessment.exampleRevision}</p>`
            : nothing}
          ${this.linkAssistanceLevel === 'identify' && this.linkRevision.trim() && this.linkAssessment.revisionFeedback
            ? html`<p class="sentence-workshop-guidance">${this.linkAssessment.revisionFeedback}</p>`
            : nothing}
          <div class="sentence-workshop-footer">
            <button class="primary" type="button" ?disabled=${this.loading || !this.linkRevision.trim()}
              @click=${() => { void this.requestLinkAnalysis('identify', this.linkRevision) }}>
              ${this.loading ? 'Evaluating…' : 'Evaluate the links'}
            </button>
            <button type="button" ?disabled=${this.loading || !this.linkRevision.trim()}
              @click=${() => { this.linkReviewed = true }}>
              Mark links as reviewed
            </button>
          </div>
        ` : this.loading ? html`<p role="status">Loading the link review…</p>`
          : html`<button type="button" @click=${() => { void this.requestLinkAnalysis('identify') }}>Analyze the links</button>`}
      </section>
    `
  }

  render () {
    const sentence = this.selectedSentence
    if (!sentence) return html`<p>No sentences were found in this paragraph.</p>`
    const assessment = sentence.assessment
    return html`
      <main class="sentence-workshop" aria-labelledby="sentence-workshop-heading">
        <header class="sentence-workshop-header">
          <span>ENGLISH PRACTICE</span>
          <h1 id="sentence-workshop-heading">Sentence Workshop</h1>
          <p>Improve your writing, one sentence at a time.</p>
        </header>
        <div class="sentence-workshop-layout">
          <aside class="sentence-workshop-sidebar" aria-label="Your sentences">
            <h2>Your sentences</h2>
            <p>${this.sentences.filter(item => item.reviewed).length} of ${this.sentences.length} reviewed</p>
            <ol>
              ${this.sentences.map((entry, index) => html`
                <li>
                  <button type="button" aria-current=${String(index === this.selectedIndex)}
                    @click=${() => { this.selectedIndex = index }}>
                    Sentence ${index + 1}${entry.reviewed ? ' ✓' : ' ›'}
                  </button>
                </li>
              `)}
            </ol>
            <button type="button" ?disabled=${this.reviewedSentences.length < 2 || this.loading}
              @click=${this.openLinkWorkshop}>
              ${this.showLinkWorkshop ? 'Reviewing sentence links' : 'Review sentence links'}
            </button>
            <button type="button" @click=${this.finishWorkshop}>Put paragraph together</button>
          </aside>
          <section class="sentence-workshop-card" aria-labelledby="sentence-heading">
            <p>SENTENCE ${this.selectedIndex + 1} OF ${this.sentences.length}</p>
            <h2 id="sentence-heading">Things to check</h2>
            <div class="sentence-workshop-original">${sentence.original}</div>
            <div class="sentence-workshop-error" role="alert">${this.error || nothing}</div>
            ${assessment ? html`
              <div class="sentence-workshop-dimensions">
                ${assessment.dimensions.map(dimension => html`
                  <article class="sentence-workshop-dimension sentence-workshop-dimension--${dimension.status}">
                    <strong>${dimension.criterion}</strong>
                    <span>${dimension.summary}</span>
                  </article>
                `)}
              </div>
              <section class="sentence-workshop-card">
                <h3>${assessment.primaryIssue}</h3>
                ${assessment.dimensions.filter(item => item.status !== 'clear').map(item => html`
                  <p><strong>${item.criterion}:</strong> ${item.explanation}</p>
                `)}
                <div class="sentence-workshop-actions">
                  <button type="button" @click=${() => { void this.requestAnalysis('hint') }} ?disabled=${this.loading}>Give me a hint</button>
                  <button type="button" @click=${() => { void this.requestAnalysis('example') }} ?disabled=${this.loading}>Show an example</button>
                </div>
              </section>
              <label>
                <strong>Your turn</strong>
                <textarea .value=${sentence.revision} placeholder="Rewrite the sentence in your own words…"
                  @input=${(event: Event) => this.updateRevision((event.target as HTMLTextAreaElement).value)}></textarea>
              </label>
              ${sentence.assistanceLevel === 'hint'
                ? html`<p class="sentence-workshop-guidance"><strong>Hint:</strong> ${assessment.hint}</p>`
                : nothing}
              ${sentence.assistanceLevel === 'example'
                ? html`<p class="sentence-workshop-guidance"><strong>Example revision:</strong> ${assessment.exampleRevision}</p>`
                : nothing}
              ${sentence.assistanceLevel === 'identify' && sentence.revision.trim() && assessment.revisionFeedback
                ? html`<p class="sentence-workshop-guidance">${assessment.revisionFeedback}</p>`
                : nothing}
              <div class="sentence-workshop-footer">
                <button class="primary" type="button" ?disabled=${this.loading || !sentence.revision.trim()}
                  @click=${() => { void this.requestAnalysis('identify', sentence.revision) }}>
                  ${this.loading ? 'Evaluating…' : 'Evaluate my revision'}
                </button>
                <button type="button" ?disabled=${this.loading} @click=${this.markSentenceReviewed}>Mark as reviewed</button>
              </div>
            ` : html`
              <div class="sentence-workshop-actions">
                <button class="primary" type="button" @click=${() => { void this.requestAnalysis('identify') }} ?disabled=${this.loading}>
                  ${this.loading ? 'Analysing…' : 'Analyse this sentence'}
                </button>
              </div>
            `}
            ${this.showLinkWorkshop ? this.renderLinkWorkshop() : nothing}
          </section>
        </div>
      </main>
    `
  }
}
