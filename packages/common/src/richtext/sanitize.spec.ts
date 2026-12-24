import {
  extractMentions,
  renderTipTapToSafeHtml,
  sanitizeTipTapDoc,
  sanitizeTipTapToHtml,
  tipTapToPlainText,
} from './sanitize';

describe('richtext sanitize (doc 20 XSS corpus)', () => {
  it('renders a normal doc with allowed marks/nodes as expected HTML', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hello ', marks: [] },
            { type: 'text', text: 'world', marks: [{ type: 'bold' }] },
            { type: 'mention', attrs: { id: 'u1', label: 'Ada' } },
          ],
        },
      ],
    };
    const { html, mentions } = sanitizeTipTapToHtml(doc);
    expect(html).toContain('<strong>world</strong>');
    expect(html).toContain('data-mention-id="u1"');
    expect(html).toContain('@Ada');
    expect(mentions).toEqual([{ id: 'u1', label: 'Ada' }]);
  });

  it('rejects a fabricated raw-html node type entirely (unwraps to its children)', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'html',
          attrs: { html: '<script>alert(1)</script>' },
          content: [{ type: 'text', text: 'safe text' }],
        },
      ],
    };
    const sanitized = sanitizeTipTapDoc(doc);
    const html = renderTipTapToSafeHtml(sanitized);
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('safe text');
  });

  it('strips <script> if it ever appeared as literal text content (still escaped, never executable)', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '<script>alert(1)</script>' }] }],
    };
    const html = renderTipTapToSafeHtml(sanitizeTipTapDoc(doc));
    expect(html).not.toMatch(/<script>/i);
    expect(html).toContain('&lt;script&gt;');
  });

  it('drops style marks / attrs (no CSS-expression injection surface exists in the schema)', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { style: 'background:url(javascript:alert(1))' },
          content: [{ type: 'text', text: 'x', marks: [{ type: 'style', attrs: { style: 'expression(alert(1))' } }] }],
        },
      ],
    };
    const html = renderTipTapToSafeHtml(sanitizeTipTapDoc(doc));
    expect(html).not.toMatch(/style=/i);
    expect(html).not.toMatch(/expression\(/i);
  });

  it('drops on* event-handler attrs on a mention node', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'mention',
              attrs: { id: 'u1', label: 'x', onclick: 'alert(1)', onmouseover: 'alert(2)' },
            },
          ],
        },
      ],
    };
    const html = renderTipTapToSafeHtml(sanitizeTipTapDoc(doc));
    expect(html).not.toMatch(/onclick/i);
    expect(html).not.toMatch(/onmouseover/i);
  });

  it('rejects javascript: URIs on link marks', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'click', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }],
        },
      ],
    };
    const html = renderTipTapToSafeHtml(sanitizeTipTapDoc(doc));
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).not.toContain('<a');
  });

  it('rejects data: URIs on link marks', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'data:text/html,<script>alert(1)</script>' } }] },
          ],
        },
      ],
    };
    const html = renderTipTapToSafeHtml(sanitizeTipTapDoc(doc));
    expect(html).not.toMatch(/data:/i);
    expect(html).not.toContain('<a');
  });

  it('allows http(s) and relative link hrefs', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a', marks: [{ type: 'link', attrs: { href: 'https://example.com/x' } }] },
            { type: 'text', text: 'b', marks: [{ type: 'link', attrs: { href: '/internal/path' } }] },
          ],
        },
      ],
    };
    const html = renderTipTapToSafeHtml(sanitizeTipTapDoc(doc));
    expect(html).toContain('href="https://example.com/x"');
    expect(html).toContain('href="/internal/path"');
  });

  it('never emits a raw <style> or <script> tag even from a deeply nested hostile tree', () => {
    const evil = { type: 'script', content: [{ type: 'text', text: 'document.cookie' }] };
    let doc: any = evil;
    for (let i = 0; i < 10; i++) {
      doc = { type: 'paragraph', content: [doc] };
    }
    doc = { type: 'doc', content: [doc] };
    const html = renderTipTapToSafeHtml(sanitizeTipTapDoc(doc));
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<style/i);
  });

  it('caps runaway recursion depth without throwing', () => {
    let doc: any = { type: 'text', text: 'bottom' };
    for (let i = 0; i < 100; i++) {
      doc = { type: 'paragraph', content: [doc] };
    }
    doc = { type: 'doc', content: [doc] };
    expect(() => sanitizeTipTapDoc(doc)).not.toThrow();
  });

  it('produces a valid empty doc for null/garbage input instead of throwing', () => {
    expect(sanitizeTipTapDoc(null)).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [] }] });
    expect(sanitizeTipTapDoc('not an object')).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [] }] });
    expect(sanitizeTipTapDoc({ type: 'notadoc' })).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [] }] });
  });

  it('extracts plain text ignoring markup/mentions rendering as @label', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hi ' },
            { type: 'mention', attrs: { id: 'u2', label: 'Bob' } },
            { type: 'text', text: ', please review' },
          ],
        },
      ],
    };
    expect(tipTapToPlainText(sanitizeTipTapDoc(doc))).toBe('Hi @Bob, please review');
  });

  it('de-duplicates repeated mentions of the same user', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'mention', attrs: { id: 'u1', label: 'Ada' } },
            { type: 'text', text: ' and ' },
            { type: 'mention', attrs: { id: 'u1', label: 'Ada' } },
          ],
        },
      ],
    };
    expect(extractMentions(sanitizeTipTapDoc(doc))).toEqual([{ id: 'u1', label: 'Ada' }]);
  });
});
