import { html } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import styles from '../take/match/Match.styles.css'
import '~icons/lucide/grip-vertical'
import '~icons/lucide/x'

@customElement('questionaire-matching-answer')
export default class MatchingAnswer extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor leftItems: string[] = []

  @property({ attribute: false })
  accessor rightItems: string[] = []

  @property({ attribute: false })
  accessor answer: string[] = []

  @property({ type: Boolean })
  accessor disabled = false

  @state()
  private accessor selectedIndex: number | null = null

  @state()
  private accessor draggedIndex: number | null = null

  @state()
  private accessor targetIndex: number | null = null

  private pointerId: number | null = null

  private setMatch (index: number, right: string) {
    if (this.disabled) return
    const answer = this.leftItems.map((left, i) => this.answer[i] ?? `${left}|||`)
    answer[index] = `${this.leftItems[index]}|||${right}`
    this.selectedIndex = null
    this.dispatchEvent(new CustomEvent('questionaire-card-answer-changed', {
      bubbles: true, composed: true, detail: { answer }
    }))
  }

  private clearDrag () {
    this.pointerId = null
    this.draggedIndex = null
    this.targetIndex = null
  }

  private targetAt (event: PointerEvent): number | null {
    const target = (this.renderRoot as ShadowRoot).elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-questionaire-matching-index]')
    if (!target) return null
    const index = Number(target.dataset.questionaireMatchingIndex)
    return Number.isInteger(index) && index >= 0 && index < this.leftItems.length ? index : null
  }

  private draggedSourceIndex (event: DragEvent): number | null {
    const value = event.dataTransfer?.getData('text/plain')
    const index = value === undefined || value === '' ? this.draggedIndex : Number(value)
    if (index === null) return null
    return Number.isInteger(index) && index >= 0 && index < this.rightItems.length ? index : null
  }

  private pointerDown (index: number, event: PointerEvent) {
    if (this.disabled || event.pointerType !== 'touch' || this.pointerId !== null) return
    event.preventDefault()
    this.pointerId = event.pointerId
    this.draggedIndex = index
    this.targetIndex = null
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  private pointerMove (event: PointerEvent) {
    if (event.pointerId !== this.pointerId) return
    event.preventDefault()
    this.targetIndex = this.targetAt(event)
  }

  private pointerUp (event: PointerEvent) {
    if (event.pointerId !== this.pointerId) return
    event.preventDefault()
    const source = this.draggedIndex
    const target = this.targetAt(event)
    this.clearDrag()
    if (source !== null && target !== null && this.rightItems[source] !== undefined) {
      this.setMatch(target, this.rightItems[source])
    }
  }

  render () {
    const matched = new Set(this.answer.map(value => value.split('|||')[1]).filter(Boolean))
    return html`
      <div class="questionaire-pane-take-question-match-board">
        <div class="questionaire-pane-take-question-match-column">
          <div class="questionaire-pane-take-question-match-column-label">Fields</div>
          <div class="questionaire-pane-take-question-match-fields">
            ${this.leftItems.map((left, index) => {
              const value = (this.answer[index] ?? '').split('|||')[1] ?? ''
              return html`
                <div class="questionaire-pane-take-question-match-field-card">
                  <div class="questionaire-pane-take-question-match-field-heading">
                    <span class="questionaire-pane-take-question-match-index">${index + 1}</span>
                    <span class="questionaire-pane-take-question-match-field-label">${left}</span>
                  </div>
                  <div class="questionaire-pane-take-question-match-drop-zone ${value ? 'questionaire-pane-take-question-match-drop-zone--filled' : ''} ${this.targetIndex === index ? 'questionaire-pane-take-question-match-drop-zone--target' : ''}"
                    data-questionaire-matching-index=${index}
                    @dragover=${(event: DragEvent) => {
                      if (this.disabled) return
                      if (this.draggedIndex === null) this.draggedIndex = this.draggedSourceIndex(event)
                      if (this.draggedIndex !== null) {
                        event.preventDefault()
                        event.dataTransfer!.dropEffect = 'move'
                      }
                    }}
                    @drop=${(event: DragEvent) => {
                      event.preventDefault()
                      const source = this.draggedSourceIndex(event)
                      this.clearDrag()
                      if (source !== null && this.rightItems[source] !== undefined) this.setMatch(index, this.rightItems[source])
                    }}>
                    <button type="button" class="questionaire-match-destination" ?disabled=${this.disabled || this.selectedIndex === null}
                      @click=${() => {
                        if (this.selectedIndex !== null) this.setMatch(index, this.rightItems[this.selectedIndex])
                      }}>${value || 'Select a definition'}</button>
                    ${value ? html`
                      <button type="button" class="questionaire-pane-take-question-match-clear" aria-label=${`Remove match for ${left}`} ?disabled=${this.disabled}
                        @click=${() => this.setMatch(index, '')}><icon-lucide-x></icon-lucide-x></button>
                    ` : ''}
                  </div>
                </div>
              `
            })}
          </div>
        </div>
        <div class="questionaire-pane-take-question-match-column">
          <div class="questionaire-pane-take-question-match-column-label questionaire-pane-take-question-match-column-label--right">Definitions</div>
          <div class="questionaire-pane-take-question-match-definitions">
            ${this.rightItems.map((right, index) => html`
              <button type="button"
                class="questionaire-pane-take-question-match-definition ${matched.has(right) ? 'questionaire-pane-take-question-match-definition--matched' : ''} ${this.selectedIndex === index ? 'questionaire-pane-take-question-match-definition--selected' : ''}"
                draggable=${String(!this.disabled)}
                ?disabled=${this.disabled}
                aria-pressed=${String(this.selectedIndex === index)}
                @click=${() => { this.selectedIndex = this.selectedIndex === index ? null : index }}
                @dragstart=${(event: DragEvent) => {
                  if (this.disabled) { event.preventDefault(); return }
                  this.draggedIndex = index
                  event.dataTransfer?.setData('text/plain', String(index))
                  if (event.dataTransfer) {
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.dropEffect = 'move'
                  }
                }}
                @pointerdown=${(event: PointerEvent) => this.pointerDown(index, event)}
                @pointermove=${this.pointerMove}
                @pointerup=${this.pointerUp}
                @pointercancel=${(event: PointerEvent) => { if (event.pointerId === this.pointerId) this.clearDrag() }}
                @dragend=${this.clearDrag}>
                <icon-lucide-grip-vertical class="questionaire-pane-take-question-match-definition-handle" aria-hidden="true"></icon-lucide-grip-vertical>
                <span class="questionaire-pane-take-question-match-definition-label">${right}</span>
                <span class="questionaire-pane-take-question-match-definition-status">${matched.has(right) ? 'Matched' : 'Select'}</span>
              </button>
            `)}
          </div>
          <p class="questionaire-pane-take-question-match-instruction">Tap a definition, then tap its field. You can also drag a definition to a field.</p>
        </div>
      </div>
    `
  }
}
