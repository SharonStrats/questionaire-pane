import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { showDialog } from 'solid-ui'
import type { LiveStore, NamedNode } from 'rdflib'
import StudyPlannerAddDialog from '../study-planner/StudyPlannerAddDialog'
import { createMathPracticeAssignmentResource, type MathPracticeModule } from '../../../service/mathAssignments'
import styles from './MathPlannerButton.styles.css'
import 'solid-ui/components/button'

@customElement('questionaire-math-planner-button')
export default class MathPlannerButton extends LitElement {
  static styles = styles

  @property({ attribute: false }) accessor store: LiveStore | null = null
  @property({ attribute: false }) accessor user: NamedNode | null = null
  @property({ type: String }) accessor module: MathPracticeModule = 'multiplication'
  @property({ type: String }) accessor activityTitle = ''
  @property({ type: Number }) accessor maximum = 30
  @property({ type: Number }) accessor defaultCount = 10
  @property({ attribute: false }) accessor tables: readonly number[] = []

  private get questionCount (): number {
    const value = Number(this.renderRoot.querySelector<HTMLInputElement>('input')?.value)
    return Math.max(1, Math.min(this.maximum, value || this.defaultCount))
  }

  private addToPlanner (): void {
    if (!this.store || !this.user) return
    showDialog<StudyPlannerAddDialog>(StudyPlannerAddDialog, {
      props: {
        activityTitle: this.activityTitle,
        activityLabel: 'math practice',
        store: this.store,
        user: this.user,
        createActivityResource: () => createMathPracticeAssignmentResource(
          this.store!, this.user!, this.module, this.activityTitle, this.questionCount, this.tables
        )
      }
    })
  }

  render () {
    return html`
      <section aria-labelledby="math-planner-heading">
        <div>
          <h2 id="math-planner-heading">Study Planner</h2>
          <p>Schedule this math practice for yourself or assign it to someone else.</p>
        </div>
        <label>
          Number of questions
          <input type="number" min="1" max=${this.maximum} .value=${String(this.defaultCount)}>
        </label>
        <solid-ui-button variant="primary" ?disabled=${!this.store || !this.user} @click=${this.addToPlanner}>
          Add to Study Planner
        </solid-ui-button>
      </section>
    `
  }
}
