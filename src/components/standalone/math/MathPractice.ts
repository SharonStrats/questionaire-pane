import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { sym, type LiveStore, type NamedNode } from 'rdflib'
import styles from './MathPractice.styles.css'
import { loadAlgebraProgress, loadDivisionPractice, loadFurtherPractice, loadMathTopicProgress, saveDivisionPracticeAttempt, saveFurtherPracticeAttempt, savePracticeSummary, type PracticeSummary } from './furtherPracticePersistence'
import { selectRound, type MultiplicationFact, type TimesTablesAttempt } from './timesTables'
import { selectFractionRound, type FractionCategory, type FractionExample, type FractionOperation } from './fractions'
import { selectDivisionRound, type DivisionAttempt, type DivisionDifficulty, type DivisionProblem } from './division'
import { algebraDifficultyForCorrect, algebraLevelsForProgress, selectAlgebraRound, type AlgebraQuestion, type AlgebraSkill } from './algebra'
import { mathTopicDefinitions, mathTopicDifficultyForCorrect, mathTopicLevelsForProgress, mathTopics, selectMathTopicRound, type MathTopic, type MathTopicQuestion } from './mathTopics'
import { updatePokemonProgress } from '../../../service/pokemonProgress'
import { showPokemonLevelUp } from '../pokemon-level-up/PokemonLevelUpDialog'

import 'solid-ui/components/button'
import 'solid-ui/components/spinner'
import '~icons/lucide/calculator'
import './TimesTablesSettings'
import './TimesTablesRound'
import './FractionsSettings'
import './FractionsRound'
import './DivisionSettings'
import './DivisionRound'
import './AlgebraSettings'
import './AlgebraRound'
import './MathTopicSettings'
import './MathTopicRound'
import './MathPrintControls'
import './MathPlannerButton'
import './MathCelebration'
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
  accessor initialModule: 'multiplication' | 'fractions' | 'division' | 'algebra' | '' = ''

  @state()
  private accessor screen: 'math' | 'settings' | 'round' | 'fractions-settings' | 'fractions-round' | 'division-settings' | 'division-round' | 'algebra-settings' | 'algebra-round' | 'topic-settings' | 'topic-round' = 'math'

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
  private accessor algebraSkills: readonly AlgebraSkill[] = ['expand-binomial', 'factorise', 'index-laws', 'solve-equations']

  @state()
  private accessor algebraQuestions: readonly AlgebraQuestion[] = []

  @state()
  private accessor algebraProgress: Partial<Record<AlgebraSkill, number>> = {}

  private algebraTaskStartedAt: number | undefined

  @state()
  private accessor topic: MathTopic = 'linear-graphs'

  @state()
  private accessor topicSkills: readonly string[] = [...mathTopicDefinitions['linear-graphs'].skills]

  @state()
  private accessor topicQuestions: readonly MathTopicQuestion[] = []

  @state()
  private accessor topicProgress: Partial<Record<string, number>> = {}

  private topicTaskStartedAt: number | undefined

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

  @state()
  private accessor showCelebration = false

  private celebrationTimer: ReturnType<typeof setTimeout> | undefined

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
    if (this.initialModule === 'algebra') this.screen = 'algebra-settings'
    if (this.store && this.workspaceUrl) void this.reloadAlgebraProgress()
  }

  private async reloadAlgebraProgress (): Promise<void> {
    if (!this.store || !this.workspaceUrl) return
    try {
      this.algebraProgress = await loadAlgebraProgress(this.store, this.workspaceUrl)
    } catch (error) {
      this.saveError = error instanceof Error ? error.message : String(error)
    }
  }

  private async reloadMathTopicProgress (): Promise<void> {
    if (!this.store || !this.workspaceUrl) return
    try {
      this.topicProgress = await loadMathTopicProgress(this.store, this.workspaceUrl, this.topic)
    } catch (error) {
      this.saveError = error instanceof Error ? error.message : String(error)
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
    if (event.detail.perfect === true) {
      this.showCelebration = true
      if (this.celebrationTimer) clearTimeout(this.celebrationTimer)
      this.celebrationTimer = setTimeout(() => {
        this.showCelebration = false
        this.celebrationTimer = undefined
      }, 8000)
    }
    try {
      const completedAt = new Date()
      let skillLevelAdvanced = false
      await savePracticeSummary(store, workspaceUrl, { ...event.detail, completedAt })
      if (event.detail.activityType === 'algebra' && event.detail.skillScores) {
        skillLevelAdvanced = Object.entries(event.detail.skillScores).some(([skill, score]) =>
          algebraDifficultyForCorrect(this.algebraProgress[skill as AlgebraSkill] ?? 0 + (score ?? 0)) >
          algebraDifficultyForCorrect(this.algebraProgress[skill as AlgebraSkill] ?? 0)
        )
        this.algebraProgress = Object.entries(event.detail.skillScores).reduce((progress, [skill, score]) => ({
          ...progress,
          [skill as AlgebraSkill]: (progress[skill as AlgebraSkill] ?? 0) + (score ?? 0)
        }), { ...this.algebraProgress })
      }
      if (event.detail.topic && event.detail.skillScores) {
        skillLevelAdvanced = Object.entries(event.detail.skillScores).some(([skill, score]) =>
          mathTopicDifficultyForCorrect(this.topicProgress[skill] ?? 0 + (score ?? 0)) >
          mathTopicDifficultyForCorrect(this.topicProgress[skill] ?? 0)
        )
        this.topicProgress = Object.entries(event.detail.skillScores).reduce((progress, [skill, score]) => ({
          ...progress,
          [skill]: (progress[skill] ?? 0) + (score ?? 0)
        }), { ...this.topicProgress })
      }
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
        if (skillLevelAdvanced || (event.detail.outOf > 0 && event.detail.score / event.detail.outOf >= 0.9)) {
          this.dispatchEvent(new CustomEvent('questionaire-pokemon-celebration', {
            detail: {
              progress,
              percentage: Math.round(event.detail.score / event.detail.outOf * 100),
              headline: skillLevelAdvanced ? 'New practice level!' : undefined,
              message: skillLevelAdvanced ? 'You reached 100 correct answers in a skill!' : undefined
            },
            bubbles: true,
            composed: true
          }))
        }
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
    if (kind === 'algebra') {
      return {
        kind,
        title: 'Algebra Mechanics Worksheet',
        questions: selectAlgebraRound(this.algebraSkills, Math.random, count, algebraLevelsForProgress(this.algebraProgress))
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

  private startAlgebra (): void {
    const questions = selectAlgebraRound(this.algebraSkills, Math.random, this.initialQuestionCount, algebraLevelsForProgress(this.algebraProgress))
    if (!questions.length) return
    this.algebraQuestions = questions
    this.algebraTaskStartedAt = this.activityResource ? performance.now() : undefined
    this.screen = 'algebra-round'
  }

  private openTopic (topic: MathTopic): void {
    this.topic = topic
    this.topicSkills = [...mathTopicDefinitions[topic].skills]
    this.topicProgress = {}
    this.screen = 'topic-settings'
    void this.reloadMathTopicProgress()
  }

  private startTopic (): void {
    const questions = selectMathTopicRound(
      this.topic,
      this.topicSkills,
      Math.random,
      this.initialQuestionCount,
      mathTopicLevelsForProgress(this.topic, this.topicProgress)
    )
    if (!questions.length) return
    this.topicQuestions = questions
    this.topicTaskStartedAt = this.activityResource ? performance.now() : undefined
    this.screen = 'topic-round'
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
      this.showCelebration = false
      if (this.screen === 'round' && replacedWorkspace) this.backToSettings()
    }
    if (this.screen === 'settings' && (changed.has('screen') || changed.has('store') || changed.has('workspaceUrl'))) {
      void this.reloadSaved()
    }
  }

  protected updated (changed: PropertyValues): void {
    if (changed.has('screen') && this.screen === 'math') this.renderRoot.querySelector<HTMLElement>('h1')?.focus()
  }

  disconnectedCallback (): void {
    super.disconnectedCallback()
    if (this.celebrationTimer) clearTimeout(this.celebrationTimer)
  }

  render () {
    const saveStatus = html`
      ${this.saveError ? html`<p role="alert">${this.saveError}</p>` : nothing}
      ${this.pendingWrites ? html`
        <p class="save-status" role="status">
          <solid-ui-spinner label="Saving your progress to your Pod"></solid-ui-spinner>
          Saving your progress to your Pod…
        </p>
      ` : nothing}
    `
    const celebration = this.showCelebration ? html`<questionaire-math-celebration></questionaire-math-celebration>` : nothing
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
        ${celebration}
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
        ${celebration}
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
      </questionaire-fractions-round>${saveStatus}${celebration}`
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
      </questionaire-division-round>${saveStatus}${celebration}`
    }
    if (this.screen === 'algebra-settings') {
      return html`
        <questionaire-algebra-settings
          .skills=${this.algebraSkills}
          .progress=${this.algebraProgress}
          @algebra-selection=${(event: CustomEvent<AlgebraSkill[]>) => { this.algebraSkills = event.detail }}
          @algebra-start=${this.startAlgebra}
          @algebra-back=${() => { this.screen = 'math' }}>
          <questionaire-math-print-controls slot="print"
            .buildWorksheet=${(count: number) => this.worksheet('algebra', count)}></questionaire-math-print-controls>
        </questionaire-algebra-settings>
      `
    }
    if (this.screen === 'algebra-round') {
      return html`
        <questionaire-algebra-round .questions=${this.algebraQuestions}
          .taskStartedAt=${this.algebraTaskStartedAt}
          @algebra-back=${() => { this.screen = 'algebra-settings' }}
          @algebra-complete=${this.saveSummary}>
        </questionaire-algebra-round>${saveStatus}${celebration}
      `
    }
    if (this.screen === 'topic-settings') {
      return html`
        <questionaire-math-topic-settings
          .topic=${this.topic}
          .skills=${this.topicSkills}
          .progress=${this.topicProgress}
          @math-topic-selection=${(event: CustomEvent<string[]>) => { this.topicSkills = event.detail }}
          @math-topic-start=${this.startTopic}
          @math-topic-back=${() => { this.screen = 'math' }}>
        </questionaire-math-topic-settings>
      `
    }
    if (this.screen === 'topic-round') {
      return html`
        <questionaire-math-topic-round
          .topic=${this.topic}
          .questions=${this.topicQuestions}
          .taskStartedAt=${this.topicTaskStartedAt}
          @math-topic-back=${() => { this.screen = 'topic-settings' }}
          @math-topic-complete=${this.saveSummary}>
        </questionaire-math-topic-round>${saveStatus}${celebration}
      `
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
        ${mathTopics.map(topic => html`
          <article>
            <icon-lucide-calculator aria-hidden="true"></icon-lucide-calculator>
            <h3>${mathTopicDefinitions[topic].title}</h3>
            <p>${mathTopicDefinitions[topic].description}</p>
            <solid-ui-button variant="primary" aria-label=${`Open ${mathTopicDefinitions[topic].title}`}
              @click=${() => this.openTopic(topic)}>
              Open ${mathTopicDefinitions[topic].title}
            </solid-ui-button>
          </article>
        `)}
        <article>
          <icon-lucide-calculator aria-hidden="true"></icon-lucide-calculator>
          <h3>Algebra mechanics</h3>
          <p>Expand, factorise, apply index laws and solve equations.</p>
          <solid-ui-button variant="primary" aria-label="Open Algebra mechanics" @click=${() => {
            this.algebraSkills = ['expand-binomial', 'factorise', 'index-laws', 'solve-equations']
            this.screen = 'algebra-settings'
          }}>
            Open Algebra mechanics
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
