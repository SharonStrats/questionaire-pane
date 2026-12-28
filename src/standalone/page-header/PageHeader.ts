import { html } from 'lit'
import { property } from 'lit/decorators.js'
import { customElement, WebComponent } from 'solid-ui'
import { accountRegistrationUrl } from '../accountLinks'
import styles from './PageHeader.styles.css'

import 'solid-ui/components/account'
import 'solid-ui/components/login-button'
import 'solid-ui/components/provider'
import '~icons/lucide/book-open'
import '~icons/lucide/square-pen'
import '~icons/lucide/settings-2'

@customElement('questionaire-standalone-page-header')
export default class PageHeader extends WebComponent {
  static styles = styles

  @property({ type: Boolean })
  accessor loggedIn = false

  private selectArea (area: 'learning' | 'content'): void {
    document.querySelector('#app')?.dispatchEvent(new CustomEvent('questionaire-standalone-area-select', {
      bubbles: true,
      composed: true,
      detail: area
    }))
  }

  private selectCatalog (): void {
    document.querySelector('#app')?.dispatchEvent(new CustomEvent('questionaire-standalone-catalog-select', {
      bubbles: true,
      composed: true
    }))
  }

  render () {
    return html`
      <div class="page-header-inner">
        <a class="page-brand" href="/" aria-label="Solid home">S</a>
        <a class="page-header-register" href=${accountRegistrationUrl}
          target="_blank" rel="noopener noreferrer" ?hidden=${this.loggedIn}>Sign up</a>
        <div class="page-header-spacer"></div>
        <button class="page-header-icon" type="button" aria-label="Bookmarks">♡</button>
        <solid-ui-provider>
          ${this.loggedIn
            ? html`<solid-ui-account .menuItems=${[
                {
                  label: html`<icon-lucide-book-open slot="left-icon" aria-hidden="true"></icon-lucide-book-open>My Learning`,
                  onSelected: () => this.selectArea('learning')
                },
                {
                  label: html`<icon-lucide-square-pen slot="left-icon" aria-hidden="true"></icon-lucide-square-pen>Content Studio`,
                  onSelected: () => this.selectArea('content')
                },
                {
                  label: html`<icon-lucide-settings-2 slot="left-icon" aria-hidden="true"></icon-lucide-settings-2>Manage catalog`,
                  onSelected: () => this.selectCatalog()
                }
              ]}></solid-ui-account>`
            : html`
              <solid-ui-login-button>
                <button class="page-header-login" type="button" slot="trigger">Log in</button>
              </solid-ui-login-button>
            `}
        </solid-ui-provider>
      </div>
    `
  }
}
