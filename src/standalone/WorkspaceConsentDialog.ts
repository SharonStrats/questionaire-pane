import { html } from 'lit'
import { DialogComponent } from 'solid-ui'
import styles from './WorkspaceConsentDialog.styles.css'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/button'
import '~icons/lucide/folder-plus'

export default class WorkspaceConsentDialog extends DialogComponent<void> {
  static styles = styles
  onContinue?: () => void
  onDecline?: () => void
  onClose?: () => void

  protected render () {
    return html`
      <solid-ui-dialog>
        <solid-ui-dialog-header slot="header">
          <h1>Set up your Questionnaires workspace</h1>
        </solid-ui-dialog-header>
        <solid-ui-dialog-content>
          <p>Questionnaires needs a dedicated workspace in your Pod to store the questionnaires you create, your saved content, and your learning progress.</p>
          <p>This will create a <strong>Questionnaires</strong> folder and its workspace catalog in your Pod. You can use the workspace from this app after it has been created.</p>
          <div class="workspace-consent-dialog-actions">
            <solid-ui-button variant="secondary" @click=${() => {
              this.onDecline?.()
              this.close()
            }}>Not now</solid-ui-button>
            <solid-ui-button variant="primary" @click=${() => {
              this.onContinue?.()
              this.close()
            }}>
              <icon-lucide-folder-plus slot="icon" aria-hidden="true"></icon-lucide-folder-plus>
              Create workspace
            </solid-ui-button>
          </div>
        </solid-ui-dialog-content>
      </solid-ui-dialog>
    `
  }
}

customElements.define('questionaire-workspace-consent-dialog', WorkspaceConsentDialog)
