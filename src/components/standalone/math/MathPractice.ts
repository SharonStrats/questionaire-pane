import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { sym, type LiveStore, type NamedNode } from 'rdflib'
import styles from './MathPractice.styles.css'
import { loadDivisionPractice, loadFurtherPractice, saveDivisionPracticeAttempt, saveFurtherPracticeAttempt, savePracticeSummary, type PracticeSummary } from './furtherPracticePersistence'
import { selectRound, type MultiplicationFact, type TimesTablesAttempt } from './timesTables'
import { selectFractionRound, type FractionCategory, type FractionExample, type FractionOperation } from './fractions'
import { selectDivisionRound, type DivisionAttempt, type DivisionDifficulty, type DivisionProblem } from './division'
import { updatePokemonProgress } from '../../../service/pokemonProgress'
import { showPokemonLevelUp } from '../pokemon-level-up/PokemonLevelUpDialog'

import 'solid-ui/components/button'
import '~icons/lucide/calculator'
import './TimesTablesSettings'
import './TimesTablesRound'
import './FractionsSettings'
import './FractionsRound'
import './DivisionSettings'
import './DivisionRound'
import './MathPrintControls'
import './MathPlannerButton'
import type { MathWorksheetData } from './MathWorksheet'

@customElement('questionaire-math')
export default class MathPractice extends LitElement {
  static styles = styles

  @property({ attribute: false })
  accessor store: LiveStore | null = null

  @property({ attribute: false })
  accessor workspaceUrl = ''

  @property({ attribute: false })
  accessor user: NamedNode | null = null

  @property({ attribute: false })
  accessor activityResource: NamedNode | null = null

  @property({ type: Number })
  accessor initialQuestionCount = 10

  @property({ attribute: false })
  accessor initialTables: readonly number[] = []

  @property({ type: String })
  accessor initialModule: 'multiplication' | 'fractions' | 'division' | '' = ''

  @state()
  private accessor screen: 'math' | 'settings' | 'round' | 'fractions-settings' | 'fractions-round' | 'division-settings' | 'division-round' = 'math'

  @state()
  private accessor tables: readonly number[] = []

  @state()
  private accessor questions: readonly MultiplicationFact[] = []

  @state()
  private accessor fractionQuestions: readonly FractionExample[] = []

  @state()
  private accessor fractionOperation: FractionOperation | 'both' = 'both'

  @state()
  private accessor fractionCategory: FractionCategory = 'mixed-denominators'

  @state()
  private accessor divisionDifficulty: DivisionDifficulty = 'two-by-one'

  @state()
  private accessor divisionQuestions: readonly DivisionProblem[] = []

  @state()
  private accessor savedDivision: readonly DivisionProblem[] = []

  @state()
  private accessor loadingDivision = false

  @state()
  private accessor divisionReadError = ''

  @state()
  private accessor replay = false

  @state()
  private accessor savedFacts: readonly MultiplicationFact[] = []

  @state()
  private accessor loadingSaved = false

  @state()
  private accessor pendingWrites = 0

  @state()
  private accessor readError = ''

  @state()
  private accessor saveError = ''

  private storageRevision = 0
  private readRevision = 0

  protected firstUpdated (): void {
    if (this.initialTables.length) this.tables = [...this.initialTables]
    if (this.initialModule === 'multiplication') this.screen = 'settings'
    if (this.initialModule === 'fractions') this.screen = 'fractions-settings'
    if (this.initialModule === 'division') {
      this.screen = 'division-settings'
      void this.reloadDivision()
    }
  }

  private async reloadSaved (): Promise<void> {
    const { store, workspaceUrl, storageRevision } = this
    if (!store || !workspaceUrl || this.pendingWrites) return
    const revision = ++this.readRevision
    const isCurrent = () => this.storageRevision === storageRevision && this.readRevision === revision
    this.loadingSaved = true
    this.readError = ''
    try {
      const facts = await loadFurtherPractice(store, workspaceUrl)
      if (isCurrent()) this.savedFacts = facts
    } catch (error) {
      if (isCurrent()) {
        this.savedFacts = []
        this.readError = error instanceof Error ? error.message : String(error)
      }
    } finally {
      if (isCurrent()) this.loadingSaved = false
    }
  }

  private async saveAttempt (event: CustomEvent<TimesTablesAttempt>): Promise<void> {
    const { store, workspaceUrl, storageRevision } = this
    if (!store || !workspaceUrl) return
    this.pendingWrites += 1
    try {
      await saveFurtherPracticeAttempt(store, workspaceUrl, event.detail)
    } catch (error) {
      if (this.storageRevision === storageRevision) this.saveError = error instanceof Error ? error.message : String(error)
    } finally {
      if (this.storageRevision === storageRevision) {
        this.pendingWrites -= 1
        if (this.isConnected && this.screen === 'settings') void this.reloadSaved()
      }
    }
  }

  private async saveSummary (event: CustomEvent<PracticeSummary>): Promise<void> {
    const { store, workspaceUrl, storageRevision } = this
    if (!store || !workspaceUrl) return
    this.pendingWrites += 1
    try {
      const completedAt = new Date()
      await savePracticeSummary(store, workspaceUrl, { ...event.detail, completedAt })
      if (this.user) {
        const activity = encodeURIComponent(event.detail.activityType)
        const attempt = sym(`https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#math-${activity}-${completedAt.toISOString()}`)
        const progress = await updatePokemonProgress(
          store,
          event.detail.score,
          attempt,
          sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#MathPractice'),
          this.user,
          event.detail.outOf
        )
        this.dispatchEvent(new CustomEvent('pokemon-progress-changed', {
          detail: progress, bubbles: true, composed: true
        }))
        await showPokemonLevelUp(store, this.user, progress)
      }
      if (this.activityResource) {
        this.dispatchEvent(new CustomEvent('questionaire-math-practice-submitted', {
          bubbles: true,
          composed: true,
          detail: { resource: this.activityResource.uri }
        }))
      }
    } catch (error) {
      if (this.storageRevision === storageRevision) this.saveError = error instanceof Error ? error.message : String(error)
    } finally {
      if (this.storageRevision === storageRevision) this.pendingWrites -= 1
    }
  }

  private async reloadDivision (): Promise<void> {
      if (!this.store || !this.workspaceUrl || this.pendingWrites) return
      this.loadingDivision = true
      this.divisionReadError = ''
      try { this.savedDivision = await loadDivisionPractice(this.store, this.workspaceUrl) }
      catch (error) { this.savedDivision = []; this.divisionReadError = error instanceof Error ? error.message : String(error) }
      finally { this.loadingDivision = false }
    }

  private async saveDivisionAttempt (event: CustomEvent<DivisionAttempt>): Promise<void> {
      if (!this.store || !this.workspaceUrl) return
      this.pendingWrites += 1
      try { await saveDivisionPracticeAttempt(this.store, this.workspaceUrl, event.detail) }
      catch (error) { this.saveError = error instanceof Error ? error.message : String(error) }
      finally { this.pendingWrites -= 1 }
    }

  private start (): void {
    const questions = selectRound(this.tables, Math.random, this.initialQuestionCount)
    if (!questions.length) return
    this.questions = questions
    this.replay = false
    this.screen = 'round'
  }

  private worksheet (kind: MathWorksheetData['kind'], count: number): MathWorksheetData {
    if (kind === 'multiplication') {
      return { kind, title: 'Times Tables Worksheet', questions: selectRound(this.tables, Math.random, count) }
    }
    if (kind === 'fractions') {
      return {
        kind,
        title: 'Fractions Worksheet',
        questions: selectFractionRound(this.fractionOperation, this.fractionCategory, Math.random, count)
      }
    }
    return {
      kind,
      title: 'Long Division Worksheet',
      questions: selectDivisionRound(this.divisionDifficulty, Math.random, count)
    }
  }

  private startSaved (): void {
    if (this.pendingWrites || this.loadingSaved || this.readError || !this.savedFacts.length) return
    this.questions = this.savedFacts
    this.replay = true
    this.screen = 'round'
  }

  private backToSettings (): void {
    this.questions = []
    this.screen = 'settings'
  }

  private startFractions (): void {
    const questions = selectFractionRound(this.fractionOperation, this.fractionCategory, Math.random, this.initialQuestionCount)
    if (!questions.length) return
    this.fractionQuestions = questions
    this.screen = 'fractions-round'
  }

  private startDivision (): void {
    const questions = selectDivisionRound(this.divisionDifficulty, Math.random, this.initialQuestionCount)
    if (!questions.length) return
    this.divisionQuestions = questions
    this.replay = false
    this.screen = 'division-round'
  }

  protected willUpdate (changed: PropertyValues): void {
    if (changed.has('store') || changed.has('workspaceUrl')) {
      const replacedWorkspace = changed.get('store') || changed.get('workspaceUrl')
      this.storageRevision += 1
      this.savedFacts = []
      this.pendingWrites = 0
      this.loadingSaved = false
      this.readError = ''
      this.saveError = ''
      if (this.screen === 'round' && replacedWorkspace) this.backToSettings()
    }
    if (this.screen === 'settings' && (changed.has('screen') || changed.has('store') || changed.has('workspaceUrl'))) {
      void this.reloadSaved()
    }
  }

  protected updated (changed: PropertyValues): void {
    if (changed.has('screen') && this.screen === 'math') this.renderRoot.querySelector<HTMLElement>('h1')?.focus()
  }

  render () {
    const saveStatus = html`
      ${this.saveError ? html`<p role="alert">${this.saveError}</p>` : nothing}
      ${this.pendingWrites ? html`<p role="status">Saving further practice to your Pod…</p>` : nothing}
    `
    if (this.screen === 'settings') {
      return html`
        <questionaire-times-tables-settings
          .tables=${this.tables}
          .storageReady=${Boolean(this.store && this.workspaceUrl)}
          .loadingSaved=${this.loadingSaved || this.pendingWrites > 0}
          .savedCount=${this.savedFacts.length}
          .readError=${this.readError}
          @times-tables-selection=${(event: CustomEvent<number[]>) => { this.tables = event.detail }}
          @times-tables-start=${this.start}
          @times-tables-replay=${this.startSaved}
          @times-tables-reload=${this.reloadSaved}
          @times-tables-back=${() => { this.screen = 'math' }}
        >
          <questionaire-math-planner-button slot="planner" module="multiplication" activityTitle="Math Practice: Times Tables"
            .tables=${this.tables}
            .store=${this.store} .user=${this.user}></questionaire-math-planner-button>
          <questionaire-math-print-controls slot="print" .buildWorksheet=${(count: number) => this.worksheet('multiplication', count)}></questionaire-math-print-controls>
        </questionaire-times-tables-settings>
        ${saveStatus}
      `
    }
    if (this.screen === 'round') {
      return html`
        <questionaire-times-tables-round
          .tables=${this.replay ? [...new Set(this.questions.map(fact => fact.table))].sort((a, b) => a - b) : this.tables}
          .questions=${this.questions}
          .replay=${this.replay}
          @times-tables-back=${this.backToSettings}
          @times-tables-attempt=${this.saveAttempt}
          @times-tables-complete=${this.saveSummary}
        ></questionaire-times-tables-round>
        ${saveStatus}
        ${!this.store || !this.workspaceUrl ? html`<p role="status">This round cannot save further practice unless your Questionnaire workspace is ready.</p>` : nothing}
      `
    }
    if (this.screen === 'fractions-settings') {
      return html`
        <questionaire-fractions-settings .operation=${this.fractionOperation} .category=${this.fractionCategory}
          @fractions-selection=${(event: CustomEvent<{ operation: FractionOperation | 'both', category: FractionCategory }>) => {
            this.fractionOperation = event.detail.operation
            this.fractionCategory = event.detail.category
          }}
          @fractions-start=${this.startFractions}
          @fractions-back=${() => { this.screen = 'math' }}>
          <questionaire-math-planner-button slot="planner" module="fractions" activityTitle="Math Practice: Fractions"
            .store=${this.store} .user=${this.user}></questionaire-math-planner-button>
          <questionaire-math-print-controls slot="print" .buildWorksheet=${(count: number) => this.worksheet('fractions', count)}></questionaire-math-print-controls>
        </questionaire-fractions-settings>
      `
    }
    if (this.screen === 'fractions-round') {
      return html`<questionaire-fractions-round .questions=${this.fractionQuestions}
        @fractions-back=${() => { this.screen = 'fractions-settings' }}
        @fractions-complete=${this.saveSummary}
      </questionaire-fractions-round>`
    }
    if (this.screen === 'division-settings') {
      return html`<questionaire-division-settings .difficulty=${this.divisionDifficulty}
        .storageReady=${Boolean(this.store && this.workspaceUrl)} .loadingSaved=${this.loadingDivision || this.pendingWrites > 0}
        .savedCount=${this.savedDivision.length} .readError=${this.divisionReadError}
        @division-selection=${(event: CustomEvent<DivisionDifficulty>) => { this.divisionDifficulty = event.detail }}
        @division-start=${this.startDivision}
        @division-replay=${() => { if (this.savedDivision.length) { this.divisionQuestions = this.savedDivision; this.replay = true; this.screen = 'division-round' } }}
        @division-reload=${this.reloadDivision} @division-back=${() => { this.screen = 'math' }}>
        <questionaire-math-planner-button slot="planner" module="division" activityTitle="Math Practice: Long Division"
          .store=${this.store} .user=${this.user}></questionaire-math-planner-button>
        <questionaire-math-print-controls slot="print" .buildWorksheet=${(count: number) => this.worksheet('division', count)}></questionaire-math-print-controls>
      </questionaire-division-settings>${saveStatus}`
    }
    if (this.screen === 'division-round') {
      return html`<questionaire-division-round .questions=${this.divisionQuestions} .replay=${this.replay}
        @division-back=${() => { this.screen = 'division-settings' }}
        @division-attempt=${this.saveDivisionAttempt} @division-complete=${this.saveSummary}>
      </questionaire-division-round>${saveStatus}`
    }
    return html`
      <header>
        <p class="eyebrow">Learning workspace</p>
        <h1 tabindex="-1">Math Practice</h1>
        <p class="hero-copy">Build confidence with focused practice, one question at a time.</p>
      </header>
      <section aria-labelledby="choose-skill">
        <h2 id="choose-skill">Choose a skill</h2>
        <article>
          <icon-lucide-calculator aria-hidden="true"></icon-lucide-calculator>
          <h3>Times tables</h3>
          <p>Practise multiplication for tables 1–12.</p>
          <solid-ui-button variant="primary" aria-label="Open Times tables" @click=${() => { this.screen = 'settings' }}>
            Open Times tables
          </solid-ui-button>
        </article>
        <article>
          <icon-lucide-calculator aria-hidden="true"></icon-lucide-calculator>
          <h3>Fractions</h3>
          <p>Practise adding and subtracting fractions with different denominators.</p>
          <solid-ui-button variant="primary" aria-label="Open Fractions" @click=${() => { this.screen = 'fractions-settings' }}>
            Open Fractions
          </solid-ui-button>
        </article>
        <article>
          <icon-lucide-calculator aria-hidden="true"></icon-lucide-calculator>
          <h3>Long division</h3>
          <p>Practise written division with quotients and remainders.</p>
          <solid-ui-button variant="primary" aria-label="Open Long division" @click=${() => { this.screen = 'division-settings'; void this.reloadDivision() }}>
            Open Long division
          </solid-ui-button>
        </article>
      </section>
      ${saveStatus}
    `
  }
}
