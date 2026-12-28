import { html, nothing } from 'lit'
import { customElement, showDialog, WebComponent } from 'solid-ui'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import { property, state } from 'lit/decorators.js'
import type { LiveStore, NamedNode } from 'rdflib'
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
import { recordWorkspaceCatalogChange } from '../../../service/workspaceCatalog'
import {
  englishPracticeDraftResource,
  loadEnglishPracticeAttempts,
  loadEnglishPracticeDraft,
  loadEnglishPracticeDrafts,
  deleteEnglishPracticeDraft,
  saveEnglishPracticeAttempt,
  saveEnglishPracticeDraft,
  type EnglishPracticeAttempt,
  type EnglishPracticeDraft,
  type EnglishPracticeType
} from '../../../service/englishPracticePersistence'
import StudyPlannerAddDialog from '../study-planner/StudyPlannerAddDialog'

import '~icons/lucide/book-open'
import '~icons/lucide/sparkles'
import '~icons/lucide/star'
import '~icons/lucide/lightbulb'
import '~icons/lucide/pen-line'
import '~icons/lucide/arrow-right'
import '~icons/lucide/calendar-plus'

const customEssayPromptId = 'custom'
const customParagraphPromptId = 'custom-paragraph'
type EnglishSourceFocus = 'generic' | 'animal-farm'
type PracticePrompt = {
  id: string
  category: string
  title?: string
  prompt: string
  suggestedWordRange: string
  suggestedMinutes: string
  requiresSourceText: boolean
  readingId?: 'the-open-window' | 'the-telltale-heart'
  theme?: string
}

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

  @property({ type: String })
  accessor initialPracticeType: EnglishPracticeType = 'paragraph'

  @property({ type: String })
  accessor initialPromptId = ''

  @property({ type: String })
  accessor initialPromptText = ''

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

  connectedCallback (): void {
    super.connectedCallback()
    this.practiceType = this.initialPracticeType
    if (this.initialPromptId === customParagraphPromptId && this.initialPromptText) {
      this.customParagraphPrompt = this.initialPromptText
    }
    const isCustomPrompt = this.initialPromptId === customParagraphPromptId || this.initialPromptId === customEssayPromptId
    this.selectedPromptId = this.initialPromptId && (isCustomPrompt || this.prompts.some(prompt => prompt.id === this.initialPromptId))
      ? this.initialPromptId
      : this.prompts[0].id
    this.peelDismissed = localStorage.getItem('english-peel-instructions-dismissed') === 'true'
    void this.loadCurrentDraft()
  }

  disconnectedCallback (): void {
    super.disconnectedCallback()
    if (this.draftTimer) clearTimeout(this.draftTimer)
    this.draftTimer = undefined
    this.draftLoadGeneration++
  }

  private get filteredAttempts (): EnglishPracticeAttempt[] {
    return this.historyFilter === 'all'
      ? this.attempts
      : this.attempts.filter(attempt => attempt.practiceType === this.historyFilter)
  }

  private feedbackScore (feedback: EssayFeedback): number | undefined {
    const scores = feedback.criterionFeedback
      ?.map(item => item.score)
      .filter((score): score is number => score !== undefined)
    if (!scores?.length) return undefined
    return Math.round(scores.reduce((total, score) => total + score, 0) / scores.length * 20)
  }

  private attemptWordCount (attempt: EnglishPracticeAttempt): number {
    return attempt.response.trim() ? attempt.response.trim().split(/\s+/).length : 0
  }

  private draftWordCount (draft: EnglishPracticeDraft): number {
    return draft.response.trim() ? draft.response.trim().split(/\s+/).length : 0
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
      await this.changePrompt(this.practiceType === 'paragraph' ? englishParagraphPrompts[0].id : englishEssayPrompts[0].id)
      return
    }
    if (value === 'animal-farm' && this.grade === 10) {
      this.sourceFocus = 'animal-farm'
      this.generatedPrompts = []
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
    const operation = saveEnglishPracticeDraft(this.store, this.user, this.workspaceUrl, {
      practiceType, promptId, response, updatedAt, ...(prompt === undefined ? {} : { prompt })
    })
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
        this.store, this.user, this.workspaceUrl, practiceType, promptId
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
      this.draftStatus = draft ? 'Draft restored from your Pod.' : 'Draft saves automatically to your Pod.'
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

  private async flushPendingSave (): Promise<boolean> {
    try {
      await this.flushDraft()
      if (this.pendingAttempt) await this.persistPendingAttempt()
      return true
    } catch {
      return false
    }
  }

  private async changePrompt (promptId: string): Promise<void> {
    if (promptId === this.selectedPromptId) return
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

  private async showSavedDrafts (): Promise<void> {
    if (!await this.flushPendingSave()) return
    if (!this.store || !this.user || !this.workspaceUrl) {
      this.error = 'Your Pod is not ready to load English drafts.'
      return
    }
    this.loadingDrafts = true
    this.error = ''
    try {
      this.drafts = await loadEnglishPracticeDrafts(this.store, this.user, this.workspaceUrl)
      this.showDrafts = true
      this.showHistory = false
    } catch (error) {
      this.error = `Unable to load your English drafts from your Pod: ${error instanceof Error ? error.message : String(error)}`
    } finally {
      this.loadingDrafts = false
    }
  }

  private async saveForLater (): Promise<void> {
    if (!this.responseText.trim() &&
        !(this.practiceType === 'essay' && this.customEssayPrompt.trim()) &&
        !(this.practiceType === 'paragraph' && this.customParagraphPrompt.trim())) return
    this.draftDirty = true
    try {
      await this.flushDraft()
      this.draftStatus = 'Draft saved to your Pod. You can continue it later.'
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
      this.pendingAttempt = undefined
      this.error = await recordWorkspaceCatalogChange(this.store, this.user, { attempt: saved }, this.workspaceUrl) ?? ''
    } catch (error) {
      this.error = `Feedback is available, but this English attempt was not saved to your Pod: ${error instanceof Error ? error.message : String(error)}`
      throw error
    }
  }

  private async continueAttempt (attempt: EnglishPracticeAttempt): Promise<void> {
    if (!await this.flushPendingSave()) return
    this.practiceType = attempt.practiceType
    this.grade = attempt.grade ?? 9
    this.selectedPromptId = attempt.promptId
    if (attempt.practiceType === 'essay' && attempt.promptId === customEssayPromptId) {
      this.customEssayPrompt = attempt.prompt
    }
    if (attempt.practiceType === 'paragraph' && attempt.promptId === customParagraphPromptId) {
      this.customParagraphPrompt = attempt.prompt
    }
    this.responseText = attempt.practiceType === 'paragraph' ? '' : attempt.response
    this.feedbackAttempt = attempt
    this.feedback = attempt.feedback
    this.showHistory = false
    if (attempt.practiceType === 'essay') this.scheduleDraftSave()
  }

  private get responseWordCount (): number {
    return this.responseText.trim() ? this.responseText.trim().split(/\s+/).length : 0
  }

  private async chooseDifferentPrompt (): Promise<void> {
    if (this.sourceFocus === 'animal-farm' && this.practiceType === 'paragraph') {
      // Cycle the curated questions first; after the last one, ask the AI for more.
      const prompts = this.prompts
      const currentIndex = prompts.findIndex(prompt => prompt.id === this.selectedPromptId)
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
      const currentIndex = this.generatedPrompts.findIndex(prompt => prompt.id === this.selectedPromptId)
      const nextPrompt = this.generatedPrompts[(currentIndex + 1) % this.generatedPrompts.length]
      if (nextPrompt) await this.changePrompt(nextPrompt.id)
      return
    }
    const currentIndex = this.prompts.findIndex(prompt => prompt.id === this.selectedPromptId)
    const nextPrompt = this.prompts[(currentIndex + 1) % this.prompts.length]
    if (nextPrompt) await this.changePrompt(nextPrompt.id)
  }

  private async retryParagraph (): Promise<void> {
    if (!await this.flushPendingSave()) return
    this.responseText = ''
    this.feedback = undefined
    this.feedbackAttempt = undefined
    this.scheduleDraftSave()
  }

  private async assess (): Promise<void> {
    if (!this.endpoint || !this.responseText.trim() || !this.selectedPrompt.prompt.trim() || this.pendingAttempt || this.loading) return
    this.loading = true
    try {
      if (!await this.flushPendingSave()) return
      this.error = ''
      this.feedback = undefined
      const response = this.responseText
      const paragraphCount = response.trim().split(/\n\s*\n/).filter(Boolean).length || 1
      const sourceText = await this.ensureReadingText()
      const rubric = this.practiceType === 'essay'
        ? [
            { criterion: 'Ideas and content: a clear, thoughtful contention that responds directly to the task', points: 5 },
            { criterion: 'Structure: a logical introduction, developed body paragraphs and effective conclusion', points: 5 },
            { criterion: 'Evidence and examples: relevant evidence is integrated, explained and connected to the argument', points: 5 },
            { criterion: 'Vocabulary: precise, varied language appropriate to the audience and purpose', points: 5 },
            { criterion: 'Sentence construction: clear, controlled and appropriately varied sentences', points: 5 },
            { criterion: 'Grammar and punctuation: accurate spelling, grammar, punctuation and sentence conventions', points: 5 },
            { criterion: 'Critical thinking: insightful explanation, analysis and evaluation of the topic or text', points: 5 }
          ]
        : [
            { criterion: 'Ideas and content: relevant, clear and sufficiently developed ideas', points: 5 },
            this.isAnimalFarmParagraph
              ? { criterion: animalFarmParagraphStructureCriterion, points: 5 }
              : { criterion: 'Structure: logical organisation appropriate to the requested writing format', points: 5 },
            { criterion: 'Evidence and examples: relevant support that is specific and explained', points: 5 },
            { criterion: 'Vocabulary: appropriate, precise and varied language', points: 5 },
            { criterion: 'Sentence construction: clear, effective and appropriately varied sentences', points: 5 },
            { criterion: 'Grammar and punctuation: accurate spelling, grammar, punctuation and sentence conventions', points: 5 },
            { criterion: 'Critical thinking: explanation, analysis and evaluation appropriate to the task', points: 5 }
          ]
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
      try {
        await deleteEnglishPracticeDraft(
          this.store!, this.user!, this.workspaceUrl, this.practiceType, this.selectedPromptId
        )
      } catch (error) {
        this.error = `Feedback is available, but the submitted writing could not be removed from Saved drafts: ${error instanceof Error ? error.message : String(error)}`
      }
      this.pendingAttempt = {
        id: crypto.randomUUID(),
        practiceType: this.practiceType,
        grade: this.grade,
        promptId: this.selectedPromptId,
        prompt: this.selectedPrompt.prompt,
        response,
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

  private renderHistory () {
    const filteredAttempts = this.filteredAttempts
    const scoredAttempts = this.attempts
      .map(attempt => this.feedbackScore(attempt.feedback))
      .filter((score): score is number => score !== undefined)
    const averageScore = scoredAttempts.length
      ? Math.round(scoredAttempts.reduce((total, score) => total + score, 0) / scoredAttempts.length)
      : undefined
    return html`
      <section class="english-practice-history" aria-labelledby="english-attempts-heading">
        <div class="english-practice-history-heading">
          <div>
            <span class="english-practice-label">English learning history</span>
            <h2 id="english-attempts-heading">My English attempts</h2>
            <p>See what is improving and choose a response to revisit.</p>
          </div>
          <button type="button" @click=${() => { this.showHistory = false }}>Back to practice</button>
        </div>
        <div class="english-practice-history-stats" aria-label="English practice summary">
          <div>
            <strong>${this.attempts.length}</strong>
            <span>Total attempts</span>
          </div>
          <div>
            <strong>${averageScore ?? '—'}</strong>
            <span>Average score</span>
          </div>
          <div>
            <strong>${new Set(this.attempts.map(attempt => attempt.practiceType)).size}</strong>
            <span>Practice types</span>
          </div>
        </div>
        <div class="english-practice-history-toolbar">
          <div>
            <h3>Recent feedback</h3>
            <p>Your saved writing and feedback, stored privately in your Pod.</p>
          </div>
          <div class="english-practice-history-filters" role="group" aria-label="Filter attempts">
            ${(['all', 'paragraph', 'essay'] as const).map(filter => html`
              <button type="button" ?aria-pressed=${this.historyFilter === filter}
                class=${this.historyFilter === filter ? 'selected' : ''}
                @click=${() => { this.historyFilter = filter }}>
                ${filter === 'all' ? 'All' : filter === 'paragraph' ? 'Paragraph' : 'Essay'}
              </button>
            `)}
          </div>
        </div>
        ${this.loadingAttempts ? html`<p role="status">Loading your English attempts…</p>` : nothing}
        ${!this.loadingAttempts && this.attempts.length === 0
          ? html`<p>You do not have any saved English attempts yet. Get AI feedback on a paragraph or essay to start your history.</p>`
          : nothing}
        ${!this.loadingAttempts && this.attempts.length > 0 && filteredAttempts.length === 0
          ? html`<p>No attempts match this filter.</p>`
          : nothing}
        <div class="english-practice-attempt-list">
          ${filteredAttempts.map(attempt => {
            const score = this.feedbackScore(attempt.feedback)
            const strength = attempt.feedback.strengths[0] ?? 'Keep developing your response.'
            const nextStep = attempt.feedback.nextChallenge ??
              attempt.feedback.areasToImprove[0] ??
              'Review the feedback and try one more improvement.'
            return html`
              <article class="english-practice-attempt">
                <div class="english-practice-attempt-score" aria-label=${score === undefined ? 'Score unavailable' : `Score ${score} out of 100`}>
                  <strong>${score ?? '—'}</strong>
                  ${score === undefined ? nothing : html`<small>/100</small>`}
                </div>
                <div class="english-practice-attempt-main">
                  <div class="english-practice-attempt-meta">
                    <span class="english-practice-attempt-chip">${attempt.practiceType === 'paragraph' ? 'Paragraph practice' : 'Essay practice'}</span>
                    ${attempt.grade === undefined ? nothing : html`<span class="english-practice-attempt-chip">${`Grade ${attempt.grade}`}</span>`}
                    <span class="english-practice-attempt-chip">${this.attemptWordCount(attempt)} words</span>
                    <time datetime=${attempt.createdAt}>${new Date(attempt.createdAt).toLocaleString()}</time>
                  </div>
                  <h3>${attempt.prompt}</h3>
                  <div class="english-practice-attempt-insights">
                    <div class="strength">
                      <span>✧ Strength</span>
                      <p>${strength}</p>
                    </div>
                    <div class="next-step">
                      <span>♧ Next step</span>
                      <p>${nextStep}</p>
                    </div>
                  </div>
                </div>
                <button type="button" class="english-practice-review-button"
                  @click=${() => { void this.continueAttempt(attempt) }}>
                  Review feedback <span aria-hidden="true">›</span>
                </button>
              </article>
            `
          })}
        </div>
      </section>
    `
  }

  private renderDrafts () {
    return html`
      <section class="english-practice-history" aria-labelledby="english-drafts-heading">
        <div class="english-practice-history-heading">
          <div>
            <span class="english-practice-label">English learning drafts</span>
            <h2 id="english-drafts-heading">Saved drafts</h2>
            <p>Continue a paragraph or essay whenever you are ready.</p>
          </div>
          <button type="button" @click=${() => { this.showDrafts = false }}>Back to practice</button>
        </div>
        ${this.loadingDrafts ? html`<p role="status">Loading your saved drafts…</p>` : nothing}
        ${!this.loadingDrafts && this.drafts.length === 0
          ? html`<p>You do not have any saved drafts yet.</p>`
          : nothing}
        <div class="english-practice-attempt-list">
          ${this.drafts.map(draft => html`
            <article class="english-practice-attempt english-practice-draft">
              <div class="english-practice-attempt-main">
                <div class="english-practice-attempt-meta">
                  <span class="english-practice-attempt-chip">${draft.practiceType === 'paragraph' ? 'Paragraph draft' : 'Essay draft'}</span>
                  <span class="english-practice-attempt-chip">${this.draftWordCount(draft)} words</span>
                  <time datetime=${draft.updatedAt}>${new Date(draft.updatedAt).toLocaleString()}</time>
                </div>
                <h3>${draft.prompt ?? this.promptForDraft(draft)}</h3>
              </div>
              <button type="button" class="english-practice-review-button" @click=${() => { void this.continueDraft(draft) }}>
                Continue <span aria-hidden="true">›</span>
              </button>
            </article>
          `)}
        </div>
      </section>
    `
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
          ${this.selectedPromptId === customParagraphPromptId ? html`
            <h1>Your own question</h1>
            <label class="english-custom-prompt">
              <span>Paragraph question</span>
              <textarea rows="3" placeholder="Enter your paragraph question" .value=${this.customParagraphPrompt}
                ?disabled=${this.loading || this.loadingDraft || this.customDraftLoadFailed}
                @input=${(event: Event) => {
                  this.customParagraphPrompt = (event.target as HTMLTextAreaElement).value
                  this.scheduleDraftSave()
                }}></textarea>
            </label>
            <p>Your question and paragraph share one custom draft, saved to your Pod.</p>
          ` : html`<h1>${this.selectedPrompt.prompt}</h1>`}
          <p>Write a clear, well-structured paragraph responding to the question below.</p>
          <div class="english-paragraph-tags">
            <span>${this.selectedPromptCategory}</span>
            <span>${this.selectedPrompt.suggestedWordRange}</span>
            <select class="english-paragraph-grade-select" aria-label="Grade" .value=${String(this.grade)}
              ?disabled=${this.loading || this.loadingDraft}
              @change=${(event: Event) => this.setGrade((event.target as HTMLSelectElement).value)}>
              ${[7, 8, 9, 10, 11, 12].map(grade => html`
                <option value=${String(grade)}>Grade ${grade}</option>
              `)}
            </select>
            <select class="english-paragraph-grade-select" aria-label="Question source" .value=${this.sourceFocus}
              ?disabled=${this.loading || this.loadingDraft || this.loadingGeneratedPrompts}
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
          <button type="button" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft}
            @click=${this.chooseDifferentPrompt}>↻ <span>Generate a different prompt</span></button>
          ${this.selectedPromptId === customParagraphPromptId ? nothing : html`
            <button type="button" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft}
              @click=${() => { void this.changePrompt(customParagraphPromptId) }}>✎ <span>Use your own question</span></button>
          `}
          <button type="button" class="english-practice-history-button english-paragraph-history-button"
            ?disabled=${this.loadingAttempts} @click=${this.showAttempts}>
            ${this.loadingAttempts ? 'Loading attempts…' : `My English attempts${this.attempts.length ? ` (${this.attempts.length})` : ''}`}
          </button>
          <button type="button" class="english-practice-history-button english-paragraph-history-button"
            ?disabled=${this.loadingDrafts} @click=${this.showSavedDrafts}>
            ${this.loadingDrafts ? 'Loading drafts…' : `Saved drafts${this.drafts.length ? ` (${this.drafts.length})` : ''}`}
          </button>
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
            <p aria-live="polite">✓ Draft saves automatically to your Pod</p>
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
            <textarea rows="14" placeholder="Start with a clear topic sentence…" .value=${this.responseText}
              ?disabled=${this.loading || this.loadingDraft}
              @input=${(event: Event) => {
                this.responseText = (event.target as HTMLTextAreaElement).value
                this.feedback = undefined
                this.scheduleDraftSave()
              }}></textarea>
          </label>
          <footer class="english-paragraph-editor-footer">
            <div class="english-paragraph-word-count">
              <span><b>${this.responseWordCount}</b> words</span>
              <span>Target ${this.selectedPrompt.suggestedWordRange}</span>
            </div>
            <div class="english-paragraph-editor-actions">
            <button type="button" class="english-paragraph-save" ?disabled=${this.loading || this.loadingDraft || Boolean(this.pendingAttempt) || !this.responseText.trim()}
              @click=${this.saveForLater}>
              Save for later
            </button>
            <button type="button" class="english-paragraph-submit" ?disabled=${this.loading || this.loadingDraft || Boolean(this.pendingAttempt) || !this.responseText.trim() || !this.endpoint}
              @click=${this.assess}>
              ${this.loading ? 'Submitting…' : 'Submit for feedback'} <span aria-hidden="true">→</span>
            </button>
            </div>
          </footer>
          <p class="english-practice-save-status" role="status">${this.draftStatus}</p>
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
        </section>
        ${this.feedbackAttempt ? html`
          <details class="english-practice-submitted-writing">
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
          ${this.selectedPromptId === customEssayPromptId ? html`
            <h1>Your own question</h1>
            <label class="english-custom-prompt">
              <span>Essay question</span>
              <textarea rows="3" placeholder="Enter your essay question" .value=${this.customEssayPrompt}
                ?disabled=${this.loading || this.loadingDraft || this.customDraftLoadFailed}
                @input=${(event: Event) => {
                  this.customEssayPrompt = (event.target as HTMLTextAreaElement).value
                  this.scheduleDraftSave()
                }}></textarea>
            </label>
            <p>Your question and essay share one custom draft, saved to your Pod.</p>
          ` : html`<h1>${this.selectedPrompt.prompt}</h1>`}
          <p>Develop a clear, organised essay with a strong argument, relevant evidence and detailed explanation.</p>
          <div class="english-paragraph-tags">
            <span>${this.selectedPromptCategory}</span>
            <span>${this.selectedPrompt.suggestedWordRange}</span>
            <select class="english-paragraph-grade-select" aria-label="Grade" .value=${String(this.grade)}
              ?disabled=${this.loading || this.loadingDraft}
              @change=${(event: Event) => this.setGrade((event.target as HTMLSelectElement).value)}>
              ${[7, 8, 9, 10, 11, 12].map(grade => html`<option value=${String(grade)}>Grade ${grade}</option>`)}
            </select>
            <select class="english-paragraph-grade-select" aria-label="Question source" .value=${this.sourceFocus}
              ?disabled=${this.loading || this.loadingDraft || this.loadingGeneratedPrompts}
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
          <button type="button" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft}
            @click=${this.chooseDifferentPrompt}>↻ <span>Generate a different prompt</span></button>
          ${this.selectedPromptId === customEssayPromptId ? nothing : html`
            <button type="button" class="english-paragraph-prompt-button" ?disabled=${this.loading || this.loadingDraft}
              @click=${() => { void this.changePrompt(customEssayPromptId) }}>✎ <span>Use your own question</span></button>
          `}
          <button type="button" class="english-practice-history-button english-paragraph-history-button"
            ?disabled=${this.loadingAttempts} @click=${this.showAttempts}>
            ${this.loadingAttempts ? 'Loading attempts…' : `My English attempts${this.attempts.length ? ` (${this.attempts.length})` : ''}`}
          </button>
          <button type="button" class="english-practice-history-button english-paragraph-history-button"
            ?disabled=${this.loadingDrafts} @click=${this.showSavedDrafts}>
            ${this.loadingDrafts ? 'Loading drafts…' : `Saved drafts${this.drafts.length ? ` (${this.drafts.length})` : ''}`}
          </button>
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
            <p aria-live="polite">✓ Draft saves automatically to your Pod</p>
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
            <textarea rows="22" placeholder="Start with your contention or thesis…" .value=${this.responseText}
              ?disabled=${this.loading || this.loadingDraft || (this.selectedPromptId === customEssayPromptId && this.customDraftLoadFailed)}
              @input=${(event: Event) => {
                this.responseText = (event.target as HTMLTextAreaElement).value
                this.feedback = undefined
                this.scheduleDraftSave()
              }}></textarea>
          </label>
          <footer class="english-paragraph-editor-footer">
            <div class="english-paragraph-word-count">
              <span><b>${this.responseWordCount}</b> words</span>
              <span>Target ${this.selectedPrompt.suggestedWordRange}</span>
            </div>
            <div class="english-paragraph-editor-actions">
            <button type="button" class="english-paragraph-save" ?disabled=${this.loading || this.loadingDraft || (this.selectedPromptId === customEssayPromptId && this.customDraftLoadFailed) || Boolean(this.pendingAttempt) || !this.responseText.trim()}
              @click=${this.saveForLater}>
              Save for later
            </button>
            <button type="button" class="english-paragraph-submit" ?disabled=${this.loading || this.loadingDraft || (this.selectedPromptId === customEssayPromptId && this.customDraftLoadFailed) || Boolean(this.pendingAttempt) || !this.responseText.trim() || !this.selectedPrompt.prompt.trim() || !this.endpoint}
              @click=${this.assess}>
              ${this.loading ? 'Submitting…' : 'Submit for feedback'} <span aria-hidden="true">→</span>
            </button>
            </div>
          </footer>
          <p class="english-practice-save-status" role="status">${this.draftStatus}</p>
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
    return html`
      <main class="english-practice-shell">
        ${this.practiceType === 'paragraph' && !this.showHistory ? nothing : html`
          <header class="english-practice-header">
            <div>
              <span class="english-practice-eyebrow">English</span>
              <h1>Practice English</h1>
              <p>Build confidence with short, focused practice sessions.</p>
            </div>
            <button type="button" class="english-practice-history-button" ?disabled=${this.loadingAttempts}
              @click=${this.showAttempts}>
              ${this.loadingAttempts ? 'Loading attempts…' : `My English attempts${this.attempts.length ? ` (${this.attempts.length})` : ''}`}
            </button>
          </header>
        `}

        ${this.showDrafts
          ? this.renderDrafts()
          : this.showHistory
            ? this.renderHistory()
          : this.practiceType === 'paragraph'
            ? (this.feedback ? this.renderParagraphFeedback(this.feedback) : this.renderParagraphPractice())
            : (this.feedback ? this.renderParagraphFeedback(this.feedback) : this.renderEssayPractice())}
      </main>
      ${this.renderReadingDialog()}
    `
  }
}
