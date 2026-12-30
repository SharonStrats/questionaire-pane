import { html, nothing } from 'lit'
import { customElement, WebComponent } from 'solid-ui'
import { property, state } from 'lit/decorators.js'
import styles from './SentenceWorkshop.styles.css'
import { SentenceWorkshopClient, type SentenceWorkshopResponse } from '../../../service/sentenceWorkshopClient'
import type { EssayFeedback } from '../../../service/essayFeedbackClient'

interface SentenceEntry {
  original: string
  revision: string
  assessment?: SentenceWorkshopResponse
  reviewed: boolean
}

export interface SentenceWorkshopCompletedDetail {
  paragraph: string
  sentences: Array<{
    originalText: string
    revision: string
    position: number
    reviewed: boolean
    assessment?: SentenceWorkshopResponse
  }>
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

  @state()
  private accessor sentences: SentenceEntry[] = []

  @state()
  private accessor selectedIndex = 0

  @state()
  private accessor loading = false

  @state()
  private accessor error = ''

  protected willUpdate (changed: Map<PropertyKey, unknown>): void {
    if (changed.has('paragraph')) {
      this.sentences = segmentSentences(this.paragraph).map(original => ({ original, revision: '', reviewed: false }))
      this.selectedIndex = 0
    }
  }

  private get selectedSentence (): SentenceEntry | undefined {
    return this.sentences[this.selectedIndex]
  }

  private async requestAnalysis (assistanceLevel: 'identify' | 'hint' | 'example', revision?: string): Promise<void> {
    const sentence = this.selectedSentence
    if (!sentence || !this.endpoint) return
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
        sentenceIndex: this.selectedIndex,
        sentenceCount: this.sentences.length,
        assistanceLevel,
        ...(revision !== undefined ? { revision } : {})
      })
      this.sentences = this.sentences.map((entry, index) => index === this.selectedIndex
        ? { ...entry, assessment, revision: revision ?? entry.revision, reviewed: Boolean(assessment.revisionReady || entry.reviewed) }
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

  private finishWorkshop (): void {
    if (!this.sentences.length || this.sentences.some(sentence => !sentence.reviewed)) {
      this.error = 'Review and revise each sentence before putting your paragraph back together.'
      return
    }
    this.dispatchEvent(new CustomEvent('questionaire-sentence-workshop-completed', {
      bubbles: true,
      composed: true,
      detail: {
        paragraph: this.sentences.map(sentence => sentence.revision.trim() || sentence.original).join(' '),
        sentences: this.sentences.map((sentence, position) => ({
          originalText: sentence.original,
          revision: sentence.revision.trim() || sentence.original,
          position,
          reviewed: sentence.reviewed,
          ...(sentence.assessment ? { assessment: sentence.assessment } : {})
        }))
      } satisfies SentenceWorkshopCompletedDetail
    }))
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
            <button type="button" @click=${this.finishWorkshop}>Put paragraph together</button>
          </aside>
          <section class="sentence-workshop-card" aria-labelledby="sentence-heading">
            <p>SENTENCE ${this.selectedIndex + 1} OF ${this.sentences.length}</p>
            <h2 id="sentence-heading">Things to check</h2>
            <div class="sentence-workshop-original">${sentence.original}</div>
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
              ${assessment.revisionFeedback ? html`<p>${assessment.revisionFeedback}</p>` : nothing}
              <div class="sentence-workshop-footer">
                <button class="primary" type="button" ?disabled=${this.loading || !sentence.revision.trim()}
                  @click=${() => { void this.requestAnalysis('identify', sentence.revision) }}>
                  ${this.loading ? 'Evaluating…' : 'Evaluate my revision'}
                </button>
                <button type="button" ?disabled=${this.loading} @click=${() => {
                  this.sentences = this.sentences.map((entry, index) => index === this.selectedIndex
                    ? { ...entry, reviewed: true } : entry)
                }}>Mark as reviewed</button>
              </div>
            ` : html`
              <div class="sentence-workshop-actions">
                <button class="primary" type="button" @click=${() => { void this.requestAnalysis('identify') }} ?disabled=${this.loading}>
                  ${this.loading ? 'Analysing…' : 'Analyse this sentence'}
                </button>
              </div>
            `}
            ${this.error ? html`<p class="sentence-workshop-error" role="alert">${this.error}</p>` : nothing}
          </section>
        </div>
      </main>
    `
  }
}
