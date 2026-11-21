// @vitest-environment happy-dom

import { expect, it } from 'vitest'
import './ChatThemePicker'

it('registers the theme picker element', () => {
  expect(customElements.get('questionaire-chat-theme-picker')).toBeDefined()
})
