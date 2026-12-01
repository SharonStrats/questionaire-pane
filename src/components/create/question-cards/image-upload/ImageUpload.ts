import { consume } from '@lit/context'
import { html } from 'lit'
import { property, state } from 'lit/decorators.js'
import { type NamedNode } from 'rdflib'
import { customElement, WebComponent } from 'solid-ui'
import { questionaireContext, type QuestionaireContext } from '../../../../context'
import { prepareQuestionImage, uploadQuestionImage } from '../../../../service/imageUpload'
import { createQuestionaireLogic } from '../../../../service/questionaireLogic'
import styles from './ImageUpload.styles.css'
import '../../../take/question-image/QuestionImage'

@customElement('questionaire-pane-create-question-image-upload')
export default class QuestionairePaneCreateQuestionImageUpload extends WebComponent {
  static styles = styles

  @consume({ context: questionaireContext, subscribe: true })
  accessor questionaire: QuestionaireContext = undefined as unknown as QuestionaireContext

  @property({ attribute: false })
  accessor question: NamedNode | null = null

  @property({ type: String })
  accessor image = ''

  private previewUrl = ''
  private fileName = ''

  @state()
  private accessor uploading = false

  @state()
  private accessor errorMessage = ''

  disconnectedCallback () {
    super.disconnectedCallback()
    this.revokePreviewUrl()
  }

  private revokePreviewUrl () {
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl)
      this.previewUrl = ''
    }
  }

  private async saveImageFile (file: File) {
    if (this.uploading) return
    const store = this.questionaire?.store
    const question = this.question
    this.uploading = true
    this.errorMessage = ''
    try {
      if (!store || !question) {
        throw new Error('Open a question before adding an image.')
      }
      const preparedFile = await prepareQuestionImage(file)
      this.revokePreviewUrl()
      this.fileName = preparedFile.name
      this.previewUrl = URL.createObjectURL(preparedFile)
      this.requestUpdate()
      const image = await uploadQuestionImage(store, question, preparedFile)
      await createQuestionaireLogic(store).updateQuestionImage({ question, image })
      this.image = image
      this.dispatchEvent(new CustomEvent('questionaire-question-image-changed', {
        bubbles: true,
        composed: true,
        detail: { image }
      }))
    } catch (error) {
      this.errorMessage = error instanceof Error
        ? error.message
        : 'Unable to convert or upload this image. Try exporting it as JPEG.'
      this.requestUpdate()
      this.dispatchEvent(new CustomEvent('questionaire-question-image-error', {
        bubbles: true,
        composed: true,
        detail: { error }
      }))
    } finally {
      this.uploading = false
    }
  }

  private handleDrop (event: DragEvent) {
    event.preventDefault()
    if (this.uploading) return
    const transfer = event.dataTransfer
    const file = transfer?.files?.[0] ??
      Array.from(transfer?.items ?? []).find(item => item.kind === 'file')?.getAsFile()
    if (file) {
      void this.saveImageFile(file)
    } else {
      this.errorMessage = 'This drop did not contain an image file. Save the image from Messages, then drop the saved file here or choose it below.'
      this.dispatchEvent(new CustomEvent('questionaire-question-image-error', {
        bubbles: true,
        composed: true,
        detail: { error: new Error(this.errorMessage) }
      }))
    }
  }

  private handleFileChange (event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0]
    if (file) {
      void this.saveImageFile(file)
    }
  }

  render () {
    const preview = this.previewUrl || this.image
    return html`
      <div class="questionaire-pane-create-question-image-upload" aria-busy=${String(this.uploading)}>
        <label>Image <span>(optional)</span></label>
        <label
          class="questionaire-pane-create-question-image-upload-control"
          @dragover=${(event: DragEvent) => { event.preventDefault() }}
          @drop=${this.handleDrop}
        >
          <input type="file" accept="image/*,.heic,.heif" ?disabled=${this.uploading} @change=${this.handleFileChange} />
          <span>${this.uploading ? 'Preparing and uploading image…' : 'Drop an image here or choose a file (including HEIC)'}</span>
        </label>
        ${this.errorMessage ? html`<p class="image-upload-error" role="alert">${this.errorMessage}</p>` : html``}
        ${preview
          ? html`
            <div class="questionaire-pane-question-image-preview">
              <questionaire-pane-take-question-image
                .src=${preview}
                .fetcher=${this.questionaire?.store?.fetcher ?? null}
              ></questionaire-pane-take-question-image>
              ${this.fileName ? html`<span>${this.fileName}</span>` : html``}
            </div>
          `
          : html``}
      </div>
    `
  }
}
