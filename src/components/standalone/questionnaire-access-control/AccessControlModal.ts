import { customElement, DialogComponent, utils } from 'solid-ui'
import { html } from 'lit'
import type { PropertyValues } from 'lit'
import { property, state } from 'lit/decorators.js'
import { Authenticated, Public, analyzeContainerAccessScope, authn, classifyAuthorizationScope, filterAuthorizationsByContainerScope, solidLogicSingleton, type ACLContext, type AccessRole, type Authorization, type ContainerAccessScope, type ContainerAccessScopeResult } from 'solid-logic'
import { sym, type LiveStore } from 'rdflib'
import { sendDocumentShareNotification, sendQuestionnaireShareNotification, sendStudyDeckShareNotification } from '../../../standalone/library'

import '~icons/lucide/circle-x'
import '~icons/lucide/folder'
import '~icons/lucide/folder-open'
import '~icons/lucide/x'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import './AccessControlSharedAccess'
import './AccessControlGeneralAccess'
import './AccessControlErrors'

import styles from './AccessControlModal.styles.css'
import type { AccessChange, AccessControlError, AccessGrantDraft, AccessGrantRoleChangedEvent, AccessSaveError, AccessSaveScope, InputAccessControlError, PendingAccessGrant, PendingGrantRemovedEvent, RoleChangedEvent, TargetInputEvent, TargetSelectedEvent } from './types'
import { createAccessGrantDrafts, getAccessGrantIds, getAccessGrantViewModels, getAuthenticatedAccessRole, getAuthorizationSubjectEntries, getAuthorizationSubjectLabel, getChangedAccessGrants, getPublicAccessRole, getSharedAuthorization } from './accessGrantDrafts'
import { accessPrincipalOptionsProvider, resolveAccessTarget } from './accessTargetResolver'
import { applyAccessChanges } from './applyAccessChanges'
import { buildAccessChanges } from './buildAccessChanges'

const label = utils.label
const debug = { error: (...args: unknown[]) => console.error(...args) }

export type QuestionnaireAccessResource = {
  uri: string
  notificationUri?: string
  type: 'questionnaire' | 'study-deck' | 'document'
  label?: string
}

function isDefined<T> (value: T | undefined | null): value is T {
  return value !== undefined && value !== null
}

type PendingAccessGrantCreationResult =
  | { grant: PendingAccessGrant }
  | { error: InputAccessControlError }

type AccessRetryWork = {
  resource: QuestionnaireAccessResource
  changes: AccessChange[]
  scope: AccessSaveScope
  newlyGrantedAgents: Array<{ uri: string, label: string }>
  awaitingVerification: AccessChange[]
}

@customElement('questionaire-access-control-modal')
export default class AccessControlModal extends DialogComponent<void> {
  static styles = styles

  @property({ attribute: false })
  accessor subjectUri: string | undefined = undefined

  @property({ attribute: false })
  accessor accessGrants: Authorization[] | undefined = undefined

  /** Every quiz or study card that receives the same access changes. */
  @property({ attribute: false })
  accessor resources: QuestionnaireAccessResource[] = []

  /** Store used to deliver inbox notifications to people who are granted access. */
  @property({ attribute: false })
  accessor store: LiveStore | undefined = undefined

  @property({ attribute: false })
  accessor initialPrincipal = ''

  @state()
  private accessor principalInputValue: string = ''

  @state()
  private accessor addAccessRoleValue: AccessRole = 'Viewer'

  @state()
  private accessor authenticatedAccessRoleValue: AccessRole = 'No Access'

  @state()
  private accessor publicAccessRoleValue: AccessRole = 'No Access'

  @state()
  private accessor submitting: boolean = false

  @state()
  private accessor pendingAccessGrants: PendingAccessGrant[] = []

  @state()
  private accessor accessGrantDrafts: AccessGrantDraft[] = []

  @state()
  private accessor errors: AccessControlError[] = []

  @state()
  private accessor successfulChangesRefreshed = true

  @state()
  private accessor retryAccessWork: AccessRetryWork[] = []

  @state()
  private accessor accessContext: ACLContext | undefined

  @state()
  private accessor accessContextLoading = false

  @state()
  private accessor accessContextError = ''

  // Intentionally has no opener this release: scope selectors and reset are deferred.
  @state()
  private accessor advancedSharingOpen = false

  @state()
  private accessor containerScope: ContainerAccessScope = 'folder+contents'

  @state()
  private accessor containerScopeAnalysis: ContainerAccessScopeResult | undefined

  @state()
  private accessor protectedTarget = false

  private accessGrantLabelRequestVersion = 0
  private accessContextRequestVersion = 0
  private accessContextSubjectUri: string | undefined

  disconnectedCallback (): void {
    this.accessGrantLabelRequestVersion++
    this.accessContextRequestVersion++
    this.errors = []
    this.retryAccessWork = []
    super.disconnectedCallback()
  }

  private get inputError (): string {
    return this.errors.find(error => error.action === 'input')?.message ?? ''
  }

  private get saveErrors (): AccessSaveError[] {
    return this.errors.filter((error): error is AccessSaveError => error.action !== 'input')
  }

  private setInputError (error: InputAccessControlError) {
    this.errors = [
      ...this.errors.filter(item => item.action !== 'input'),
      error
    ]
  }

  private clearInputError () {
    this.errors = this.errors.filter(error => error.action !== 'input')
  }

  protected willUpdate (changedProperties: PropertyValues<this>) {
    super.willUpdate(changedProperties)

    if (changedProperties.has('initialPrincipal') && this.initialPrincipal && !this.principalInputValue) {
      this.principalInputValue = this.initialPrincipal
    }

    const firstResource = this.getTargetResources()[0]
    if (changedProperties.has('resources') && firstResource && this.subjectUri !== firstResource.uri) {
      this.subjectUri = firstResource.uri
    }

    if (changedProperties.has('accessGrants')) {
      const scopedAccessGrants = this.getScopedAccessGrants()
      this.accessGrantDrafts = createAccessGrantDrafts(scopedAccessGrants)
      this.authenticatedAccessRoleValue = getAuthenticatedAccessRole(scopedAccessGrants)
      this.publicAccessRoleValue = getPublicAccessRole(scopedAccessGrants)
    }
  }

  protected updated (changedProperties: PropertyValues<this>) {
    super.updated(changedProperties)

    if (changedProperties.has('subjectUri')) {
      this.loadAccessContext().catch(error => {
        debug.error('Failed to load access control context', error)
      })
    }

    if (changedProperties.has('accessGrants')) {
      this.refreshAccessGrantLabels().catch((error: unknown) => {
        debug.error('Failed to refresh access grant labels', error)
      })
    }

    if (changedProperties.has('accessContext' as keyof AccessControlModal) && !changedProperties.has('subjectUri')) {
      this.refreshContainerScopeAnalysis()
    }
  }

  private refreshContainerScopeAnalysis () {
    if (this.isContainer() && this.accessContext) {
      this.containerScopeAnalysis = analyzeContainerAccessScope(this.accessContext)
      this.containerScope = this.containerScopeAnalysis.primaryScope
      this.refreshScopedAccessGrantDrafts()
    } else {
      this.containerScopeAnalysis = undefined
    }
  }

  private async refreshAccessGrantLabels () {
    const requestVersion = ++this.accessGrantLabelRequestVersion
    const sourceAccessGrants = this.accessGrants
    const subjectUri = this.subjectUri
    const scope = this.getSelectedContainerScope()
    const grants = this.getScopedAccessGrants(scope)
    if (!grants.length) {
      this.accessGrantDrafts = []
      return
    }

    const labels = await Promise.all(grants.map(async authorization => {
      await Promise.all(authorization.agentGroup.map(async groupUri => {
        try {
          await solidLogicSingleton.store.fetcher.load(sym(groupUri).doc())
        } catch {
          // Keep the fallback label if the group document cannot be loaded.
        }
      }))

      return getAuthorizationSubjectLabel(getSharedAuthorization(authorization))
    }))

    if (
      requestVersion === this.accessGrantLabelRequestVersion &&
      this.accessGrants === sourceAccessGrants &&
      this.subjectUri === subjectUri &&
      this.getSelectedContainerScope() === scope
    ) {
      const labelsById = new Map(getAccessGrantIds(grants).map((id, index) => [id, labels[index]]))
      this.accessGrantDrafts = this.accessGrantDrafts.map(draft => ({
        ...draft,
        subjectLabel: labelsById.get(draft.id) ?? draft.subjectLabel
      }))
    }
  }

  private getTargetResources (): QuestionnaireAccessResource[] {
    const resources = this.resources.length
      ? this.resources
      : this.subjectUri ? [{ uri: this.subjectUri, type: 'questionnaire' as const }] : []
    return resources.map(resource => {
      const uri = sym(resource.uri).doc().uri
      return {
        ...resource,
        uri,
        ...(uri !== resource.uri && !resource.notificationUri ? { notificationUri: resource.uri } : {})
      }
    })
  }

  private getResourceLabel (resource: QuestionnaireAccessResource): string {
    return resource.label?.trim() || label(sym(resource.uri)).trim() || resource.uri
  }

  private async loadMergedAccessGrants (): Promise<Authorization[]> {
    const grantsById = new Map<string, Authorization>()
    const failures: unknown[] = []
    for (const resource of this.getTargetResources()) {
      try {
        const grants = await solidLogicSingleton.acl.findAccessGrants(resource.uri)
        const ids = getAccessGrantIds(grants)
        grants.forEach((grant, index) => {
          if (!grantsById.has(ids[index])) grantsById.set(ids[index], grant)
        })
      } catch (error) {
        failures.push(error)
      }
    }
    if (!grantsById.size && failures.length) {
      throw failures[0]
    }
    return [...grantsById.values()]
  }

  private getDialogTitle (): string {
    const resources = this.getTargetResources()
    if (resources.length > 1) {
      const quizCount = resources.filter(resource => resource.type === 'questionnaire').length
      const studyCardCount = resources.length - quizCount
      const parts = [
        quizCount ? `${quizCount} ${quizCount === 1 ? 'quiz' : 'quizzes'}` : '',
        studyCardCount ? `${studyCardCount} study ${studyCardCount === 1 ? 'card set' : 'card sets'}` : ''
      ].filter(Boolean)
      return `Manage Access of ${parts.join(' and ')}`
    }
    if (resources[0]?.label?.trim()) {
      return `Manage Access of "${resources[0].label.trim()}"`
    }

    const subject = this.subjectUri ? sym(this.subjectUri) : undefined
    const subjectLabel = subject ? label(subject).trim() : ''

    if (!subjectLabel || subjectLabel === 'this resource') {
      return 'Manage Access of "this resource"'
    }
    return `Manage Access of "${subjectLabel}"`
  }

  private isContainer (): boolean {
    return Boolean(this.subjectUri && new URL(this.subjectUri).pathname.endsWith('/'))
  }

  private async loadAccessContext (): Promise<void> {
    const requestVersion = ++this.accessContextRequestVersion
    const subjectUri = this.subjectUri
    this.accessContext = undefined
    this.accessContextSubjectUri = undefined
    this.accessContextError = ''
    this.accessContextLoading = Boolean(subjectUri)

    if (!subjectUri) {
      this.accessContextLoading = false
      return
    }

    try {
      if (this.accessGrants === undefined && this.isConnected) {
        const accessGrants = await this.loadMergedAccessGrants()
        if (requestVersion !== this.accessContextRequestVersion || this.subjectUri !== subjectUri) {
          return
        }
        this.accessGrants = accessGrants
      }

      const accessContext = await solidLogicSingleton.acl.findEffectiveAcl(subjectUri)
      if (requestVersion !== this.accessContextRequestVersion || this.subjectUri !== subjectUri) {
        return
      }

      this.accessContext = accessContext
      this.accessContextSubjectUri = subjectUri
      if (this.accessContext?.inherited && !(this.accessGrants?.length)) {
        // findAccessGrants only reports ACLs attached directly to the resource.
        // Inherited permissions are the effective grants users need to review.
        this.accessGrants = this.accessContext.authorizations
      }
      this.refreshContainerScopeAnalysis()
      this.protectedTarget = solidLogicSingleton.acl.isProtectedResource(subjectUri)
      if (this.protectedTarget) {
        this.refreshScopedAccessGrantDrafts()
      }
    } catch (error) {
      if (requestVersion !== this.accessContextRequestVersion || this.subjectUri !== subjectUri) {
        return
      }

      this.accessContextError = error instanceof Error && error.message.trim()
        ? error.message
        : 'Unable to load access settings for this resource.'
      debug.error('Failed to load access control context', error)
    } finally {
      if (requestVersion === this.accessContextRequestVersion && this.subjectUri === subjectUri) {
        this.accessContextLoading = false
      }
    }
  }

  private async ensureAccessContext (): Promise<boolean> {
    if (!this.subjectUri) {
      return false
    }

    // Direct method calls are used by consumers and unit tests before the
    // element is connected; the rendered controls are always guarded below.
    if (!this.isConnected) {
      return true
    }

    if (this.accessContextSubjectUri === this.subjectUri && this.accessContext && !this.accessContextError) {
      return true
    }

    await this.loadAccessContext()
    return this.accessContextSubjectUri === this.subjectUri && Boolean(this.accessContext) && !this.accessContextError
  }

  private canMutate (): boolean {
    if (!this.isConnected) {
      return true
    }

    if (!this.subjectUri) {
      return true
    }

    return Boolean(
      this.subjectUri &&
      this.accessContextSubjectUri === this.subjectUri &&
      this.accessContext &&
      !this.accessContextLoading &&
      !this.accessContextError
    )
  }

  private canQueueAccess (): boolean {
    if (this.canMutate() && !this.hasMixedContainerPolicy()) return true
    const resources = this.getTargetResources()
    return !this.accessContextLoading && resources.length > 1 && resources.every(resource =>
      resource.type === 'questionnaire' && Boolean(resource.notificationUri) && resource.uri.endsWith('/')
    )
  }

  private async retryAccessContext () {
    await this.loadAccessContext()
  }

  private getInheritedContainerDisplayName (containerUri: string): string {
    const container = sym(containerUri)
    const isStorageRoot = solidLogicSingleton.resource.isStorageRoot(container)
    const currentUser = authn.currentUser()
    const profileStorage = currentUser
      ? solidLogicSingleton.profile.findStorage(currentUser)
      : null
    const isProfileStorageRoot = profileStorage?.toString() === container.toString()

    if (isStorageRoot || isProfileStorageRoot) {
      return 'your main storage'
    }

    return label(container).trim()
  }

  private renderSharingInformation () {
    if (!this.accessContext) {
      return html``
    }

    const isCustomSharing = !this.accessContext.inherited
    const inheritedContainer = this.accessContext?.effectiveContainer
    const defaultContainer = inheritedContainer
      ? this.getInheritedContainerDisplayName(inheritedContainer)
      : 'the parent container'
    return html`
      <div class="access-control-sharing-state-panel">
        ${isCustomSharing
          ? html`
            <div class="access-control-sharing-state-custom-row">
              <p>This resource has its own sharing settings.</p>
              ${!this.protectedTarget
                ? html`
                  <solid-ui-button
                    type="button"
                    variant="tertiary"
                    aria-label="Reset custom sharing to default"
                    @click=${this.onResetToDefault}
                  >
                    Reset to default
                  </solid-ui-button>
                `
                : html``}
            </div>
          `
          : inheritedContainer
            ? html`<p>This resource inherits sharing settings from <strong>${defaultContainer}</strong>.</p>`
            : html`<p>This resource inherits sharing settings, but no inherited default is available.</p>`}
        ${this.protectedTarget
          ? html`<p class="access-control-sharing-state-protected-message">This is a protected storage resource. Its primary access-control settings cannot be reset here.</p>`
          : html``}
      </div>
    `
  }

  private renderSharingState () {
    if (!this.accessContext || !this.advancedSharingOpen) {
      return html``
    }

    return html`
      <section
        class="access-control-sharing-state"
        aria-labelledby="access-control-advanced-sharing-heading"
      >
        ${this.renderSharingInformation()}
        ${this.renderAdvancedSharing()}
      </section>
    `
  }

  private getSelectedContainerScope (): ContainerAccessScope {
    return this.containerScope
  }

  private hasMixedContainerPolicy (): boolean {
    return this.isContainer() && this.containerScopeAnalysis?.mixed === true
  }

  private renderAccessContextState () {
    if (this.accessContextLoading) {
      return html`<p class="access-control-loading" role="status">Loading access settings...</p>`
    }

    if (this.accessContextError) {
      return html`
        <solid-ui-error-state
          title="Could not load access settings"
          message=${this.accessContextError}
        >
          ${this.canQueueAccess()
            ? html`<p>You can still add a recipient to the selected quizzes. Any that cannot be checked will be reported.</p>`
            : html``}
          <solid-ui-button type="button" variant="secondary" @click=${this.retryAccessContext}>
            Retry
          </solid-ui-button>
        </solid-ui-error-state>
      `
    }

    if (!this.accessContext) {
      return html`<p role="status">Access settings are not ready yet.</p>`
    }

    return html``
  }

  private renderMixedContainerWarning () {
    if (!this.hasMixedContainerPolicy()) {
      return html``
    }

    return html`
      <div class="access-control-mixed-policy-warning" role="alert">
        <strong>This container has different access settings for the folder and its contents.</strong>
        <span>${this.canQueueAccess()
          ? 'You can still add a recipient to the selected quizzes. Each folder and its contents will be checked separately.'
          : 'Changing this mixed policy is an advanced feature. You can still change access for the folder or its contents separately below.'}</span>
      </div>
    `
  }

  private getScopedAccessGrants (scope = this.getSelectedContainerScope()): Authorization[] {
    const grants = this.accessGrants ?? []
    if (!this.isContainer() || !this.subjectUri || this.protectedTarget) {
      return grants
    }
    return filterAuthorizationsByContainerScope(this.subjectUri, grants, scope, this.accessContext?.inherited ?? false)
  }

  private refreshScopedAccessGrantDrafts () {
    const scopedAccessGrants = this.getScopedAccessGrants()
    this.accessGrantDrafts = createAccessGrantDrafts(scopedAccessGrants)
    this.authenticatedAccessRoleValue = getAuthenticatedAccessRole(scopedAccessGrants)
    this.publicAccessRoleValue = getPublicAccessRole(scopedAccessGrants)
  }

  private selectContainerScope (scope: 'folder+contents' | 'contents' | 'folder') {
    this.containerScope = scope
    this.refreshScopedAccessGrantDrafts()
  }

  private renderAdvancedSharing () {
    if (!this.advancedSharingOpen) return html``

    return html`
      <section
        id="access-control-advanced-sharing"
        class="access-control-advanced-sharing"
        role="group"
        aria-labelledby="access-control-advanced-sharing-heading"
        aria-describedby="access-control-advanced-sharing-description"
      >
        <h2 id="access-control-advanced-sharing-heading">Advanced sharing</h2>
        <p id="access-control-advanced-sharing-description">
          <span class="access-control-advanced-sharing-description-line">Use this option when the folder and its contents have different access requirements.</span>
          <span class="access-control-advanced-sharing-description-line">Choose which access settings to edit.</span>
          <span class="access-control-advanced-sharing-description-line">Save Changes applies your current edits only to that scope.</span>
        </p>
        ${this.isContainer()
          ? html`
            <button
              type="button"
              class="access-control-same-access-toggle"
              role="switch"
              aria-checked=${this.containerScope === 'folder+contents' ? 'true' : 'false'}
              @click=${() => {
                const checked = this.containerScope !== 'folder+contents'
                this.selectContainerScope(checked
                  ? 'folder+contents'
                  : this.containerScope === 'contents' ? 'contents' : 'folder')
              }}
            >
              <span class="access-control-switch-track" aria-hidden="true">
                <span class="access-control-switch-thumb"></span>
              </span>
              <span>Use the same access for this folder and its contents</span>
            </button>
            <div class="access-control-advanced-sharing-options">
              <solid-ui-button
                type="button"
                variant=${this.containerScope === 'folder' ? 'primary' : 'secondary'}
                aria-pressed=${this.containerScope === 'folder' ? 'true' : 'false'}
                @click=${() => { this.selectContainerScope('folder') }}
              >
                Folder Only
              </solid-ui-button>
              <solid-ui-button
                type="button"
                variant=${this.containerScope === 'contents' ? 'primary' : 'secondary'}
                aria-pressed=${this.containerScope === 'contents' ? 'true' : 'false'}
                @click=${() => { this.selectContainerScope('contents') }}
              >
                Contents Only
              </solid-ui-button>
            </div>
          `
          : html``}
        <div class="access-control-advanced-sharing-actions">
          <solid-ui-button
            type="button"
            variant="ghost"
            aria-label="Close advanced sharing"
            title="Close advanced sharing"
            @click=${this.closeAdvancedSharing}
          >
            <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
            <span class="sr-only">Close</span>
          </solid-ui-button>
        </div>
      </section>
    `
  }

  protected render () {
    const dialogTitle = this.getDialogTitle()

    return html`
      <solid-ui-dialog title=${dialogTitle}>
        <form @submit=${this.onSubmit}>
          <solid-ui-dialog-content>
            ${this.renderAccessContextState()}
            ${this.renderMixedContainerWarning()}
          <questionaire-access-control-add-access
              .disabled=${!this.canQueueAccess() || this.saveErrors.length > 0}
              .principalInputValue=${this.principalInputValue}
              .addAccessRoleValue=${this.addAccessRoleValue}
              .pendingAccessGrants=${this.pendingAccessGrants}
              .inputError=${this.inputError}
              .asyncOptionsProvider=${accessPrincipalOptionsProvider}
              @target-input=${this.onPrincipalInput}
              @target-selected=${this.onPrincipalSelect}
              @role-changed=${this.onAddAccessRoleInput}
              @pending-grant-removed=${this.onPendingGrantRemoved}
            ></questionaire-access-control-add-access>
            <questionaire-access-control-shared-access
              .disabled=${!this.canMutate() || this.hasMixedContainerPolicy() || this.saveErrors.length > 0}
              .resourceCount=${this.getTargetResources().length}
              .accessGrantViewModels=${getAccessGrantViewModels(this.accessGrantDrafts)}
              @access-grant-role-changed=${this.onAccessGrantRoleInput}
            ></questionaire-access-control-shared-access>
            <questionaire-access-control-general-access
              .disabled=${!this.canMutate() || this.hasMixedContainerPolicy() || this.saveErrors.length > 0}
              .subjectUri=${this.subjectUri}
              .authenticatedAccessRoleValue=${this.authenticatedAccessRoleValue}
              .publicAccessRoleValue=${this.publicAccessRoleValue}
              @authenticated-role-changed=${this.onAuthenticatedAccessRoleInput}
              @public-role-changed=${this.onPublicAccessRoleInput}
            ></questionaire-access-control-general-access>
            <questionaire-access-control-errors
              .errors=${this.saveErrors}
              .successfulChangesRefreshed=${this.successfulChangesRefreshed}
              .retryAvailable=${this.retryAccessWork.length > 0}
              .retrying=${this.submitting}
              @retry=${this.retryFailedAccessChanges}
              @close=${this.onCancelClick}
            ></questionaire-access-control-errors>
            ${this.renderSharingState()}
          </solid-ui-dialog-content>

          <solid-ui-dialog-footer>
            <div class="access-control-footer-actions">
              <solid-ui-button
                variant="secondary"
                @click=${this.onCancelClick}
              >
                Cancel
              </solid-ui-button>
              <solid-ui-button
                ?disabled=${!this.canQueueAccess() || !this.hasUnsavedChanges() || this.submitting || this.saveErrors.length > 0}
                ?loading=${this.submitting}
                type="button"
                @click=${this.onSaveClick}
              >
                Save Changes
              </solid-ui-button>
            </div>
          </solid-ui-dialog-footer>
        </form>
      </solid-ui-dialog>
    `
  }

  private async onSubmit (e: Event) {
    e.preventDefault()

    if (this.submitting || !this.canQueueAccess()) {
      return
    }

    if (this.isConnected && this.canMutate() && !await this.ensureAccessContext()) {
      return
    }

    await this.commitPrincipalFromInputSafely()
  }

  private async onSaveClick () {
    if (this.submitting || !this.canQueueAccess()) {
      return
    }

    if (this.isConnected && this.canMutate() && !await this.ensureAccessContext()) {
      return
    }

    if (this.principalInputValue.trim()) {
      const committed = await this.commitPrincipalFromInputSafely()

      if (!committed) {
        return
      }
    }

    const scope = this.isContainer() && !this.protectedTarget
      ? this.getSelectedContainerScope()
      : 'file'
    await this.saveAccessChanges(scope === 'folder' ? 'container' : scope)
  }

  private onCancelClick () {
    this.close()
  }

  private closeAdvancedSharing () {
    this.advancedSharingOpen = false
  }

  private async onResetToDefault () {
    if (!this.subjectUri || !this.canMutate() || !this.accessContext || this.accessContext.inherited || this.submitting || this.hasMixedContainerPolicy()) return

    this.submitting = true
    this.errors = this.errors.filter(error => error.action === 'input')
    try {
      await solidLogicSingleton.acl.resetToDefault(this.subjectUri)
      await this.loadAccessContext()
      const directAccessGrants = await solidLogicSingleton.acl.findAccessGrants(this.subjectUri)
      this.accessGrants = this.accessContext?.inherited
        ? this.accessContext.authorizations
        : directAccessGrants
    } catch (error) {
      this.errors = [...this.errors, {
        action: 'reset',
        targetUri: this.subjectUri,
        label: 'Custom sharing',
        message: error instanceof Error ? error.message : 'Unable to reset sharing.'
      }]
      debug.error('Failed to reset access control', error)
    } finally {
      this.submitting = false
    }
  }

  private async saveAccessChanges (scope: AccessSaveScope = 'file') {
    if (this.submitting || !this.canQueueAccess()) {
      return
    }

    const canEditExisting = this.canMutate() && !this.hasMixedContainerPolicy()
    const changedAccessGrants = canEditExisting ? getChangedAccessGrants(this.accessGrantDrafts) : []
    const generalAccessChanges = canEditExisting ? this.getGeneralAccessChanges() : []

    if (!this.pendingAccessGrants.length && !changedAccessGrants.length && !generalAccessChanges.length) {
      return
    }

    if (!this.subjectUri) {
      return
    }

    this.submitting = true
    this.errors = this.errors.filter(error => error.action === 'input')
    this.successfulChangesRefreshed = true

    try {
      const accessChanges = buildAccessChanges({
        pendingAccessGrants: this.pendingAccessGrants,
        generalAccessChanges,
        changedAccessGrants
      })
      const newlyGrantedAgents = this.pendingAccessGrants
        .filter(grant => grant.subjectType === 'agent' && grant.role !== 'No Access')
        .map(grant => ({ uri: grant.subjectValue, label: grant.label }))

      const saveErrors = await this.applyChangesToResources(accessChanges, scope, newlyGrantedAgents)
      if (saveErrors.length) {
        this.errors = [...this.errors, ...saveErrors]
        this.principalInputValue = ''
        this.pendingAccessGrants = []

        try {
          this.accessGrants = await this.loadMergedAccessGrants()
        } catch (error) {
          this.successfulChangesRefreshed = false
          this.errors = [
            ...this.errors,
            {
              action: 'save',
              targetUri: this.subjectUri,
              label: 'Shared with list',
              message: error instanceof Error
                ? error.message
                : 'Unable to refresh the access list.'
            }
          ]
          debug.error('Failed to refresh access grants after save errors', error)
        }

        debug.error('Failed to save some access changes', saveErrors)
        return
      }

      this.principalInputValue = ''
      this.pendingAccessGrants = []
      this.close()
    } catch (error) {
      this.errors = [
        ...this.errors,
        {
          action: 'save',
          targetUri: this.subjectUri ?? '',
          label: 'Access changes',
          message: error instanceof Error
            ? error.message
            : 'Unexpected error while saving access changes.'
        }
      ]
    } finally {
      this.submitting = false
    }
  }

  private async applyChangesToResources (
    accessChanges: AccessChange[],
    scope: AccessSaveScope,
    newlyGrantedAgents: Array<{ uri: string, label: string }>,
    retryWork?: AccessRetryWork[]
  ): Promise<AccessSaveError[]> {
    const resources = this.getTargetResources()
    const multiple = resources.length > 1
    const sender = authn.currentUser()
    const errors: AccessSaveError[] = []
    const failedWork: AccessRetryWork[] = []
    const work = retryWork ?? resources.map(resource => ({
      resource,
      changes: resource.type === 'study-deck'
        ? accessChanges.map(change => change.role === 'No Access' || change.role === 'Viewer'
          ? change
          : { ...change, role: 'Viewer' as AccessRole })
        : accessChanges,
      scope: !resource.uri.endsWith('/')
        ? 'file' as AccessSaveScope
        : resource.type === 'questionnaire' && resource.notificationUri
          ? 'folder+contents' as AccessSaveScope
          : scope,
      newlyGrantedAgents,
      awaitingVerification: []
    }))

    for (const item of work) {
      const { resource, changes: resourceChanges, scope: resourceScope } = item
      const resourceLabel = this.getResourceLabel(resource)
      let applicableChanges: AccessChange[]
      try {
        applicableChanges = await this.removeSatisfiedAccessChanges(resource.uri, resourceChanges, resourceScope)
      } catch (error) {
        errors.push({
          action: 'save',
          targetUri: resource.uri,
          label: `${multiple ? `${resourceLabel}: ` : ''}Access verification`,
          message: error instanceof Error ? error.message : 'Unable to verify existing access.'
        })
        failedWork.push(item)
        continue
      }
      const resourceErrors = await applyAccessChanges(resource.uri, applicableChanges, {
        containerScope: resourceScope
      })
      errors.push(...resourceErrors.map(error => multiple
        ? { ...error, label: `${resourceLabel}: ${error.label}` }
        : error))

      const failedTargets = new Set(resourceErrors.map(error => error.targetUri))
      const failedChanges = applicableChanges.filter(change => failedTargets.has(change.subject.iri))
      const appliedGrants = applicableChanges.filter(change =>
        change.role !== 'No Access' && !failedTargets.has(change.subject.iri)
      )
      const previouslyApplied = item.awaitingVerification.filter(change =>
        !applicableChanges.some(candidate =>
          candidate.subject.type === change.subject.type && candidate.subject.iri === change.subject.iri
        )
      )
      const grantsToVerify = [...appliedGrants, ...previouslyApplied]
      let unverifiedGrants: AccessChange[] = []
      if (grantsToVerify.length) {
        let verificationMessage = 'The requested access could not be confirmed after saving.'
        try {
          unverifiedGrants = await this.removeSatisfiedAccessChanges(resource.uri, grantsToVerify, resourceScope)
        } catch (error) {
          unverifiedGrants = grantsToVerify
          verificationMessage = error instanceof Error ? error.message : 'Unable to verify the saved access.'
        }
        errors.push(...unverifiedGrants.map(change => ({
          action: 'grant' as const,
          targetUri: change.subject.iri,
          label: `${multiple ? `${resourceLabel}: ` : ''}${change.label}`,
          role: change.role,
          scope: resourceScope,
          message: verificationMessage
        })))
      }
      if (failedChanges.length || unverifiedGrants.length) {
        failedWork.push({
          ...item,
          changes: [...failedChanges, ...unverifiedGrants],
          awaitingVerification: [
            ...unverifiedGrants,
            ...item.awaitingVerification.filter(change =>
              failedChanges.some(failed =>
                failed.subject.type === change.subject.type && failed.subject.iri === change.subject.iri
              )
            )
          ]
        })
      }
      const unverifiedTargets = new Set(unverifiedGrants.map(change => change.subject.iri))
      const changedAgents = new Set(grantsToVerify
        .filter(change => change.subject.type === 'agent' && change.role !== 'No Access')
        .filter(change => !unverifiedTargets.has(change.subject.iri))
        .map(change => change.subject.iri))
      for (const agent of item.newlyGrantedAgents.filter(candidate => changedAgents.has(candidate.uri))) {
        if (failedTargets.has(agent.uri) || agent.uri === sender?.uri) continue
        if (resource.type !== 'document') {
          try {
            if (!this.store) throw new Error('No Solid store is available to send notifications.')
            if (!sender) throw new Error('Log in to send notifications.')
            const notify = resource.type === 'study-deck'
              ? sendStudyDeckShareNotification
              : sendQuestionnaireShareNotification
            await notify(
              this.store,
              sender,
              sym(agent.uri),
              sym(resource.notificationUri ?? resource.uri),
              resourceLabel
            )
          } catch (error) {
            errors.push({
              action: 'notify',
              targetUri: agent.uri,
              label: `${multiple ? `${resourceLabel}: ` : ''}Notification to ${agent.label}`,
              message: `Access was granted, but notification delivery failed. ${error instanceof Error ? error.message : ''}`.trim()
            })
            debug.error('Failed to send access notification', error)
          }
        } else {
          try {
            if (!this.store) throw new Error('No Solid store is available to send notifications.')
            if (!sender) throw new Error('Log in to send notifications.')
            await sendDocumentShareNotification(
              this.store,
              sender,
              sym(agent.uri),
              sym(resource.uri),
              resourceLabel
            )
          } catch (error) {
            errors.push({
              action: 'notify',
              targetUri: agent.uri,
              label: `${multiple ? `${resourceLabel}: ` : ''}Notification to ${agent.label}`,
              message: `Access was granted, but notification delivery failed. ${error instanceof Error ? error.message : ''}`.trim()
            })
            debug.error('Failed to send document notification', error)
          }
        }
      }
    }

    this.retryAccessWork = failedWork
    return errors
  }

  private async retryFailedAccessChanges () {
    if (this.submitting || !this.retryAccessWork.length) return
    this.submitting = true
    const notificationErrors = this.saveErrors.filter(error => error.action === 'notify')
    try {
      const errors = await this.applyChangesToResources([], 'file', [], this.retryAccessWork)
      this.errors = [...notificationErrors, ...errors]
      if (!this.errors.length) {
        this.close()
        return
      }
      try {
        this.accessGrants = await this.loadMergedAccessGrants()
        this.successfulChangesRefreshed = true
      } catch (error) {
        this.successfulChangesRefreshed = false
        this.errors = [...this.errors, {
          action: 'save',
          targetUri: this.subjectUri ?? '',
          label: 'Shared with list',
          message: error instanceof Error ? error.message : 'Unable to refresh the access list.'
        }]
        debug.error('Failed to refresh access grants after retry', error)
      }
    } catch (error) {
      this.errors = [...this.errors, {
        action: 'save',
        targetUri: this.subjectUri ?? '',
        label: 'Retry access changes',
        message: error instanceof Error ? error.message : 'Unexpected error while retrying access changes.'
      }]
      debug.error('Failed to retry access changes', error)
    } finally {
      this.submitting = false
    }
  }

  private async removeSatisfiedAccessChanges (
    resourceUri: string,
    changes: AccessChange[],
    scope: AccessSaveScope
  ): Promise<AccessChange[]> {
    if (!changes.length) return changes

    const context = await solidLogicSingleton.acl.findEffectiveAcl(resourceUri)
    return changes.filter(change => {
      const modes = solidLogicSingleton.acl.modesFromRole(change.role)
      if (!modes.length) return true
      const grants = context.authorizations.filter(grant =>
        !grant.condition?.length && getAuthorizationSubjectEntries(grant).some(subject =>
        subject.type === change.subject.type && subject.iri === change.subject.iri
        )
      )
      const scopes = scope === 'folder+contents' ? ['container', 'contents'] : [scope]
      return !scopes.every(requiredScope => modes.every(mode => grants.some(grant => {
        if (!grant.mode.includes(mode)) return false
        if (requiredScope === 'file') {
          return context.inherited ? grant.default.length > 0 : grant.accessTo.includes(resourceUri)
        }
        const grantScope = classifyAuthorizationScope(resourceUri, grant, context.inherited)
        return grantScope === 'folder+contents' || grantScope === (requiredScope === 'container' ? 'folder' : requiredScope)
      })))
    })
  }

  private onPrincipalInput (event: TargetInputEvent) {
    if (!this.canQueueAccess()) return
    this.principalInputValue = event.detail.value
    this.clearInputError()
  }

  private onPrincipalSelect (event: TargetSelectedEvent) {
    if (!this.canQueueAccess()) return
    this.queuePendingPrincipal(event.detail.value, this.addAccessRoleValue, event.detail.label, undefined, event.detail.targetKind)
  }

  private getGeneralAccessChanges (): AccessChange[] {
    if (!this.subjectUri) {
      return []
    }

    const accessGrants = this.getScopedAccessGrants()
    const currentAuthenticatedRole = getAuthenticatedAccessRole(accessGrants)
    const currentPublicRole = getPublicAccessRole(accessGrants)

    const authenticatedChange = this.authenticatedAccessRoleValue === currentAuthenticatedRole
      ? undefined
      : {
          subject: Authenticated,
          role: this.authenticatedAccessRoleValue,
          label: 'Authenticated users'
        }

    const publicChange = this.publicAccessRoleValue === currentPublicRole
      ? undefined
      : {
          subject: Public,
          role: this.publicAccessRoleValue,
          label: 'Public'
        }

    return [authenticatedChange, publicChange].filter(isDefined)
  }

  private onAddAccessRoleInput (event: RoleChangedEvent) {
    if (!this.canQueueAccess()) return
    this.addAccessRoleValue = event.detail.role
    this.pendingAccessGrants = this.pendingAccessGrants.map(grant => ({
      ...grant,
      role: event.detail.role
    }))
  }

  private onAuthenticatedAccessRoleInput (event: RoleChangedEvent) {
    if (!this.canMutate() || this.hasMixedContainerPolicy()) return
    this.authenticatedAccessRoleValue = event.detail.role
  }

  private onPublicAccessRoleInput (event: RoleChangedEvent) {
    if (!this.canMutate() || this.hasMixedContainerPolicy()) return
    this.publicAccessRoleValue = event.detail.role
  }

  private onAccessGrantRoleInput (event: AccessGrantRoleChangedEvent) {
    if (!this.canMutate() || this.hasMixedContainerPolicy()) return
    this.accessGrantDrafts = this.accessGrantDrafts.map(draft =>
      draft.id === event.detail.id
        ? { ...draft, role: event.detail.role }
        : draft
    )
  }

  private onPendingGrantRemoved (event: PendingGrantRemovedEvent) {
    if (!this.canQueueAccess()) return
    this.pendingAccessGrants = this.pendingAccessGrants.filter((_, pendingIndex) => pendingIndex !== event.detail.index)
  }

  private hasUnsavedChanges (): boolean {
    return Boolean(
      this.pendingAccessGrants.length ||
      this.principalInputValue.trim() ||
      (this.canMutate() && !this.hasMixedContainerPolicy() && (
        getChangedAccessGrants(this.accessGrantDrafts).length ||
        this.getGeneralAccessChanges().length
      ))
    )
  }

  private async commitPrincipalFromInput (): Promise<boolean> {
    if (!this.canQueueAccess()) {
      return false
    }

    const rawValue = this.principalInputValue.trim()
    if (!rawValue) {
      return false
    }

    return this.queuePendingPrincipal(rawValue, this.addAccessRoleValue, undefined, rawValue)
  }

  private async commitPrincipalFromInputSafely (): Promise<boolean> {
    const inputSnapshot = this.principalInputValue.trim()

    try {
      return await this.commitPrincipalFromInput()
    } catch (error) {
      if (this.principalInputValue.trim() !== inputSnapshot) {
        debug.error('Ignored stale access-target validation error', error)
        return false
      }

      this.setInputError({
        action: 'input',
        label: 'Access target',
        targetUri: this.principalInputValue.trim(),
        message: 'We could not verify this access target. Check the value and try again.'
      })
      debug.error('Failed to commit pending access grants', error)
      return false
    }
  }

  private async queuePendingPrincipal (
    principal: string,
    role: AccessRole = this.addAccessRoleValue,
    preferredLabel?: string,
    inputSnapshot?: string,
    targetKind?: 'origin' | 'trustedApp'
  ): Promise<boolean> {
    const snapshot = inputSnapshot ?? this.principalInputValue.trim()
    const result = await this.createPendingAccessGrant(principal, role, preferredLabel, targetKind)

    if ('error' in result) {
      if (this.principalInputValue.trim() === snapshot) {
        this.setInputError(result.error)
      }
      debug.error('Failed to add access grant:', result.error.message)
      return false
    }

    const merged = [...this.pendingAccessGrants, result.grant]
    this.pendingAccessGrants = this.dedupePendingAccessGrants(merged)

    if (this.principalInputValue.trim() === snapshot) {
      this.clearInputError()
      this.principalInputValue = ''
    }

    return true
  }

  private async createPendingAccessGrant (
    principal: string,
    role: AccessRole = this.addAccessRoleValue,
    preferredLabel?: string,
    targetKind?: 'origin' | 'trustedApp'
  ): Promise<PendingAccessGrantCreationResult> {
    try {
      const normalizedPrincipal = principal.trim()
      const resolvedTarget = await resolveAccessTarget(normalizedPrincipal, preferredLabel)
      if (!resolvedTarget) {
        return {
          error: {
            action: 'input',
            label: 'Access target',
            targetUri: normalizedPrincipal,
            message: 'Could not verify this access target'
          }
        }
      }

      return {
        grant: {
          subjectType: resolvedTarget.subjectType,
          subjectValue: resolvedTarget.subjectValue,
          role,
          label: resolvedTarget.label,
          targetKind: targetKind ?? resolvedTarget.targetKind
        }
      }
    } catch (error) {
      return {
        error: {
          action: 'input',
          label: 'Access target',
          targetUri: principal,
          message: error instanceof Error && error.message.trim()
            ? error.message
            : 'Could not verify this access target'
        }
      }
    }
  }

  private dedupePendingAccessGrants (draftGrants: PendingAccessGrant[]): PendingAccessGrant[] {
    const grantsBySubject = new Map<string, PendingAccessGrant>()
    for (const draftGrant of draftGrants) {
      grantsBySubject.set(`${draftGrant.subjectType}:${draftGrant.subjectValue}`, draftGrant)
    }
    return [...grantsBySubject.values()]
  }
}
