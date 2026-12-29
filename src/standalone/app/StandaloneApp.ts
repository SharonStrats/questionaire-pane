import { html, type TemplateResult } from 'lit'
import { property } from 'lit/decorators.js'
import { cache } from 'lit/directives/cache.js'
import { customElement, WebComponent } from 'solid-ui'

interface PreviousView {
  key: string
  view: TemplateResult
}

@customElement('questionaire-standalone-app')
export default class QuestionaireStandaloneApp extends WebComponent {
  @property({ attribute: false })
  accessor view: TemplateResult = html`
    <div class="page-loading" role="status" aria-live="polite">
      <span class="page-loading-spinner" aria-hidden="true"></span>
      <p>Getting your learning space ready…</p>
    </div>
  `

  currentViewKey = 'loading'

  private readonly previousViews: PreviousView[] = []

  createRenderRoot (): HTMLElement {
    return this
  }

  showView (key: string, view: TemplateResult, preserveCurrent = false): void {
    if (preserveCurrent) {
      this.previousViews.push({ key: this.currentViewKey, view: this.view })
    } else {
      this.previousViews.length = 0
    }
    this.currentViewKey = key
    this.view = view
  }

  replaceView (key: string, view: TemplateResult): void {
    this.currentViewKey = key
    this.view = view
  }

  restorePreviousView (): boolean {
    const previous = this.previousViews.pop()
    if (!previous) return false
    this.currentViewKey = previous.key
    this.view = previous.view
    return true
  }

  render () {
    return html`${cache(this.view)}`
  }
}
