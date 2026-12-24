import { DocumentGenerationClient, type ExtractedDocument } from '../service/documentGenerationClient'
import {
  acceptPendingStudyCardReviews,
  createStudyCardReviews,
  duplicateStudyCardReviewIds,
  removeRejectedStudyCardReviews,
  replaceRejectedStudyCardReviews,
  summarizeStudyCardReviews,
  updateStudyCardReview,
  type StudyCardReview
} from '../service/studyCardReview'
import { serializeStudyDeck } from '../service/studyCardRdf'
import { saveAcceptedStudyDeck } from '../service/studyDeckPersistence'
import type { LiveStore, NamedNode } from 'rdflib'
import StudyCardConfirmDialog from './StudyCardConfirmDialog'
import './standalone-study-cards.css'
import '~icons/lucide/check'
import '~icons/lucide/sparkles'
import '~icons/lucide/upload'

interface DocumentGenerationContext {
  app: HTMLElement
  me: NamedNode
  endpoint: string
  store: LiveStore
  fileTitle: (filename: string) => string
  escapeHtml: (value: string) => string
  findStorageContainer: (me: NamedNode) => Promise<string | undefined>
  renderLibrary: (me: NamedNode) => Promise<void>
}

export function renderDocumentGeneration ({
  app, me, endpoint, store, fileTitle, escapeHtml, findStorageContainer, renderLibrary
}: DocumentGenerationContext): void {
    const section = document.createElement('section')
    section.className = 'questionnaire-create study-card-generator'
    section.innerHTML = '<header class="study-card-generator-header"></header><section class="study-card-upload-heading"><span><icon-lucide-sparkles aria-hidden="true"></icon-lucide-sparkles> GENERATE STUDY CARDS</span><h1>Turn a document into cards</h1><p>Add your notes or a document. You will review every generated card before anything is saved.</p></section>'
    const input = document.createElement('input')
    input.className = 'study-card-source'
    input.type = 'file'
    input.accept = '.pdf,.docx,.pptx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/markdown,text/plain'
    let selectedFile: File | undefined
    let extractedDocument: ExtractedDocument | undefined
    const generate = document.createElement('button')
    generate.type = 'button'
    generate.className = 'primary study-card-generate'
    generate.innerHTML = '<icon-lucide-sparkles aria-hidden="true"></icon-lucide-sparkles> Generate preview'
    generate.disabled = true
    const back = document.createElement('button')
    back.className = 'study-card-back'
    back.type = 'button'
    const confirmSave = document.createElement('button')
    confirmSave.type = 'button'
    confirmSave.innerHTML = '<icon-lucide-check aria-hidden="true"></icon-lucide-check> Confirm cards'
    confirmSave.disabled = true
    const countLabel = document.createElement('label')
    countLabel.className = 'study-card-count'
    countLabel.innerHTML = '<span>Cards to generate</span>'
    const countSelect = document.createElement('select')
    countSelect.setAttribute('aria-label', 'Cards to generate')
    ;[5, 10, 15, 20, 30, 40, 50, 75, 100].forEach(count => {
      const option = document.createElement('option')
      option.value = String(count)
      option.textContent = String(count)
      option.selected = count === 10
      countSelect.append(option)
    })
    countLabel.append(countSelect)
    const dropzone = document.createElement('label')
    dropzone.className = 'study-card-dropzone'
    dropzone.innerHTML = '<span class="study-card-upload-icon"><icon-lucide-upload aria-hidden="true"></icon-lucide-upload></span><strong>Drop a document here</strong><small>or click to choose a file</small><em>PDF, Word, PowerPoint, Markdown, or text · up to 40 MB</em>'
    dropzone.append(input)
    const uploadDivider = document.createElement('div')
    uploadDivider.className = 'study-card-upload-divider'
    uploadDivider.textContent = 'or'
    const pasteNotes = document.createElement('button')
    pasteNotes.type = 'button'
    pasteNotes.className = 'study-card-paste'
    pasteNotes.innerHTML = '<span>✎</span><strong>Paste your notes instead<small>Perfect for short notes or copied text</small></strong><b>→</b>'
    const pasteEditor = document.createElement('div')
    pasteEditor.className = 'study-card-paste-editor'
    pasteEditor.hidden = true
    pasteEditor.innerHTML = '<label>PASTE YOUR NOTES<textarea placeholder="Paste class notes, an article or any text here…"></textarea></label><div><button type="button" data-paste-cancel>Cancel</button><button type="button" data-paste-use>Use these notes</button></div>'
    const privacyNote = document.createElement('p')
    privacyNote.className = 'study-card-privacy'
    privacyNote.innerHTML = '<strong>◇ You stay in control.</strong> Cards are only saved after you review and accept them.'
    const sourceName = document.createElement('p')
    sourceName.className = 'study-card-source-name'
    sourceName.hidden = true
    const actions = document.createElement('div')
    actions.className = 'study-card-actions'
    actions.append(countLabel, generate, confirmSave)
    const howItWorks = document.createElement('section')
    howItWorks.className = 'study-card-how'
    howItWorks.innerHTML = '<p>HOW IT WORKS</p><div><article><b>1</b><span><strong>Add a source</strong><small>Choose notes or a document.</small></span></article><article><b>2</b><span><strong>Review each card</strong><small>Keep, edit or skip anything.</small></span></article><article><b>3</b><span><strong>Save to your Pod</strong><small>Your accepted cards stay yours.</small></span></article></div>'
    const status = document.createElement('p')
    status.className = 'info'
    const preview = document.createElement('div')
    const reviewActions = document.createElement('div')
    reviewActions.className = 'study-card-review-actions'
    reviewActions.hidden = true
    const acceptPending = document.createElement('button')
    acceptPending.type = 'button'
    acceptPending.textContent = 'Accept all pending'
    const removeRejected = document.createElement('button')
    removeRejected.type = 'button'
    removeRejected.textContent = 'Remove rejected'
    const regenerateRejected = document.createElement('button')
    regenerateRejected.type = 'button'
    regenerateRejected.textContent = 'Regenerate rejected'
    reviewActions.append(acceptPending, removeRejected, regenerateRejected)
    let reviews: StudyCardReview[] = []
    let regenerating = false
    back.innerHTML = '<icon-lucide-arrow-left aria-hidden="true"></icon-lucide-arrow-left>'
    back.setAttribute('aria-label', 'Back to questionnaires')
    back.classList.add('study-card-generator-back')
    section.querySelector('.study-card-generator-header')?.prepend(back)
    section.append(dropzone, uploadDivider, pasteNotes, pasteEditor, privacyNote, sourceName, actions, howItWorks, status, reviewActions, preview)
    app.innerHTML = ''
    app.classList.add('app-home')
    app.appendChild(section)
    const setSelectedFile = (file: File | undefined): void => {
      if (file !== selectedFile) {
        extractedDocument = undefined
        reviews = []
        preview.replaceChildren()
        confirmSave.disabled = true
        status.className = 'info'
        status.textContent = ''
        syncReviewActions()
      }
      selectedFile = file
      generate.disabled = !file
      sourceName.textContent = file ? fileTitle(file.name) : ''
      sourceName.hidden = !file
      dropzone.classList.toggle('has-file', Boolean(file))
    }
    input.addEventListener('change', () => setSelectedFile(input.files?.[0]))
    dropzone.addEventListener('dragover', event => {
      event.preventDefault()
      dropzone.classList.add('is-dragging')
    })
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragging'))
    dropzone.addEventListener('drop', event => {
      event.preventDefault()
      dropzone.classList.remove('is-dragging')
      setSelectedFile(event.dataTransfer?.files[0])
    })
    pasteNotes.addEventListener('click', () => {
      pasteNotes.hidden = true
      pasteEditor.hidden = false
      pasteEditor.querySelector('textarea')?.focus()
    })
    pasteEditor.querySelector('[data-paste-cancel]')?.addEventListener('click', () => {
      pasteEditor.hidden = true
      pasteNotes.hidden = false
    })
    pasteEditor.querySelector('[data-paste-use]')?.addEventListener('click', () => {
      const notes = pasteEditor.querySelector('textarea')?.value.trim() ?? ''
      if (!notes) return
      setSelectedFile(new File([notes], 'Pasted notes.txt', { type: 'text/plain' }))
      pasteEditor.hidden = true
      pasteNotes.hidden = false
    })
    back.addEventListener('click', () => { void renderLibrary(me) })
    const syncReviewActions = (): void => {
      const summary = summarizeStudyCardReviews(reviews)
      reviewActions.hidden = reviews.length === 0
      acceptPending.disabled = summary.pending === 0 || regenerating
      removeRejected.disabled = summary.rejected === 0 || regenerating
      regenerateRejected.disabled = summary.rejected === 0 || !extractedDocument || regenerating
    }
    const renderReview = (): void => {
      const summary = summarizeStudyCardReviews(reviews)
      const duplicateIds = duplicateStudyCardReviewIds(reviews)
      status.textContent = `${summary.accepted} accepted · ${summary.pending} pending · ${summary.rejected} rejected.${duplicateIds.size ? ` ${duplicateIds.size} duplicate card${duplicateIds.size === 1 ? '' : 's'} detected; review before saving.` : ''} Nothing has been saved.`
      confirmSave.disabled = summary.accepted === 0
      syncReviewActions()
      preview.innerHTML = reviews.map((review, index) =>
        `<article class="questionnaire-result study-card-review" data-card-id="${review.id}">
          <div class="study-card-review-header"><strong>Card ${index + 1} · ${review.status}${duplicateIds.has(review.id) ? ' · duplicate' : ''}</strong><span>${review.status.toUpperCase()}</span></div>
          <div class="study-card-review-fields">
            <label>Question <input data-card-field="front" value="${escapeHtml(review.card.front)}"></label>
            <label>Answer <input data-card-field="back" value="${escapeHtml(review.card.back)}"></label>
          </div>
          <small class="study-card-review-source">Source: ${escapeHtml(review.card.sourceReference)}</small>
          <div class="registration-controls">
            <button type="button" data-card-action="accept">${review.status === 'accepted' ? 'Accepted' : 'Accept'}</button>
            <button type="button" data-card-action="reject">${review.status === 'rejected' ? 'Rejected' : 'Reject'}</button>
          </div>
        </article>`
      ).join('')
    }
    acceptPending.addEventListener('click', () => {
      reviews = acceptPendingStudyCardReviews(reviews)
      renderReview()
    })
    removeRejected.addEventListener('click', () => {
      reviews = removeRejectedStudyCardReviews(reviews)
      renderReview()
    })
    regenerateRejected.addEventListener('click', () => {
      const rejectedCount = summarizeStudyCardReviews(reviews).rejected
      if (!extractedDocument || rejectedCount === 0) return
      regenerating = true
      syncReviewActions()
      status.className = 'info'
      status.textContent = `Regenerating ${rejectedCount} rejected card${rejectedCount === 1 ? '' : 's'}… Nothing has been saved.`
      void new DocumentGenerationClient({ endpoint }).generateFlashcards(extractedDocument, rejectedCount)
        .then(result => {
          reviews = replaceRejectedStudyCardReviews(reviews, result.cards)
          renderReview()
        })
        .catch(error => {
          status.className = 'error'
          status.textContent = error instanceof Error ? error.message : 'Unable to regenerate rejected study cards.'
        })
        .finally(() => {
          regenerating = false
          syncReviewActions()
        })
    })
    preview.addEventListener('input', event => {
      const target = event.target as HTMLInputElement
      const card = target.closest<HTMLElement>('[data-card-id]')
      const field = target.dataset.cardField
      if (!card || (field !== 'front' && field !== 'back')) return
      reviews = updateStudyCardReview(reviews, card.dataset.cardId!, {
        card: { [field]: target.value } as Partial<StudyCardReview['card']>
      })
    })
    preview.addEventListener('click', event => {
      const target = event.target as HTMLElement
      const action = target.dataset.cardAction
      const card = target.closest<HTMLElement>('[data-card-id]')
      if (!card || (action !== 'accept' && action !== 'reject')) return
      reviews = updateStudyCardReview(reviews, card.dataset.cardId!, { status: action === 'accept' ? 'accepted' : 'rejected' })
      renderReview()
    })
    confirmSave.addEventListener('click', () => {
      const dialog = new StudyCardConfirmDialog()
      dialog.initialTitle = fileTitle(selectedFile?.name ?? 'Generated study cards')
      dialog.onConfirm = (title: string) => {
        const file = selectedFile
        const turtle = serializeStudyDeck(title, reviews, file?.name)
        const output = document.createElement('pre')
        output.className = 'questionnaire-result'
        output.textContent = turtle
        preview.prepend(output)
        status.textContent = 'Confirmation received. Saving accepted cards to your Pod…'
        confirmSave.disabled = true
        void findStorageContainer(me).then(storageUrl => {
          if (!storageUrl) throw new Error('Your Pod profile does not advertise a storage container.')
          return saveAcceptedStudyDeck(store, storageUrl, title, reviews, file?.name)
        }).then(document => {
          status.textContent = `Saved accepted cards to ${document.uri}`
        }).catch(error => {
          status.className = 'error'
          status.textContent = error instanceof Error ? error.message : 'Unable to save study cards.'
          confirmSave.disabled = false
        })
      }
      dialog.onClose = () => dialog.remove()
      document.body.appendChild(dialog)
    })
    generate.addEventListener('click', () => {
      const file = selectedFile
      if (!file) return
      generate.disabled = true
      extractedDocument = undefined
      reviews = []
      confirmSave.disabled = true
      syncReviewActions()
      status.textContent = 'Extracting document and generating cards…'
      status.className = 'info'
      preview.innerHTML = ''
      void (async () => {
        const client = new DocumentGenerationClient({ endpoint })
        extractedDocument = await client.extract(file)
        const result = await client.generateFlashcards(extractedDocument, Number(countSelect.value))
        reviews = createStudyCardReviews(result.cards)
        renderReview()
      })().catch(error => {
        status.className = 'error'
        status.textContent = error instanceof Error ? error.message : 'Unable to generate study cards.'
      }).finally(() => { generate.disabled = false })
    })
  }
