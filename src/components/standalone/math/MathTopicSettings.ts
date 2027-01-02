import { html, LitElement } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import styles from './AlgebraSettings.styles.css'
import {
  mathTopicDefinitions,
  mathTopicDifficultyForCorrect,
  type MathTopic
} from './mathTopics'
import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import '~icons/lucide/play'

@customElement('questionaire-math-topic-settings')
export default class MathTopicSettings extends LitElement {
  static styles = styles

  @property({ attribute: false })
  accessor topic: MathTopic = 'linear-graphs'

  @property({ attribute: false })
  accessor skills: readonly string[] = []

  @property({ attribute: false })
  accessor progress: Partial<Record<string, number>> = {}

  private changeSkill (event: Event): void {
    const value = (event.currentTarget as HTMLElement & { value?: string }).value ?? 'mix'
    this.dispatchEvent(new CustomEvent('math-topic-selection', {
      detail: value === 'mix' ? [...mathTopicDefinitions[this.topic].skills] : [value]
    }))
  }

  render () {
    const definition = mathTopicDefinitions[this.topic]
    const level = mathTopicDifficultyForCorrect(this.progress[this.skills[0] ?? definition.skills[0]] ?? 0)
    return html`
      <nav aria-label="Breadcrumb">
        <solid-ui-button variant="ghost" @click=${() => this.dispatchEvent(new Event('math-topic-back'))}>Math</solid-ui-button>
        <span aria-hidden="true">›</span>
        <span aria-current="page">${definition.title}</span>
      </nav>
      <p class="eyebrow">Make it yours</p>
      <h1 tabindex="-1">${definition.title}</h1>
      <p class="intro">${definition.description}</p>
      <p class="progress">100 correct answers advances each skill. Current level: ${level}</p>
      <div class="settings-grid">
        <section class="skill-panel" aria-labelledby="topic-skills">
          <h2 id="topic-skills">Practice settings</h2>
          <label class="skill-selector">What would you like to practise?
            <solid-ui-combobox aria-label=${`${definition.title} skill`}
              .value=${this.skills.length === definition.skills.length ? 'mix' : this.skills[0] ?? 'mix'}
              @change=${this.changeSkill}>
              <solid-ui-combobox-option value="mix">Mix all skills</solid-ui-combobox-option>
              ${definition.skills.map(skill => html`
                <solid-ui-combobox-option value=${skill}>${definition.skillLabels[skill]}</solid-ui-combobox-option>
              `)}
            </solid-ui-combobox>
          </label>
        </section>
        <div class="actions">
          <section aria-labelledby="practice-online">
            <h2 id="practice-online"><icon-lucide-play aria-hidden="true"></icon-lucide-play>Practice online</h2>
            <p>A 10-question round with feedback after each answer.</p>
            <solid-ui-button variant="primary" @click=${() => this.dispatchEvent(new Event('math-topic-start'))}>
              Start practice <span aria-hidden="true">→</span>
            </solid-ui-button>
          </section>
        </div>
      </div>
    `
  }
}
