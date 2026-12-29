import { css, html } from 'lit'
import { state } from 'lit/decorators.js'
import { customElement, DialogComponent } from 'solid-ui'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import '~icons/lucide/x'
import { userFacingError } from '../../../utils/errorHandling'

@customElement('questionaire-pane-create-learning-module-delete-dialog')
export default class LearningModuleDeleteDialog extends DialogComponent<void> {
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

  sectionTitle = ''
  onConfirm?: () => Promise<void>

  private async confirmDelete () {
    if (this.busy) return
    this.busy = true
    this.error = ''
    try {
      await this.onConfirm?.()
      this.close()
    } catch (caught) {
      this.error = userFacingError(caught, 'Unable to delete this passage.', 'Unable to delete learning-module passage.')
    } finally {
      this.busy = false
    }
  }

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>Delete passage?</h1>
          <solid-ui-button variant="ghost" aria-label="Close" ?disabled=${this.busy} @click=${() => this.close()}>
            <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
          </solid-ui-button>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <p>Delete “${this.sectionTitle || 'this passage'}” and all of its questions?</p>
          ${this.error ? html`
            <solid-ui-error-state title="Unable to delete passage" message=${this.error}></solid-ui-error-state>
          ` : ''}
        </solid-ui-dialog-content>
        <solid-ui-dialog-footer class="actions" slot="footer">
          <solid-ui-button variant="secondary" ?disabled=${this.busy} @click=${() => this.close()}>Cancel</solid-ui-button>
          <solid-ui-button variant="primary" ?disabled=${this.busy} @click=${() => { void this.confirmDelete() }}>
            ${this.busy ? 'Deleting…' : 'Delete passage'}
          </solid-ui-button>
        </solid-ui-dialog-footer>
      </solid-ui-dialog>
    `
  }
}
