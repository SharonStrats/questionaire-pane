import { html } from 'lit'
import { property, state } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import styles from '../take/ordering/Ordering.styles.css'
import '~icons/lucide/grip-vertical'

@customElement('questionaire-ordering-answer')
export default class OrderingAnswer extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor answer: string[] = []

  @property({ type: Boolean })
  accessor disabled = false

  @state()
  private accessor draggedIndex: number | null = null

  @state()
  private accessor targetIndex: number | null = null

  private pointerId: number | null = null

  private move (source: number, target: number) {
    if (this.disabled || source === target || source < 0 || target < 0 ||
      source >= this.answer.length || target >= this.answer.length) return
    const answer = this.answer.slice()
    const [item] = answer.splice(source, 1)
    answer.splice(target, 0, item)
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
    const root = this.renderRoot as ShadowRoot
    const target = root.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-questionaire-ordering-index]')
    if (!target) return null
    const index = Number(target.dataset.questionaireOrderingIndex)
    return Number.isInteger(index) && index >= 0 && index < this.answer.length ? index : null
  }

  private pointerDown (index: number, event: PointerEvent) {
    if (this.disabled || event.pointerType !== 'touch' || this.pointerId !== null) return
    event.preventDefault()
    this.pointerId = event.pointerId
    this.draggedIndex = index
    this.targetIndex = index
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
    if (source !== null && target !== null) this.move(source, target)
  }

  render () {
    return html`
      <div class="questionaire-pane-take-question-ordering-list" aria-label="Order the items">
        ${this.answer.map((item, index) => html`
          <div
            class="questionaire-pane-take-question-ordering-item ${this.draggedIndex === index ? 'questionaire-pane-take-question-ordering-item--dragging' : ''} ${this.targetIndex === index ? 'questionaire-pane-take-question-ordering-item--drop-target' : ''}"
            data-questionaire-ordering-index=${index}
            draggable=${String(!this.disabled)}
            @dragstart=${(event: DragEvent) => {
              if (this.disabled) { event.preventDefault(); return }
              this.draggedIndex = index
              this.targetIndex = index
              event.dataTransfer?.setData('text/plain', String(index))
              if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
            }}
            @dragover=${(event: DragEvent) => {
              if (this.disabled || this.draggedIndex === null) return
              event.preventDefault()
              this.targetIndex = index
            }}
            @drop=${(event: DragEvent) => {
              event.preventDefault()
              const source = this.draggedIndex
              this.clearDrag()
              if (source !== null) this.move(source, index)
            }}
            @dragend=${this.clearDrag}
            @pointerdown=${(event: PointerEvent) => this.pointerDown(index, event)}
            @pointermove=${this.pointerMove}
            @pointerup=${this.pointerUp}
            @pointercancel=${(event: PointerEvent) => { if (event.pointerId === this.pointerId) this.clearDrag() }}
          >
            <button type="button" class="questionaire-pane-take-question-ordering-item-handle"
              aria-label=${`Move ${item}`} title="Drag to reorder, or use the arrow keys"
              ?disabled=${this.disabled}
              @keydown=${(event: KeyboardEvent) => {
                if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  this.move(index, index - 1)
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  this.move(index, index + 1)
                }
              }}><icon-lucide-grip-vertical aria-hidden="true"></icon-lucide-grip-vertical></button>
            <span class="questionaire-pane-take-question-ordering-item-index">${index + 1}</span>
            <span class="questionaire-pane-take-question-ordering-item-label">${item}</span>
          </div>
        `)}
      </div>
    `
  }
}
