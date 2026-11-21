import { customElement, WebComponent } from 'solid-ui'
import { css, html } from 'lit'
import { chatBubbleThemes, defaultChatBubbleTheme } from './registry'
import { renderChatBubble } from './ChatBubble'
import type { ChatBubbleTheme } from './types'

const previewStyle = (theme: ChatBubbleTheme): string =>
  `--chat-theme-preview-background: ${theme.previewBackground}`

@customElement('questionaire-chat-theme-picker')
export default class ChatThemePicker extends WebComponent {
  static styles = css`
    :host { display: block; }
    .chat-theme-picker { display: grid; gap: 10px; }
    .chat-theme-picker-heading h2, .chat-theme-live-preview h3 { margin: 0; color: #172033; font-size: 13px; }
    .chat-theme-picker-heading p { margin: 3px 0 0; color: #667085; font-size: 10px; }
    .chat-theme-gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; max-height: 220px; overflow: auto; }
    .chat-theme-option { display: grid; gap: 6px; padding: 8px; border: 1px solid #eaecf0; border-radius: 9px; color: #344054; background: #fff; text-align: left; cursor: pointer; }
    .chat-theme-option--selected { border-color: #6c5ce7; box-shadow: 0 0 0 2px rgba(108, 92, 231, .2); }
    .chat-theme-option strong { font-size: 11px; }
    .chat-theme-option small { color: #667085; font-size: 9px; line-height: 1.3; }
    .chat-theme-preview { display: grid; gap: 3px; padding: 7px; border-radius: 7px; background: var(--chat-theme-preview-background); }
    .chat-theme-live-preview { display: grid; gap: 5px; padding-top: 8px; border-top: 1px solid #eaecf0; }
    .chat-bubble { position: relative; display: grid; width: min(100%, 300px); min-height: 58px; box-sizing: border-box; padding: 14px 18px; color: var(--chat-bubble-color); background: var(--chat-bubble-art) center / 100% 100% no-repeat; overflow-wrap: anywhere; }
    .chat-bubble--outgoing { justify-self: end; }
    .chat-bubble strong { position: relative; z-index: 1; margin-bottom: 2px; font-size: 9px; }
    .chat-bubble-text { position: relative; z-index: 1; white-space: pre-wrap; font-size: 10px; line-height: 1.4; }
    .chat-theme-preview .chat-bubble { min-height: 32px; padding: 8px 10px; }
    .chat-theme-preview .chat-bubble-text { font-size: 8px; }
    .chat-theme-preview .chat-bubble strong { display: none; }
  `
  selectedThemeId = defaultChatBubbleTheme.id

  onSelect?: (theme: ChatBubbleTheme) => void

  protected render () {
    const selected = chatBubbleThemes.find(theme => theme.id === this.selectedThemeId) ?? defaultChatBubbleTheme
    return html`
      <section class="chat-theme-picker" aria-labelledby="chat-theme-picker-title">
        <div class="chat-theme-picker-heading">
          <div>
            <h2 id="chat-theme-picker-title">Chat bubble theme</h2>
            <p>Preview a theme before saving it for your conversations.</p>
          </div>
        </div>
        <div class="chat-theme-gallery">
          ${chatBubbleThemes.map(theme => html`
            <button
              class="chat-theme-option ${theme.id === selected.id ? 'chat-theme-option--selected' : ''}"
              type="button"
              aria-pressed=${theme.id === selected.id}
              @click=${() => this.onSelect?.(theme)}
            >
              <span class="chat-theme-preview" style=${previewStyle(theme)}>
                ${renderChatBubble('Hello there', 'incoming', theme)}
                ${renderChatBubble('Hi! Nice to see you.', 'outgoing', theme)}
              </span>
              <strong>${theme.name}</strong>
              <small>${theme.description}</small>
            </button>
          `)}
        </div>
        <div class="chat-theme-live-preview" aria-label="Live conversation preview">
          <h3>Live preview</h3>
          ${renderChatBubble('This is how a longer message wraps in the bubble.', 'incoming', selected, 'Friend')}
          ${renderChatBubble('And this is how your messages will look.', 'outgoing', selected, 'You')}
        </div>
      </section>
    `
  }
}
