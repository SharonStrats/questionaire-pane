import { html, nothing, type TemplateResult } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'

import 'solid-ui/components/menu-item'

export type QuestionaireSidebarItemSelection = {
  nav: string
  activity?: 'paragraph' | 'essay'
}

@customElement('questionaire-sidebar-item')
export default class QuestionaireSidebarItem extends WebComponent {
  @property({ attribute: false })
  accessor icon: TemplateResult | typeof nothing = nothing

  @property({ type: String })
  accessor label = ''

  @property({ type: String })
  accessor nav = ''

  @property({ type: String })
  accessor activity: 'paragraph' | 'essay' | undefined

  @property({ type: Boolean })
  accessor active = false

  @property({ type: Boolean })
  accessor mobile = false

  @property({ type: Boolean })
  accessor subitem = false

  @property({ type: Number })
  accessor count = 0

  @property({ type: Number })
  accessor badge = 0

  private readonly handleMenuSelect = (): void => {
    this.select()
  }

  protected createRenderRoot (): HTMLElement {
    return this
  }

  connectedCallback (): void {
    super.connectedCallback()
    this.addEventListener('solid-ui-select', this.handleMenuSelect)
  }

  disconnectedCallback (): void {
    this.removeEventListener('solid-ui-select', this.handleMenuSelect)
    super.disconnectedCallback()
  }

  private select (): void {
    this.dispatchEvent(new CustomEvent<QuestionaireSidebarItemSelection>('questionaire-sidebar-select', {
      bubbles: true,
      composed: true,
      detail: { nav: this.nav, ...(this.activity ? { activity: this.activity } : {}) }
    }))
  }

  render () {
    if (this.mobile) {
      return html`
        <solid-ui-menu-item ?selected=${this.active} @solid-ui-select=${this.select}>
          <span slot="left-icon">${this.icon}</span>${this.label}
        </solid-ui-menu-item>
      `
    }

    return html`
      <button
        class="questionaire-home-sidebar-item ${this.active ? 'questionaire-home-sidebar-item--active' : ''} ${this.subitem ? 'questionaire-home-sidebar-subitem' : ''}"
        type="button"
        aria-current=${this.active && this.nav === 'math' ? 'page' : nothing}
        @click=${this.select}
      >
        ${this.icon} ${this.label}
        ${this.count ? html`<b class="questionaire-home-sidebar-count">${this.count}</b>` : nothing}
        ${this.badge ? html`<b class="questionaire-home-sidebar-badge">${this.badge}</b>` : nothing}
      </button>
    `
  }
}
