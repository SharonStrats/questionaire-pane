import { html, nothing } from 'lit'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import { property, state } from 'lit/decorators.js'
import { sym, type LiveStore, type NamedNode } from 'rdflib'
import styles from './EnglishPractice.styles.css'
import { englishParagraphPrompts } from '../../../data/englishParagraphPrompts'
import { englishEssayPrompts } from '../../../data/englishEssayPrompts'
import {
  animalFarmParagraphPrompts,
  animalFarmParagraphStructureCriterion
} from '../../../data/englishAnimalFarmParagraphPrompts'
import { englishReadingTexts, loadEnglishReadingText, type EnglishReadingText } from '../../../data/englishReadingTexts'
import { EssayFeedbackClient, type EssayFeedback } from '../../../service/essayFeedbackClient'
import { EnglishPromptGenerationClient, type GeneratedEnglishPrompt } from '../../../service/englishPromptGenerationClient'
import {
  englishPracticeDraftResource,
  loadEnglishPracticeAttempts,
  loadEnglishPracticeDraft,
  loadSentenceWorkshopAttempts,
  deleteEnglishPracticeDraft,
  saveEnglishPracticeAttempt,
  saveSentenceWorkshopAttempt,
  saveEnglishPracticeDraft,
  type EnglishPracticeAttempt,
  type EnglishPracticeDraft,
  type SentenceWorkshopAttempt,
  type EnglishPracticeType
} from '../../../service/englishPracticePersistence'
import StudyPlannerAddDialog from '../study-planner/StudyPlannerAddDialog'
import './EnglishPracticeHistory'
import { essayWeightedScore, writingPracticeRubric } from './writingPracticeRubrics'
import { pointsForPercentage } from '../../../service/learningPoints'
import { updatePokemonProgress } from '../../../service/pokemonProgress'
import { showPokemonLevelUp } from '../pokemon-level-up/PokemonLevelUpDialog'
import type { EnglishSourceFocus, PracticePrompt } from './writingPracticeTypes'
import '../sentence-workshop/SentenceWorkshop'
import type { SentenceWorkshopCompletedDetail } from '../sentence-workshop/SentenceWorkshop'
import '../../shared/FormattedTextEditor'
import '../../shared/FormattingToolbar'

import '~icons/lucide/book-open'
import '~icons/lucide/sparkles'
import '~icons/lucide/star'
import '~icons/lucide/lightbulb'
import '~icons/lucide/pen-line'
import '~icons/lucide/arrow-right'
import '~icons/lucide/calendar-plus'

const customEssayPromptId = 'custom'
const customParagraphPromptId = 'custom-paragraph'
@customElement('questionaire-english-practice')
export default class EnglishPractice extends WebComponent {
  static styles = styles

  @property({ type: String })
  accessor endpoint = ''

  @property({ attribute: false })
  accessor store: LiveStore | undefined = undefined

  @property({ attribute: false })
  accessor user: NamedNode | undefined = undefined

  @property({ type: String })
  accessor workspaceUrl = ''

  @property({ attribute: false })
  accessor practiceResource: NamedNode | undefined

  @property({ type: String })
  accessor initialPracticeType: EnglishPracticeType = 'paragraph'

  @property({ type: String })
  accessor initialPromptId = ''

  @property({ type: String })
  accessor initialPromptText = ''

  @property({ attribute: false })
  accessor initialAttempt: EnglishPracticeAttempt | undefined

  @property({ type: Boolean })
  accessor initialShowHistory = false

  @property({ type: Boolean })
  accessor initialRetake = false

  @property({ type: Boolean })
  accessor initialReview = false

  @state()
  private accessor practiceType: EnglishPracticeType = 'paragraph'

  @state()
  private accessor grade = 9

  @state()
  private accessor sourceFocus: EnglishSourceFocus = 'generic'

  @state()
  private accessor generatedPrompts: PracticePrompt[] = []

  @state()
  private accessor loadingGeneratedPrompts = false

  @state()
  private accessor selectedPromptId = englishParagraphPrompts[0].id

  @state()
  private accessor responseText = ''

  @state()
  private accessor customEssayPrompt = ''

  @state()
  private accessor customParagraphPrompt = ''

  @state()
  private accessor feedback: EssayFeedback | undefined

  @state()
  private accessor feedbackAttempt: EnglishPracticeAttempt | undefined

  @state()
  private accessor pendingAttempt: EnglishPracticeAttempt | undefined

  @state()
  private accessor attempts: EnglishPracticeAttempt[] = []

  @state()
  private accessor drafts: EnglishPracticeDraft[] = []

  @state()
  private accessor loading = false

  @state()
  private accessor loadingDraft = false

  @state()
  private accessor customDraftLoadFailed = false

  @state()
  private accessor loadingAttempts = false

  @state()
  private accessor loadingDrafts = false

  @state()
  private accessor showHistory = false

  @state()
  private accessor showDrafts = false

  @state()
  private accessor showSentenceWorkshop = false

  @state()
  private accessor reviewingSavedAttempt = false

  @state()
  private accessor sentenceWorkshopAttempt: SentenceWorkshopAttempt | undefined

  @state()
  private accessor loadingSentenceWorkshop = false

  @state()
  private accessor workshopSaveError = ''

  @state()
  private accessor reviewError = ''

  @state()
  private accessor historyFilter: 'all' | EnglishPracticeType = 'all'

  @state()
  private accessor error = ''

  @state()
  private accessor draftStatus = ''

  @state()
  private accessor peelDismissed = false

  @state()
  private accessor readingOpen = false

  @state()
  private accessor readingLoading = false

  @state()
  private accessor readingError = ''

  @state()
  private accessor readingText = ''

  private loadedReadingId = ''

  private draftTimer?: ReturnType<typeof setTimeout>
  private pendingDraftSave: Promise<void> = Promise.resolve()
  private draftDirty = false
  private draftLoadGeneration = 0
  private suggestedPromptId = ''
  private workshopTimer?: ReturnType<typeof setTimeout>
  private workshopProgress?: SentenceWorkshopAttempt
  private workshopCheckpoint?: SentenceWorkshopAttempt
  private workshopSave: Promise<boolean> = Promise.resolve(true)
  private finishingWorkshop = false

  connectedCallback (): void {
    super.connectedCallback()
  }

  protected async firstUpdated (): Promise<void> {
    this.practiceType = this.initialPracticeType
    if (this.initialPromptId === customEssayPromptId) {
      this.customEssayPrompt = this.initialPromptText
    } else if (this.initialPromptId === customParagraphPromptId) {
      this.customParagraphPrompt = this.initialPromptText
    }
    this.selectedPromptId = this.initialPromptId || this.prompts[0].id
    this.peelDismissed = localStorage.getItem('english-peel-instructions-dismissed') === 'true'
    if (this.initialReview) {
      await this.reviewLatestAttempt()
      return
    }
    await this.loadCurrentDraft()
    if (this.initialRetake) {
      this.responseText = ''
      this.feedback = undefined
      this.draftStatus = 'Ready for a new attempt.'
    }
    if (this.initialAttempt) this.showSavedAttempt(this.initialAttempt)
    if (this.initialShowHistory && !this.initialAttempt) await this.showAttempts()
  }

  private get promptLocked (): boolean {
    if (this.initialPromptId && !this.practiceResource) return true
    return !this.canEditPrompt
  }

  private get canEditPrompt (): boolean {
    if (this.initialPromptId && !this.practiceResource) return false
    if (!this.practiceResource) return true
    if (!this.store || !this.user) return false
    const subject = sym(`${this.practiceResource.uri}#this`)
    const creator = this.store.any(
      subject,
      sym('http://purl.org/dc/terms/creator'),
      undefined,
      this.practiceResource
    )
    return creator?.equals(this.user) ?? false
  }

  disconnectedCallback (): void {
    super.disconnectedCallback()
    if (this.draftTimer) clearTimeout(this.draftTimer)
    this.draftTimer = undefined
    this.draftLoadGeneration++
    void this.flushWorkshopProgress()
  }

  private feedbackScore (feedback: EssayFeedback): number | undefined {
    if (this.practiceType === 'essay') return essayWeightedScore(feedback.criterionFeedback)
    const scores = feedback.criterionFeedback
      ?.map(item => item.score)
      .filter((score): score is number => score !== undefined)
    if (!scores?.length) return undefined
    return Math.round(scores.reduce((total, score) => total + score, 0) / scores.length * 20)
  }

  private get prompts (): PracticePrompt[] {
    if (this.sourceFocus === 'animal-farm' && this.practiceType === 'paragraph') {
      return [...animalFarmParagraphPrompts, ...this.generatedPrompts]
    }
    if (this.sourceFocus === 'animal-farm' && this.generatedPrompts.length) return this.generatedPrompts
    return this.practiceType === 'paragraph' ? englishParagraphPrompts : englishEssayPrompts
  }

  private get selectedPrompt () {
    if (this.practiceType === 'paragraph' && this.selectedPromptId === customParagraphPromptId) {
      return {
        id: customParagraphPromptId,
        category: 'custom',
        title: 'Your own question',
        prompt: this.customParagraphPrompt,
        suggestedWordRange: '100–180 words',
        suggestedMinutes: '10–20 minutes',
        requiresSourceText: false
      }
    }
    if (this.practiceType === 'essay' && this.selectedPromptId === customEssayPromptId) {
      return {
        id: customEssayPromptId,
        category: 'custom',
        prompt: this.customEssayPrompt,
        suggestedWordRange: '400–700 words',
        suggestedMinutes: '30–45 minutes',
        requiresSourceText: false
      }
    }
    if (this.promptLocked && this.initialPromptText) {
      return {
        id: this.initialPromptId,
        category: 'assigned',
        prompt: this.initialPromptText,
        suggestedWordRange: this.practiceType === 'essay' ? '400–700 words' : '100–180 words',
        suggestedMinutes: this.practiceType === 'essay' ? '30–45 minutes' : '10–20 minutes',
        requiresSourceText: false
      }
    }
    return this.prompts.find(prompt => prompt.id === this.selectedPromptId) ??
      (this.practiceType === 'paragraph'
        ? animalFarmParagraphPrompts.find(prompt => prompt.id === this.selectedPromptId)
        : undefined) ??
      this.prompts[0]
  }

  private get isAnimalFarmParagraph (): boolean {
    return this.practiceType === 'paragraph' &&
      (this.sourceFocus === 'animal-farm' || this.selectedPrompt.category === 'Animal Farm')
  }

  private get selectedPromptCategory (): string {
    const category = this.selectedPrompt.category
    return category === 'descriptive-creative'
      ? 'Descriptive and creative writing'
      : `${category[0].toUpperCase()}${category.slice(1)} writing`
  }

  private renderParagraphPrompt (): unknown {
    const prompt = this.selectedPrompt.prompt || 'Question set by the creator'
    const match = prompt.match(/^([\s\S]*?)\s+Try to include:\s*([\s\S]*)$/i)
    if (!match) return html`<h1>${prompt}</h1>`
    const requirements = match[2].split(/\s+-\s+/).map(item => item.trim()).filter(Boolean)
    return html`
      <h1>${match[1].trim()}</h1>
      <p class="english-paragraph-prompt-requirements-label">Try to include:</p>
      <ul class="english-paragraph-prompt-requirements">
        ${requirements.map(requirement => html`<li>${requirement.replace(/^\*\*|\*\*$/g, '')}</li>`)}
      </ul>
    `
  }

  private setGrade (value: string): void {
    const grade = Number(value)
    if (Number.isInteger(grade) && grade >= 7 && grade <= 12) {
      this.grade = grade
      if (grade !== 10) {
        this.sourceFocus = 'generic'
        this.generatedPrompts = []
      }
    }
  }

  private async setSourceFocus (value: string): Promise<void> {
    if (value === 'generic') {
      this.sourceFocus = 'generic'
      this.generatedPrompts = []
      this.suggestedPromptId = ''
      if (!this.practiceResource) {
        await this.changePrompt(this.practiceType === 'paragraph' ? englishParagraphPrompts[0].id : englishEssayPrompts[0].id)
      }
      return
    }
    if (value === 'animal-farm' && this.grade === 10) {
      this.sourceFocus = 'animal-farm'
      this.generatedPrompts = []
      this.suggestedPromptId = ''
      if (this.practiceResource) return
      if (this.practiceType === 'paragraph') {
        await this.changePrompt(animalFarmParagraphPrompts[0].id)
        return
      }
      await this.generateAnimalFarmPrompts()
    }
  }

  private async generateAnimalFarmPrompts (): Promise<void> {
    if (this.loadingGeneratedPrompts) return
    if (!this.endpoint) {
      this.error = 'AI prompt generation is unavailable until the service is configured.'
      return
    }
    this.loadingGeneratedPrompts = true
    this.error = ''
    try {
      const generated = await new EnglishPromptGenerationClient({ endpoint: this.endpoint }).generate({
        yearLevel: 10,
        curriculum: 'Australian Curriculum',
        subject: 'English',
        writingType: this.practiceType,
        topic: 'Animal Farm by George Orwell',
        difficulty: 'medium',
        wordCount: this.practiceType === 'essay' ? { min: 400, max: 700 } : { min: 100, max: 180 },
        count: 5
      })
      this.generatedPrompts = generated.map((prompt: GeneratedEnglishPrompt) => ({
        ...prompt,
        category: 'Animal Farm',
        requiresSourceText: prompt.requiresSourceText ?? false
      }))
      await this.changePrompt(this.generatedPrompts[0].id)
    } catch (error) {
      this.error = `Unable to generate Animal Farm prompts: ${error instanceof Error ? error.message : String(error)}`
    } finally {
      this.loadingGeneratedPrompts = false
    }
  }

  private get selectedReading (): EnglishReadingText | undefined {
    const readingId = 'readingId' in this.selectedPrompt ? this.selectedPrompt.readingId : undefined
    return readingId ? englishReadingTexts[readingId] : undefined
  }

  private get selectedPromptRequiresReading (): boolean {
    return this.selectedPrompt.requiresSourceText
  }

  private resetReading (): void {
    this.readingText = ''
    this.readingError = ''
    this.loadedReadingId = ''
    this.readingOpen = false
  }

  private async ensureReadingText (): Promise<string | undefined> {
    const reading = this.selectedReading
    if (!reading) return undefined
    if (this.loadedReadingId === reading.id && this.readingText) return this.readingText
    this.readingLoading = true
    this.readingError = ''
    try {
      const text = await loadEnglishReadingText(reading)
      this.readingText = text
      this.loadedReadingId = reading.id
      return text
    } catch (error) {
      this.readingError = error instanceof Error ? error.message : 'Unable to load the reading.'
      throw error
    } finally {
      this.readingLoading = false
    }
  }

  private async openReading (): Promise<void> {
    if (!this.selectedReading) return
    this.readingOpen = true
    await this.ensureReadingText().catch(() => undefined)
  }

  private closeReading (): void {
    this.readingOpen = false
  }

  private dismissPeel (): void {
    this.peelDismissed = true
    localStorage.setItem('english-peel-instructions-dismissed', 'true')
  }

  private async flushDraft (): Promise<void> {
    if (this.promptLocked) {
      if (this.draftTimer) clearTimeout(this.draftTimer)
      this.draftTimer = undefined
      this.draftDirty = false
      this.draftStatus = 'Your response will be saved as an attempt.'
      return
    }
    if (this.draftTimer) {
      clearTimeout(this.draftTimer)
      this.draftTimer = undefined
    }
    await this.pendingDraftSave.catch(() => undefined)
    if (!this.draftDirty) return
    if (!this.store || !this.user || !this.workspaceUrl) {
      throw new Error('Your Pod is not ready to save English practice.')
    }

    this.draftDirty = false
    const practiceType = this.practiceType
    const promptId = this.selectedPromptId
    const response = this.responseText
    const prompt = practiceType === 'essay' && promptId === customEssayPromptId
      ? this.customEssayPrompt
      : practiceType === 'paragraph' && promptId === customParagraphPromptId
        ? this.customParagraphPrompt
        : undefined
    const updatedAt = new Date().toISOString()
    this.draftStatus = 'Saving to your Pod…'
    const draft = {
      practiceType, promptId, response, updatedAt, ...(prompt === undefined ? {} : { prompt })
    }
    const operation = promptId === customEssayPromptId || promptId === customParagraphPromptId
      ? saveEnglishPracticeDraft(this.store, this.user, this.workspaceUrl, draft, this.practiceResource)
      : saveEnglishPracticeDraft(this.store, this.user, this.workspaceUrl, draft)
    this.pendingDraftSave = operation
    try {
      await operation
      if (practiceType === this.practiceType && promptId === this.selectedPromptId &&
          response === this.responseText && (prompt === undefined ||
            prompt === this.customEssayPrompt || prompt === this.customParagraphPrompt)) {
        this.draftStatus = 'Saved to your Pod.'
      }
    } catch (error) {
      this.draftDirty = true
      this.draftStatus = 'Draft not saved.'
      this.error = `Unable to save your English draft to your Pod: ${error instanceof Error ? error.message : String(error)}`
      throw error
    }
  }

  private scheduleDraftSave (): void {
    if (this.promptLocked) {
      this.draftDirty = false
      this.draftStatus = 'Your response will be saved as an attempt.'
      return
    }
    this.draftDirty = true
    this.draftStatus = 'Unsaved changes.'
    this.error = ''
    if (this.draftTimer) clearTimeout(this.draftTimer)
    this.draftTimer = setTimeout(() => {
      this.draftTimer = undefined
      void this.flushDraft().catch(() => undefined)
    }, 700)
  }

  private async loadCurrentDraft (): Promise<void> {
    if (this.promptLocked) {
      this.responseText = ''
      this.feedback = undefined
      this.draftDirty = false
      this.draftStatus = 'Your response will be saved as an attempt.'
      this.loadingDraft = false
      return
    }
    if (!this.store || !this.user || !this.workspaceUrl) {
      this.error = 'Your Pod is not ready to load English practice.'
      return
    }
    const generation = ++this.draftLoadGeneration
    const practiceType = this.practiceType
    const promptId = this.selectedPromptId
    this.loadingDraft = true
    this.error = ''
    try {
      const draft = await loadEnglishPracticeDraft(
        this.store, this.user, this.workspaceUrl, practiceType, promptId,
        (promptId === customEssayPromptId || promptId === customParagraphPromptId) ? this.practiceResource : undefined
      )
      if (generation !== this.draftLoadGeneration) return
      this.responseText = draft?.response ?? ''
      if (practiceType === 'essay' && promptId === customEssayPromptId) {
        this.customEssayPrompt = draft?.prompt ?? ''
        this.customDraftLoadFailed = false
      }
      if (practiceType === 'paragraph' && promptId === customParagraphPromptId) {
        this.customParagraphPrompt = draft?.prompt ?? ''
        this.customDraftLoadFailed = false
      }
      this.feedback = undefined
      this.draftDirty = false
      this.draftStatus = draft ? 'Saved to your Pod.' : 'Ready to save changes to your Pod.'
    } catch (error) {
      if (generation !== this.draftLoadGeneration) return
      if ((practiceType === 'essay' && promptId === customEssayPromptId) ||
          (practiceType === 'paragraph' && promptId === customParagraphPromptId)) {
        this.customDraftLoadFailed = true
      }
      this.error = `Unable to load your English draft from your Pod: ${error instanceof Error ? error.message : String(error)}`
    } finally {
      if (generation === this.draftLoadGeneration) this.loadingDraft = false
    }
  }

  async flushPendingSave (): Promise<boolean> {
    if (!await this.flushWorkshopProgress()) return false
    try {
      await this.flushDraft()
      if (this.pendingAttempt) await this.persistPendingAttempt()
      return true
    } catch {
      return false
    }
  }

  private async changePrompt (promptId: string): Promise<void> {
    if (this.promptLocked || promptId === this.selectedPromptId) return
    if (this.practiceResource) {
      const suggestion = this.prompts.find(prompt => prompt.id === promptId)
      if (!suggestion) return
      this.suggestedPromptId = promptId
      if (this.practiceType === 'paragraph') this.customParagraphPrompt = suggestion.prompt
      else this.customEssayPrompt = suggestion.prompt
      this.resetReading()
      this.scheduleDraftSave()
      return
    }
    this.draftLoadGeneration++
    this.loadingDraft = true
    if (!await this.flushPendingSave()) {
      this.loadingDraft = false
      return
    }
    this.responseText = ''
    this.feedback = undefined
    this.resetReading()
    this.selectedPromptId = promptId
    this.draftStatus = ''
    if ((this.practiceType === 'essay' && promptId === customEssayPromptId) ||
        (this.practiceType === 'paragraph' && promptId === customParagraphPromptId)) {
      await this.loadCurrentDraft()
    } else {
      this.loadingDraft = false
    }
  }

  private async showAttempts (): Promise<void> {
    if (!await this.flushPendingSave()) return
    if (!this.store || !this.user || !this.workspaceUrl) {
      this.error = 'Your Pod is not ready to load English attempts.'
      return
    }

    this.loadingAttempts = true
    this.error = ''
    try {
      this.attempts = await loadEnglishPracticeAttempts(this.store, this.user, this.workspaceUrl)
      this.showHistory = true
    } catch (error) {
      this.error = `Unable to load your English attempts from your Pod: ${error instanceof Error ? error.message : String(error)}`
    } finally {
      this.loadingAttempts = false
    }
  }

  private async loadSentenceWorkshopForAttempt (attempt: EnglishPracticeAttempt): Promise<void> {
    this.sentenceWorkshopAttempt = undefined
    if (!this.store || !this.user || !this.workspaceUrl) return
    this.loadingSentenceWorkshop = true
    try {
      const attempts = await loadSentenceWorkshopAttempts(this.store, this.user, this.workspaceUrl, attempt)
      if (this.feedbackAttempt === attempt) this.sentenceWorkshopAttempt = attempts[0]
    } catch (error) {
      if (this.feedbackAttempt === attempt) {
        this.error = `Unable to load Sentence Workshop feedback: ${error instanceof Error ? error.message : String(error)}`
      }
    } finally {
      if (this.feedbackAttempt === attempt) this.loadingSentenceWorkshop = false
    }
  }

  private async reviewLatestAttempt (): Promise<void> {
    this.loadingAttempts = true
    try {
      if (!this.store || !this.user || !this.workspaceUrl || !this.practiceResource) {
        throw new Error('Your Pod is not ready to load this paragraph attempt.')
      }
      const resource = this.practiceResource
      const attempts = await loadEnglishPracticeAttempts(this.store, this.user, this.workspaceUrl)
      const attempt = attempts.find(attempt => attempt.practiceType === this.practiceType &&
        (attempt.activity ? attempt.activity.equals(resource)
          : attempt.promptId === this.selectedPromptId && attempt.prompt.trim() === this.initialPromptText.trim()))
      if (!attempt) throw new Error('No saved attempt was found for this paragraph.')
      this.showSavedAttempt(attempt)
    } catch (error) {
      this.reviewError = error instanceof Error ? error.message : String(error)
    } finally {
      this.loadingAttempts = false
    }
  }

  private async saveForLater (): Promise<void> {
    if (!this.responseText.trim() &&
        !(this.practiceType === 'essay' && this.customEssayPrompt.trim()) &&
        !(this.practiceType === 'paragraph' && this.customParagraphPrompt.trim())) return
    this.draftDirty = true
    try {
      await this.flushDraft()
      this.draftStatus = 'Saved to your Pod.'
    } catch {
      // flushDraft reports the save failure in the existing error/status UI.
    }
  }

  private async continueDraft (draft: EnglishPracticeDraft): Promise<void> {
    if (!await this.flushPendingSave()) return
    this.practiceType = draft.practiceType
    this.selectedPromptId = draft.promptId
    this.customEssayPrompt = draft.prompt ?? ''
    this.customParagraphPrompt = draft.prompt ?? ''
    this.responseText = draft.response
    this.feedback = undefined
    this.feedbackAttempt = undefined
    this.pendingAttempt = undefined
    this.showDrafts = false
    this.showHistory = false
    this.reviewingSavedAttempt = false
    this.resetReading()
    this.draftDirty = false
    this.draftStatus = 'Draft restored from your Pod.'
  }

  private async persistPendingAttempt (): Promise<void> {
    if (!this.pendingAttempt) return
    if (!this.store || !this.user || !this.workspaceUrl) {
      throw new Error('Your Pod is not ready to save this English attempt.')
    }
    try {
      const saved = await saveEnglishPracticeAttempt(
        this.store, this.user, this.workspaceUrl, this.pendingAttempt
      )
      this.attempts = [saved, ...this.attempts.filter(attempt => attempt.id !== saved.id)]
      this.dispatchEvent(new CustomEvent('questionaire-english-practice-submitted', {
        bubbles: true, composed: true, detail: { resource: this.practiceResource?.uri }
      }))
      this.pendingAttempt = undefined
      await this.awardLearningPoints(saved)
    } catch (error) {
      this.error = `Feedback is available, but this English attempt was not saved to your Pod: ${error instanceof Error ? error.message : String(error)}`
      throw error
    }
  }

  private async awardLearningPoints (attempt: EnglishPracticeAttempt): Promise<void> {
    if (!this.store || !this.user) return
    const percentage = this.feedbackScore(attempt.feedback)
    if (percentage === undefined) return
    try {
      const progress = await updatePokemonProgress(
        this.store,
        pointsForPercentage(percentage),
        sym(`https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#english-${attempt.id}`),
        sym('https://sharonstrats.github.io/solidnext-vocab/vocab/quiz#EnglishPractice'),
        this.user,
        10
      )
      if (percentage > 80) {
        this.dispatchEvent(new CustomEvent('questionaire-pokemon-celebration', {
          detail: { progress, percentage },
          bubbles: true,
          composed: true
        }))
      }
      this.dispatchEvent(new CustomEvent('pokemon-progress-changed', {
        detail: progress, bubbles: true, composed: true
      }))
      await showPokemonLevelUp(this.store, this.user, progress)
    } catch (error) {
      this.error = `English practice was saved, but points could not be updated: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  private async continueAttempt (attempt: EnglishPracticeAttempt): Promise<void> {
    if (!await this.flushPendingSave()) return
    this.showSavedAttempt(attempt)
    if (attempt.practiceType === 'essay') this.scheduleDraftSave()
  }

  private showSavedAttempt (attempt: EnglishPracticeAttempt): void {
    this.practiceType = attempt.practiceType
    this.grade = attempt.grade ?? 9
    this.selectedPromptId = attempt.promptId
    if (attempt.practiceType === 'essay' && attempt.promptId === customEssayPromptId) {
      this.customEssayPrompt = attempt.prompt
    }
    if (attempt.practiceType === 'paragraph' && attempt.promptId === customParagraphPromptId) {
      this.customParagraphPrompt = attempt.prompt
    }
    this.responseText = attempt.response
    this.feedbackAttempt = attempt
    this.feedback = attempt.feedback
    this.showHistory = false
    this.reviewingSavedAttempt = true
    if (attempt.practiceType === 'paragraph') void this.loadSentenceWorkshopForAttempt(attempt)
  }

  private get responseWordCount (): number {
    return this.responseText.trim() ? this.responseText.trim().split(/\s+/).length : 0
  }

  private get saveStatusClass (): string {
    if (this.error || this.draftStatus === 'Draft not saved.') return 'english-practice-save-status--error'
    if (this.draftDirty || this.draftStatus === 'Saving to your Pod…') return 'english-practice-save-status--unsaved'
    return 'english-practice-save-status--saved'
  }

  private async chooseDifferentPrompt (): Promise<void> {
    const currentPromptId = this.practiceResource ? this.suggestedPromptId : this.selectedPromptId
    if (this.sourceFocus === 'animal-farm' && this.practiceType === 'paragraph') {
      // Cycle the curated questions first; after the last one, ask the AI for more.
      const prompts = this.prompts
      const currentIndex = prompts.findIndex(prompt => prompt.id === currentPromptId)
      if (currentIndex === prompts.length - 1 && this.endpoint) {
        await this.generateAnimalFarmPrompts()
        return
      }
      const nextPrompt = prompts[(currentIndex + 1) % prompts.length]
      if (nextPrompt) await this.changePrompt(nextPrompt.id)
      return
    }
    if (this.sourceFocus === 'animal-farm') {
      if (!this.generatedPrompts.length) {
        await this.generateAnimalFarmPrompts()
        return
      }
      const currentIndex = this.generatedPrompts.findIndex(prompt => prompt.id === currentPromptId)
      const nextPrompt = this.generatedPrompts[(currentIndex + 1) % this.generatedPrompts.length]
      if (nextPrompt) await this.changePrompt(nextPrompt.id)
      return
    }
    const currentIndex = this.prompts.findIndex(prompt => prompt.id === currentPromptId)
    const nextPrompt = this.prompts[(currentIndex + 1) % this.prompts.length]
    if (nextPrompt) await this.changePrompt(nextPrompt.id)
  }

  private async retryParagraph (): Promise<void> {
    if (!await this.flushPendingSave()) return
    this.responseText = ''
    this.feedback = undefined
    this.feedbackAttempt = undefined
    this.sentenceWorkshopAttempt = undefined
    this.loadingSentenceWorkshop = false
    this.scheduleDraftSave()
  }

  private openSentenceWorkshop (): void {
    if (!this.feedbackAttempt || this.loadingSentenceWorkshop) return
    this.workshopSaveError = ''
    if (this.workshopCheckpoint?.sourceAttemptId === this.feedbackAttempt.id) {
      this.sentenceWorkshopAttempt = this.workshopCheckpoint
    }
    this.showSentenceWorkshop = true
  }

  private queueWorkshopProgress (detail: SentenceWorkshopCompletedDetail, immediate = false): void {
    if (!this.feedbackAttempt) return
    this.workshopProgress = {
      id: this.workshopProgress?.id ?? this.sentenceWorkshopAttempt?.id ??
        (this.workshopCheckpoint?.sourceAttemptId === this.feedbackAttempt.id ? this.workshopCheckpoint.id : crypto.randomUUID()),
      sourceAttemptId: this.feedbackAttempt.id,
      originalParagraph: this.feedbackAttempt.response,
      revisedParagraph: detail.paragraph,
      selectedIndex: detail.selectedIndex,
      sentences: detail.sentences,
      ...(detail.linkReview ? { linkReview: detail.linkReview } : {}),
      createdAt: new Date().toISOString()
    }
    clearTimeout(this.workshopTimer)
    if (immediate) void this.flushWorkshopProgress()
    else this.workshopTimer = setTimeout(() => { void this.flushWorkshopProgress() }, 700)
  }

  private flushWorkshopProgress (): Promise<boolean> {
    clearTimeout(this.workshopTimer)
    const progress = this.workshopProgress
    const source = this.feedbackAttempt
    if (!progress || !source) return this.workshopSave
    this.workshopProgress = undefined
    this.workshopCheckpoint = progress
    this.workshopSave = this.workshopSave.then(async () => {
      try {
        if (!this.store || !this.user || !this.workspaceUrl) throw new Error('Your Pod is not ready.')
        await saveSentenceWorkshopAttempt(this.store, this.user, this.workspaceUrl, source, progress)
        this.workshopSaveError = ''
        return true
      } catch (error) {
        if (this.workshopCheckpoint === progress) this.workshopProgress ??= progress
        this.workshopSaveError = `Unable to save Sentence Workshop progress: ${error instanceof Error ? error.message : String(error)}`
        return false
      }
    })
    return this.workshopSave
  }

  private async finishSentenceWorkshop (event: CustomEvent<SentenceWorkshopCompletedDetail>): Promise<void> {
    if (this.finishingWorkshop) return
    this.finishingWorkshop = true
    try {
      this.queueWorkshopProgress(event.detail)
      if (!await this.flushPendingSave()) return
    } finally {
      this.finishingWorkshop = false
    }
    this.showSentenceWorkshop = false
    this.sentenceWorkshopAttempt = undefined
    this.reviewingSavedAttempt = false
    this.responseText = event.detail.paragraph
    this.feedback = undefined
    this.feedbackAttempt = undefined
    this.error = ''
    await this.assess()
  }

  private async leaveSentenceWorkshop (): Promise<void> {
    if (this.finishingWorkshop || !await this.flushPendingSave()) return
    if (this.workshopCheckpoint?.sourceAttemptId === this.feedbackAttempt?.id) {
      this.sentenceWorkshopAttempt = this.workshopCheckpoint
    }
    this.showSentenceWorkshop = false
  }

  private async assess (): Promise<void> {
    if (!this.endpoint || !this.responseText.trim() || !this.selectedPrompt.prompt.trim() || this.pendingAttempt || this.loading) return
    this.reviewingSavedAttempt = false
    this.loading = true
    try {
      if (!await this.flushPendingSave()) return
      this.error = ''
      this.feedback = undefined
      const response = this.responseText
      const paragraphCount = response.trim().split(/\n\s*\n/).filter(Boolean).length || 1
      const sourceText = await this.ensureReadingText()
      const rubric = writingPracticeRubric(
        this.practiceType,
        this.isAnimalFarmParagraph,
        animalFarmParagraphStructureCriterion
      )
      const feedback = await new EssayFeedbackClient({ endpoint: this.endpoint }).assess({
        essay: response,
        assignment: [
          `Grade/Year level: ${this.grade}`,
          `Writing format: ${this.practiceType}`,
          `Source focus: ${this.sourceFocus === 'animal-farm' || this.isAnimalFarmParagraph ? 'Animal Farm (Grade 10)' : 'Generic'}`,
          ...(this.selectedPrompt.theme ? [`Theme: ${this.selectedPrompt.theme}`] : []),
          `Expected length: ${this.selectedPrompt.suggestedWordRange}`,
          `Task: ${this.selectedPrompt.prompt}`,
          ...(sourceText && this.selectedReading
            ? [`Reading title: ${this.selectedReading.title}`, `Reading text:\n${sourceText}`]
            : [])
        ].join('\n'),
        paragraphCount,
        rubric
      })
      this.responseText = ''
      if (!this.promptLocked && !this.practiceResource) {
        try {
          await deleteEnglishPracticeDraft(
            this.store!, this.user!, this.workspaceUrl, this.practiceType, this.selectedPromptId
          )
        } catch (error) {
          this.error = `Feedback is available, but the submitted writing could not be removed from Saved drafts: ${error instanceof Error ? error.message : String(error)}`
        }
      }
      this.pendingAttempt = {
        id: crypto.randomUUID(),
        practiceType: this.practiceType,
        grade: this.grade,
        promptId: this.selectedPromptId,
        prompt: this.selectedPrompt.prompt,
        response,
        ...(this.practiceResource ? { activity: this.practiceResource } : {}),
        feedback,
        createdAt: new Date().toISOString()
      }
      this.feedbackAttempt = this.pendingAttempt
      this.feedback = feedback
      await this.persistPendingAttempt().catch(() => undefined)
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to assess this writing.'
    } finally {
      this.loading = false
    }
  }

  private promptForDraft (draft: EnglishPracticeDraft): string {
    const prompts: PracticePrompt[] = draft.practiceType === 'paragraph'
      ? [...englishParagraphPrompts, ...animalFarmParagraphPrompts]
      : englishEssayPrompts
    return prompts.find(prompt => prompt.id === draft.promptId)?.prompt ?? 'Saved writing draft'
  }

  private assignToTracker (): void {
    if (!this.store || !this.user || !this.workspaceUrl) {
      this.error = 'Sign in to assign English practice to your study tracker.'
      return
    }

    const prompt = this.selectedPrompt.prompt.trim()
    const label = this.practiceType === 'essay' ? 'essay' : 'paragraph'
    showDialog(StudyPlannerAddDialog, {
      props: {
        store: this.store,
        user: this.user,
        activityLabel: `English ${label}`,
        activityTitle: prompt,
        activityResource: englishPracticeDraftResource(
          this.workspaceUrl, this.practiceType, this.selectedPromptId
        )
      }
    })
  }

  private renderHistoryModule (view: 'history' | 'drafts') {
    return html`
      <questionaire-english-practice-history
        .view=${view}
        .attempts=${this.attempts}
        .drafts=${this.drafts}
        .loadingAttempts=${this.loadingAttempts}
        .loadingDrafts=${this.loadingDrafts}
        .historyFilter=${this.historyFilter}
        .feedbackScore=${(feedback: EssayFeedback) => this.feedbackScore(feedback)}
        .promptForDraft=${(draft: EnglishPracticeDraft) => this.promptForDraft(draft)}
        .onBack=${() => {
          this.showHistory = false
          this.showDrafts = false
        }}
        .onFilter=${(filter: 'all' | EnglishPracticeType) => { this.historyFilter = filter }}
        .onReview=${(attempt: EnglishPracticeAttempt) => { void this.continueAttempt(attempt) }}
        .onContinue=${(draft: EnglishPracticeDraft) => { void this.continueDraft(draft) }}
      ></questionaire-english-practice-history>
    `
  }

  private renderReadingPromptCard () {
    if (!this.selectedPromptRequiresReading) return nothing
    return html`
      <aside class="english-reading-card" aria-label="Reading text">
        <strong>Reading text</strong>
        ${this.selectedReading
          ? html`
            <p>Use this sample text to find evidence for your response.</p>
            <button type="button" @click=${this.openReading} ?disabled=${this.readingLoading}>
              ${this.readingLoading ? 'Loading text…' : 'Read the text'}
            </button>
          `
          : html`<p>This prompt expects you to refer to a story or text you have read.</p>`}
      </aside>
    `
  }

  private renderReadingDialog () {
    const reading = this.selectedReading
    if (!this.readingOpen || !reading) return nothing
    return html`
      <div class="english-reading-backdrop" @click=${(event: Event) => {
        if (event.target === event.currentTarget) this.closeReading()
      }}>
        <section class="english-reading-dialog" role="dialog" aria-modal="true"
          aria-labelledby="english-reading-title">
          <header>
            <div>
              <span class="english-practice-label">Source reading</span>
              <h2 id="english-reading-title">${reading.title}</h2>
              <p>By ${reading.author}</p>
            </div>
            <button type="button" aria-label="Close reading" @click=${this.closeReading}>×</button>
          </header>
          ${this.readingLoading ? html`<p role="status">Loading the reading…</p>` : nothing}
          ${this.readingError ? html`<p class="english-practice-error" role="alert">${this.readingError}</p>` : nothing}
          ${this.readingText ? html`<div class="english-reading-text">${this.readingText}</div>` : nothing}
          <footer>
            <small>${reading.note}</small>
            <a href=${reading.sourceUrl} target="_blank" rel="noopener noreferrer">View source</a>
          </footer>
        </section>
      </div>
    `
  }

  private renderParagraphPractice () {
    return html`
      <main class="english-paragraph-practice">
        <aside class="english-paragraph-sidebar" aria-label="Paragraph practice instructions">
          <span class="english-practice-eyebrow">Paragraph practice</span>
          ${this.selectedPromptId === customParagraphPromptId && this.canEditPrompt ? html`
            <h1>Your own question</h1>
            <label class="english-custom-prompt">
              <span>Paragraph question</span>
              <questionaire-pane-formatted-text-editor .value=${this.customParagraphPrompt}
                placeholder="Enter your paragraph question"
                .disabled=${this.loading || this.loadingDraft || this.customDraftLoadFailed}
                @questionaire-formatted-text-input=${(event: CustomEvent<{ value: string }>) => {
                  this.customParagraphPrompt = event.detail.value
                  this.scheduleDraftSave()
                }}></questionaire-pane-formatted-text-editor>
              <questionaire-pane-formatting-toolbar .formats=${['bold', 'italic', 'bullet']}></questionaire-pane-formatting-toolbar>
            </label>
            <p>Your question and paragraph share one custom draft, saved to your Pod.</p>
          ` : html`${this.renderParagraphPrompt()}`}
          <p>Write a clear, well-structured paragraph responding to the question below.</p>
          <div class="english-paragraph-tags">
            <span>${this.selectedPromptCategory}</span>
            <span>${this.selectedPrompt.suggestedWordRange}</span>
            <select class="english-paragraph-grade-select" aria-label="Grade" .value=${String(this.grade)}
              ?disabled=${this.loading || this.loadingDraft || this.promptLocked || !this.canEditPrompt}
              @change=${(event: Event) => this.setGrade((event.target as HTMLSelectElement).value)}>
              ${[7, 8, 9, 10, 11, 12].map(grade => html`
                <option value=${String(grade)}>Grade ${grade}</option>
              `)}
            </select>
            <select class="english-paragraph-grade-select" aria-label="Question source" .value=${this.sourceFocus}
              ?disabled=${this.loading || this.loadingDraft || this.loadingGeneratedPrompts || this.promptLocked || !this.canEditPrompt}
              @change=${(event: Event) => { void this.setSourceFocus((event.target as HTMLSelectElement).value) }}>
              <option value="generic">Generic</option>
              ${this.grade === 10 ? html`<option value="animal-farm">Animal Farm</option>` : nothing}
            </select>
          </div>
          <div class="english-paragraph-stats">
            <div><strong>◷</strong><span><b>${this.selectedPrompt.suggestedMinutes}</b><small>Practice time</small></span></div>
            <div><strong>✎</strong><span><b>${this.selectedPrompt.suggestedWordRange}</b><small>Suggested length</small></span></div>
          </div>
          <div class="english-paragraph-feedback-note">
            <strong>✧</strong>
            <span>Feedback covers ideas, structure, evidence, vocabulary, sentences, grammar and critical thinking.</span>
          </div>
          ${this.renderReadingPromptCard()}
          <hr>
          <h2>Your response should include</h2>
          <ul class="english-paragraph-checklist">
            <li><span>✓</span>A clear topic sentence</li>
            <li><span>✓</span>At least two supporting reasons</li>
            <li><span>✓</span>A strong closing sentence</li>
          </ul>
          ${this.promptLocked ? nothing : html`
            <solid-ui-button variant="secondary" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft || this.loadingGeneratedPrompts || this.customDraftLoadFailed}
              @click=${this.chooseDifferentPrompt}>Generate a different prompt</solid-ui-button>
          `}
          ${this.selectedPromptId === customParagraphPromptId || this.promptLocked ? nothing : html`
            <solid-ui-button variant="secondary" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft}
              @click=${() => { void this.changePrompt(customParagraphPromptId) }}>Use your own question</solid-ui-button>
          `}
          <button type="button" class="english-practice-history-button english-paragraph-history-button"
            ?disabled=${this.loading || this.loadingDraft} @click=${this.assignToTracker}>
            <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
            Assign to study tracker
          </button>
        </aside>

        <section class="english-paragraph-editor" aria-labelledby="english-paragraph-response-heading">
          <header>
            <div>
              <span class="english-practice-eyebrow">Writing practice</span>
              <h2 id="english-paragraph-response-heading">Your response</h2>
            </div>
            <p class="english-practice-save-indicator ${this.saveStatusClass}" aria-live="polite">
              <span aria-hidden="true">${this.draftStatus === 'Saving to your Pod…' ? '◌' : this.draftStatus === 'Draft not saved.' ? '!' : '✓'}</span>
              ${this.draftStatus || 'Changes save automatically to your Pod'}
            </p>
          </header>
          ${!this.peelDismissed ? html`
            <aside class="english-paragraph-peel" aria-label="PEEL writing guide">
              <div class="english-peel-guide-heading">
                <div><span>Writing guide</span><h3>Build your paragraph with PEEL</h3></div>
                <button type="button" aria-label="Dismiss PEEL guide" @click=${this.dismissPeel}>×</button>
              </div>
              <ol>
                <li><strong>P</strong><span><b>Point</b>State your main idea.</span></li>
                <li><strong>E</strong><span><b>Evidence</b>Add a fact or example.</span></li>
                <li><strong>E</strong><span><b>Explain</b>Show how it supports your point.</span></li>
                <li><strong>L</strong><span><b>Link</b>Connect back to the question.</span></li>
              </ol>
              <p><b>Example:</b> Mobile phones can reduce concentration. Notifications distract students from lessons, making it harder to understand new information. Therefore, restricting phone use can create a more focused learning environment.</p>
            </aside>
          ` : nothing}
          <label class="english-paragraph-response-field" ?aria-busy=${this.loadingDraft}>
            <span class="sr-only">Your paragraph</span>
            <questionaire-pane-formatted-text-editor .value=${this.responseText}
              placeholder="Start with a clear topic sentence…"
              .disabled=${this.loading || this.loadingDraft}
              @questionaire-formatted-text-input=${(event: CustomEvent<{ value: string }>) => {
                this.responseText = event.detail.value
                this.feedback = undefined
                this.scheduleDraftSave()
              }}></questionaire-pane-formatted-text-editor>
            <questionaire-pane-formatting-toolbar .formats=${['bold', 'italic', 'bullet']}></questionaire-pane-formatting-toolbar>
          </label>
          <footer class="english-paragraph-editor-footer">
            <div class="english-paragraph-word-count">
              <span><b>${this.responseWordCount}</b> words</span>
              <span>Target ${this.selectedPrompt.suggestedWordRange}</span>
            </div>
            <div class="english-paragraph-editor-actions">
            ${this.promptLocked ? nothing : html`
              <button type="button" class="english-paragraph-save" ?disabled=${this.loading || this.loadingDraft || Boolean(this.pendingAttempt)}
                @click=${this.saveForLater}>
                Save for later
              </button>
            `}
            <button type="button" class="english-paragraph-submit" ?disabled=${this.loading || this.loadingDraft || Boolean(this.pendingAttempt) || !this.responseText.trim() || !this.endpoint}
              @click=${this.assess}>
              ${this.loading ? 'Submitting…' : 'Submit for feedback'} <span aria-hidden="true">→</span>
            </button>
            </div>
          </footer>
          ${this.error ? html`<p class="english-practice-error" role="alert">${this.error}</p>` : nothing}
        </section>
      </main>
    `
  }

  private renderParagraphFeedback (feedback: EssayFeedback) {
    const criteria = feedback.criterionFeedback ?? []
    const score = this.feedbackScore(feedback)
    const scoredCount = criteria.filter(item => item.score !== undefined).length
    const writingLabel = this.practiceType === 'essay' ? 'essay' : 'paragraph'
    return html`
      <main class="english-paragraph-feedback-view" aria-label=${`AI ${writingLabel} feedback`}>
        <section class="paragraph-feedback-summary" aria-labelledby="paragraph-feedback-heading">
          <div class="paragraph-feedback-summary-top">
            <div>
              <span class="paragraph-feedback-eyebrow"><icon-lucide-sparkles aria-hidden="true"></icon-lucide-sparkles> Feedback ready</span>
              <h1 id="paragraph-feedback-heading">Your ${writingLabel} feedback</h1>
              <p>${feedback.overallFeedback}</p>
            </div>
            ${score !== undefined ? html`
              <div class="paragraph-feedback-score" role="img"
                aria-label=${`Average score ${score} out of 100, based on ${scoredCount} scored ${scoredCount === 1 ? 'area' : 'areas'}`}>
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle class="score-track" cx="50" cy="50" r="44"></circle>
                  <circle class="score-value" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray=${`${score} 100`}></circle>
                </svg>
                <div><strong>${score}</strong><span>out of 100</span></div>
              </div>
            ` : nothing}
          </div>
          ${scoredCount ? html`
            <div class="paragraph-feedback-overview" aria-label="Scores by area">
              ${criteria.filter(item => item.score !== undefined).map(item => html`
                <div>
                  <div class="paragraph-feedback-overview-label">
                    <span>${item.criterion.split(':')[0]}</span>
                    <strong>${item.score}/${item.maxScore ?? 5}</strong>
                  </div>
                  <progress max=${item.maxScore ?? 5} value=${item.score ?? 0}
                    aria-label=${`${item.criterion.split(':')[0]} score`}></progress>
                </div>
              `)}
            </div>
          ` : nothing}
        </section>

        <section class="english-paragraph-submission" aria-label="Question">
          <div>
            <span class="english-practice-label">Question</span>
            <h2>${this.feedbackAttempt?.prompt ?? this.selectedPrompt.prompt}</h2>
          </div>
          <button type="button" class="english-practice-history-button" ?disabled=${this.loading} @click=${this.retryParagraph}>
            Try again
          </button>
          ${this.feedbackAttempt ? html`
            <button type="button" class="english-practice-history-button" ?disabled=${this.loading || this.loadingSentenceWorkshop}
              @click=${this.openSentenceWorkshop}>
              ${this.loadingSentenceWorkshop ? 'Loading sentence workshop…'
                : this.sentenceWorkshopAttempt ? 'Resume sentence workshop' : 'Analyze sentences'}
            </button>
          ` : nothing}
        </section>
        ${this.feedbackAttempt ? html`
          <details class="english-practice-submitted-writing" ?open=${this.reviewingSavedAttempt}>
            <summary>View your ${writingLabel}</summary>
            <div>
              <h2>Your ${writingLabel}</h2>
              <p>${this.feedbackAttempt.response}</p>
            </div>
          </details>
        ` : nothing}
        ${this.error ? html`<p class="english-practice-error" role="alert">${this.error}</p>` : nothing}

        <div class="paragraph-feedback-insights">
          <section class="paragraph-feedback-insight strengths">
            <header>
              <span class="paragraph-feedback-icon"><icon-lucide-star aria-hidden="true"></icon-lucide-star></span>
              <div><h2>What’s working</h2><p>Your strengths</p></div>
            </header>
            ${feedback.strengths.length ? html`<ul>${feedback.strengths.map(item => html`<li>${item}</li>`)}</ul>` : html`<p>No strengths were provided.</p>`}
          </section>
          <section class="paragraph-feedback-insight improvements">
            <header>
              <span class="paragraph-feedback-icon"><icon-lucide-lightbulb aria-hidden="true"></icon-lucide-lightbulb></span>
              <div><h2>Priority improvements</h2><p>What to work on next</p></div>
            </header>
            ${feedback.areasToImprove.length ? html`<ul>${feedback.areasToImprove.map(item => html`<li>${item}</li>`)}</ul>` : html`<p>No improvements were provided.</p>`}
          </section>
        </div>

        ${criteria.length ? html`
          <section class="paragraph-feedback-rubric" aria-labelledby="paragraph-rubric-heading">
            <header>
              <div>
                <span class="paragraph-feedback-eyebrow">Detailed feedback</span>
                <h2 id="paragraph-rubric-heading">Your rubric breakdown</h2>
                <p>Evidence from your writing and a practical next step for each area.</p>
              </div>
              <span class="paragraph-feedback-count">${criteria.length} ${criteria.length === 1 ? 'area' : 'areas'} reviewed</span>
            </header>
            <div class="paragraph-feedback-rubric-grid">
              ${criteria.map((item, index) => {
                const [title, ...description] = item.criterion.split(':')
                return html`
                  <article class="paragraph-feedback-criterion">
                    <header>
                      <span class="paragraph-feedback-number">${index + 1}</span>
                      <div><h3>${title}</h3>${description.length ? html`<p>${description.join(':').trim()}</p>` : nothing}</div>
                      ${item.score !== undefined ? html`<strong>${item.score}<small>/${item.maxScore ?? 5}</small></strong>` : nothing}
                    </header>
                    ${item.score !== undefined ? html`
                      <progress max=${item.maxScore ?? 5} value=${item.score} aria-label=${`${title} score`}></progress>
                    ` : nothing}
                    <p class="paragraph-feedback-assessment">${item.assessment}</p>
                    ${item.evidence ? html`
                      <div class="paragraph-feedback-detail evidence">
                        <icon-lucide-pen-line aria-hidden="true"></icon-lucide-pen-line>
                        <div><h4>Evidence from your writing</h4><p>${item.evidence}</p></div>
                      </div>
                    ` : nothing}
                    ${item.nextStep ? html`
                      <div class="paragraph-feedback-detail next-step">
                        <icon-lucide-lightbulb aria-hidden="true"></icon-lucide-lightbulb>
                        <div><h4>Try this next</h4><p>${item.nextStep}</p></div>
                      </div>
                    ` : nothing}
                    ${item.exampleRevision ? html`
                      <div class="paragraph-feedback-detail evidence">
                        <icon-lucide-pen-line aria-hidden="true"></icon-lucide-pen-line>
                        <div><h4>Example improvement</h4><p>${item.exampleRevision}</p></div>
                      </div>
                    ` : nothing}
                  </article>
                `
              })}
            </div>
          </section>
        ` : nothing}
        ${feedback.nextChallenge ? html`
          <section class="paragraph-feedback-challenge" aria-labelledby="paragraph-challenge-heading">
            <span class="paragraph-feedback-icon"><icon-lucide-arrow-right aria-hidden="true"></icon-lucide-arrow-right></span>
            <div><h2 id="paragraph-challenge-heading">Your next challenge</h2><p>${feedback.nextChallenge}</p></div>
          </section>
        ` : nothing}
      </main>
    `
  }

  private renderEssayPractice () {
    return html`
      <main class="english-paragraph-practice english-essay-practice">
        <aside class="english-paragraph-sidebar" aria-label="Essay practice instructions">
          <span class="english-practice-eyebrow">Essay practice</span>
          ${this.selectedPromptId === customEssayPromptId && this.canEditPrompt ? html`
            <h1>Your own question</h1>
            <label class="english-custom-prompt">
              <span>Essay question</span>
              <questionaire-pane-formatted-text-editor .value=${this.customEssayPrompt}
                placeholder="Enter your essay question"
                .disabled=${this.loading || this.loadingDraft || this.customDraftLoadFailed}
                @questionaire-formatted-text-input=${(event: CustomEvent<{ value: string }>) => {
                  this.customEssayPrompt = event.detail.value
                  this.scheduleDraftSave()
                }}></questionaire-pane-formatted-text-editor>
              <questionaire-pane-formatting-toolbar .formats=${['bold', 'italic', 'bullet']}></questionaire-pane-formatting-toolbar>
            </label>
            <p>Your question and essay share one custom draft, saved to your Pod.</p>
          ` : html`<h1>${this.selectedPrompt.prompt || 'Question set by the creator'}</h1>`}
          <p>Develop a clear, organised essay with a strong argument, relevant evidence and detailed explanation.</p>
          <div class="english-paragraph-tags">
            <span>${this.selectedPromptCategory}</span>
            <span>${this.selectedPrompt.suggestedWordRange}</span>
            <select class="english-paragraph-grade-select" aria-label="Grade" .value=${String(this.grade)}
              ?disabled=${this.loading || this.loadingDraft || this.promptLocked || !this.canEditPrompt}
              @change=${(event: Event) => this.setGrade((event.target as HTMLSelectElement).value)}>
              ${[7, 8, 9, 10, 11, 12].map(grade => html`<option value=${String(grade)}>Grade ${grade}</option>`)}
            </select>
            <select class="english-paragraph-grade-select" aria-label="Question source" .value=${this.sourceFocus}
              ?disabled=${this.loading || this.loadingDraft || this.loadingGeneratedPrompts || this.promptLocked || !this.canEditPrompt}
              @change=${(event: Event) => { void this.setSourceFocus((event.target as HTMLSelectElement).value) }}>
              <option value="generic">Generic</option>
              ${this.grade === 10 ? html`<option value="animal-farm">Animal Farm</option>` : nothing}
            </select>
          </div>
          <div class="english-paragraph-stats">
            <div><strong>◷</strong><span><b>${this.selectedPrompt.suggestedMinutes}</b><small>Practice time</small></span></div>
            <div><strong>✎</strong><span><b>${this.selectedPrompt.suggestedWordRange}</b><small>Suggested length</small></span></div>
          </div>
          <div class="english-paragraph-feedback-note">
            <strong>✧</strong>
            <span>Feedback covers your argument, structure, evidence, vocabulary, sentences, grammar and critical thinking.</span>
          </div>
          ${this.renderReadingPromptCard()}
          <hr>
          <h2>Your essay should include</h2>
          <ul class="english-paragraph-checklist">
            <li><span>✓</span>A clear thesis or main contention</li>
            <li><span>✓</span>Organised paragraphs with evidence and explanation</li>
            <li><span>✓</span>A conclusion that reinforces your main ideas</li>
          </ul>
          ${this.promptLocked ? nothing : html`
            <solid-ui-button variant="secondary" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft || this.loadingGeneratedPrompts || this.customDraftLoadFailed}
              @click=${this.chooseDifferentPrompt}>Generate a different prompt</solid-ui-button>
          `}
          ${this.selectedPromptId === customEssayPromptId || this.promptLocked ? nothing : html`
            <solid-ui-button variant="secondary" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft}
              @click=${() => { void this.changePrompt(customEssayPromptId) }}>Use your own question</solid-ui-button>
          `}
          <button type="button" class="english-practice-history-button english-paragraph-history-button"
            ?disabled=${this.loading || this.loadingDraft} @click=${this.assignToTracker}>
            <icon-lucide-calendar-plus aria-hidden="true"></icon-lucide-calendar-plus>
            Assign to study tracker
          </button>
        </aside>
        <section class="english-paragraph-editor" aria-labelledby="english-essay-response-heading">
          <header>
            <div>
              <span class="english-practice-eyebrow">Essay writing practice</span>
              <h2 id="english-essay-response-heading">Your essay</h2>
            </div>
            <p class="english-practice-save-indicator ${this.saveStatusClass}" aria-live="polite">
              <span aria-hidden="true">${this.draftStatus === 'Saving to your Pod…' ? '◌' : this.draftStatus === 'Draft not saved.' ? '!' : '✓'}</span>
              ${this.draftStatus || 'Changes save automatically to your Pod'}
            </p>
          </header>
          ${!this.peelDismissed ? html`
            <aside class="english-paragraph-peel" aria-label="Essay writing guide">
              <div class="english-peel-guide-heading">
                <div><span>Writing guide</span><h3>Plan, develop and revise your essay</h3></div>
                <button type="button" aria-label="Dismiss essay guide" @click=${this.dismissPeel}>×</button>
              </div>
              <ol>
                <li><strong>1</strong><span><b>Plan</b>Choose your contention and ideas.</span></li>
                <li><strong>2</strong><span><b>Develop</b>Use evidence and explain its meaning.</span></li>
                <li><strong>3</strong><span><b>Connect</b>Link each paragraph to the question.</span></li>
                <li><strong>4</strong><span><b>Revise</b>Check clarity, grammar and structure.</span></li>
              </ol>
              <p>Use your introduction to answer the question, then build each body paragraph around one main idea before bringing your argument together in the conclusion.</p>
            </aside>
          ` : nothing}
          <label class="english-paragraph-response-field" ?aria-busy=${this.loadingDraft}>
            <span class="sr-only">Your essay</span>
            <questionaire-pane-formatted-text-editor .value=${this.responseText}
              placeholder="Start with your contention or thesis…"
              .disabled=${this.loading || this.loadingDraft || (this.selectedPromptId === customEssayPromptId && this.customDraftLoadFailed)}
              @questionaire-formatted-text-input=${(event: CustomEvent<{ value: string }>) => {
                this.responseText = event.detail.value
                this.feedback = undefined
                this.scheduleDraftSave()
              }}></questionaire-pane-formatted-text-editor>
            <questionaire-pane-formatting-toolbar .formats=${['bold', 'italic', 'bullet']}></questionaire-pane-formatting-toolbar>
          </label>
          <footer class="english-paragraph-editor-footer">
            <div class="english-paragraph-word-count">
              <span><b>${this.responseWordCount}</b> words</span>
              <span>Target ${this.selectedPrompt.suggestedWordRange}</span>
            </div>
            <div class="english-paragraph-editor-actions">
            ${this.promptLocked ? nothing : html`
              <button type="button" class="english-paragraph-save" ?disabled=${this.loading || this.loadingDraft || (this.selectedPromptId === customEssayPromptId && this.customDraftLoadFailed) || Boolean(this.pendingAttempt)}
                @click=${this.saveForLater}>
                Save for later
              </button>
            `}
            <button type="button" class="english-paragraph-submit" ?disabled=${this.loading || this.loadingDraft || (this.selectedPromptId === customEssayPromptId && this.customDraftLoadFailed) || Boolean(this.pendingAttempt) || !this.responseText.trim() || !this.selectedPrompt.prompt.trim() || !this.endpoint}
              @click=${this.assess}>
              ${this.loading ? 'Submitting…' : 'Submit for feedback'} <span aria-hidden="true">→</span>
            </button>
            </div>
          </footer>
          ${this.error ? html`<p class="english-practice-error" role="alert">${this.error}</p>` : nothing}
          ${((this.selectedPromptId === customEssayPromptId || this.selectedPromptId === customParagraphPromptId) &&
            this.customDraftLoadFailed)
            ? html`<button type="button" ?disabled=${this.loadingDraft} @click=${this.loadCurrentDraft}>Retry loading your custom draft</button>`
            : nothing}
        </section>
      </main>
    `
  }

  render () {
    const feedbackAttempt = this.feedbackAttempt
    const showWorkshop = this.showSentenceWorkshop && feedbackAttempt !== undefined
    return html`
      <main class="english-practice-shell">
        ${this.practiceType === 'paragraph' && !this.showHistory ? nothing : html`
          <header class="english-practice-header">
            <div>
              <span class="english-practice-eyebrow">English</span>
              <h1>Practice English</h1>
              <p>Build confidence with short, focused practice sessions.</p>
            </div>
          </header>
        `}

        ${this.showDrafts
          ? this.renderHistoryModule('drafts')
          : this.showHistory
            ? this.renderHistoryModule('history')
          : this.practiceType === 'paragraph'
            ? (this.initialReview && (this.loadingAttempts || this.reviewError)
                ? html`<p role=${this.loadingAttempts ? 'status' : 'alert'}>${this.loadingAttempts ? 'Loading your last paragraph attempt…' : this.reviewError}</p>`
                : showWorkshop
                ? html`
                  ${this.workshopSaveError ? html`<p class="english-practice-error" role="alert">${this.workshopSaveError}</p>` : nothing}
                  <button type="button" class="english-practice-history-button" @click=${this.leaveSentenceWorkshop}>Back to paragraph feedback</button>
                  <questionaire-sentence-workshop
                    .endpoint=${this.endpoint}
                    .paragraph=${feedbackAttempt.response}
                    .assignment=${feedbackAttempt.prompt}
                    .grade=${this.grade}
                    .paragraphFeedback=${this.feedback}
                    .initialAttempt=${this.sentenceWorkshopAttempt}
                    @questionaire-sentence-workshop-progress=${(event: CustomEvent<SentenceWorkshopCompletedDetail>) =>
                      this.queueWorkshopProgress(event.detail)}
                    @questionaire-sentence-workshop-reviewed=${(event: CustomEvent<SentenceWorkshopCompletedDetail>) =>
                      this.queueWorkshopProgress(event.detail, true)}
                    @questionaire-sentence-workshop-completed=${(event: CustomEvent<SentenceWorkshopCompletedDetail>) =>
                      { void this.finishSentenceWorkshop(event) }}
                  ></questionaire-sentence-workshop>`
                : this.feedback ? this.renderParagraphFeedback(this.feedback) : this.renderParagraphPractice())
            : (this.feedback ? this.renderParagraphFeedback(this.feedback) : this.renderEssayPractice())}
      </main>
      ${this.renderReadingDialog()}
    `
  }
}
