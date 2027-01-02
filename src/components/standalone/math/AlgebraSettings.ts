import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import styles from './AlgebraSettings.styles.css'
import { algebraDifficultyForCorrect, algebraSkills, algebraSkillLabels, type AlgebraSkill } from './algebra'
import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import '~icons/lucide/play'
import '~icons/lucide/printer'

@customElement('questionaire-algebra-settings')
export default class AlgebraSettings extends LitElement {
  static styles = styles

  @property({ attribute: false })
  accessor skills: readonly AlgebraSkill[] = [...algebraSkills]

  @property({ attribute: false })
  accessor progress: Partial<Record<AlgebraSkill, number>> = {}

  private changeSkill (event: Event): void {
    const value = (event.currentTarget as HTMLElement & { value?: string }).value ?? 'mix'
    this.dispatchEvent(new CustomEvent('algebra-selection', {
      detail: value === 'mix' ? [...algebraSkills] : [value as AlgebraSkill]
    }))
  }

  render () {
    return html`
      <nav aria-label="Breadcrumb">
        <solid-ui-button variant="ghost" @click=${() => this.dispatchEvent(new Event('algebra-back'))}>Math</solid-ui-button>
        <span aria-hidden="true">›</span>
        <span aria-current="page">Algebra mechanics</span>
      </nav>
      <p class="eyebrow">Make it yours</p>
      <h1 tabindex="-1">Algebra mechanics</h1>
      <p class="intro">Expand, factorise, apply index laws and solve equations with negative signs and fractions.</p>
      <p class="progress">100 correct answers advances each skill. Current level:
        ${algebraDifficultyForCorrect(this.progress[this.skills[0] ?? algebraSkills[0]] ?? 0)}
      </p>
      <div class="settings-grid">
        <section class="skill-panel" aria-labelledby="algebra-skills">
          <h2 id="algebra-skills">Practice settings</h2>
          <label class="skill-selector">What would you like to practise?
            <solid-ui-combobox aria-label="Algebra skill"
              .value=${this.skills.length === algebraSkills.length ? 'mix' : this.skills[0] ?? 'mix'}
              @change=${this.changeSkill}>
              <solid-ui-combobox-option value="mix">Mix all skills</solid-ui-combobox-option>
              ${algebraSkills.map(skill => html`
                <solid-ui-combobox-option value=${skill}>${algebraSkillLabels[skill]}</solid-ui-combobox-option>
              `)}
            </solid-ui-combobox>
          </label>
        </section>
        <div class="actions">
          <section aria-labelledby="practice-online">
            <h2 id="practice-online"><icon-lucide-play aria-hidden="true"></icon-lucide-play>Practice online</h2>
            <p>A 10-question round with feedback after each answer.</p>
            <solid-ui-button variant="primary" ?disabled=${!this.skills.length}
              @click=${() => this.dispatchEvent(new Event('algebra-start'))}>
              Start practice <span aria-hidden="true">→</span>
            </solid-ui-button>
          </section>
          <slot name="print"></slot>
        </div>
      </div>
    `
  }
}
