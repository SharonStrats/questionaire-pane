import { describe, expect, it } from 'vitest'
import { markdownToHtml } from './markdownToHtml'

describe('markdownToHtml', () => {
  it('renders headings, emphasis and lists', () => {
    const html = markdownToHtml('# Title\n\nSome *italic* and **bold** text.\n\n- One\n- Two\n\n1. First')
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('<p>Some <em>italic</em> and <strong>bold</strong> text.</p>')
    expect(html).toContain('<ul><li>One</li><li>Two</li></ul>')
    expect(html).toContain('<ol><li>First</li></ol>')
  })

  it('escapes HTML in the source', () => {
    expect(markdownToHtml('<script>alert(1)</script>')).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
  })
})
