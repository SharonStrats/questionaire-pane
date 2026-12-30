import { css, html } from 'lit'
import { state } from 'lit/decorators.js'
import { customElement, DialogComponent } from 'solid-ui'
import 'solid-ui/components/button'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/error-state'
import '~icons/lucide/x'
import { userFacingError } from '../../../utils/errorHandling'

@customElement('questionaire-catalog-delete-dialog')
export default class QuestionaireCatalogDeleteDialog extends DialogComponent<void> {
  static styles = css`
    solid-ui-dialog-footer.actions {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    }
  `

  @state()
  private accessor busy = false

  @state()
  private accessor error = ''

  entryTitle = ''
  onConfirm?: () => Promise<void>

  private async confirmDelete (): Promise<void> {
    if (this.busy) return
    this.busy = true
    this.error = ''
    try {
      await this.onConfirm?.()
      this.close()
    } catch (caught) {
      this.error = userFacingError(caught, 'Unable to remove the catalog entry.', 'Unable to remove the catalog entry.')
    } finally {
      this.busy = false
    }
  }

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>Remove catalog entry?</h1>
          <solid-ui-button variant="ghost" aria-label="Close" ?disabled=${this.busy} @click=${() => this.close()}>
            <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <p>Remove “${this.entryTitle || 'this resource'}” from the catalog?</p>
          <p>The Pod resource itself will not be deleted.</p>
          ${this.error ? html`
            <solid-ui-error-state title="Unable to remove catalog entry" message=${this.error}></solid-ui-error-state>
          ` : ''}
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer class="actions" slot="footer">
          <solid-ui-button variant="secondary" ?disabled=${this.busy} @click=${() => this.close()}>Cancel</solid-ui-button>
          <solid-ui-button variant="primary" ?disabled=${this.busy} @click=${() => { void this.confirmDelete() }}>
            ${this.busy ? 'Removing…' : 'Remove entry'}
          </solid-ui-button>
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
    `
  }
}
