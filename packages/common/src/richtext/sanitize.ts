/**
 * Rich-text (comment body) sanitization — doc 20 (Collaboration).
 *
 * Comments are authored client-side as TipTap JSON (a ProseMirror document
 * tree) and stored as TipTap JSON server-side (`bodyJson`), per the doc's own
 * decision. Two independent layers guard against a hostile client:
 *
 *  1. `sanitizeTipTapDoc` — an allowlist walk over the JSON tree itself.
 *     Unknown node/mark types are dropped (their text content is kept,
 *     unwrapped, so a stripped node doesn't silently delete a user's words);
 *     `link` mark `href`s are validated to `http(s)://` only; a `mention`
 *     node's attrs are reduced to a plain `{id, label}` pair (no arbitrary
 *     attributes survive). This is the primary defense — it never lets an
 *     unrecognized node type (e.g. a fabricated "html"/"raw" node) reach the
 *     renderer at all.
 *  2. `renderTipTapToSafeHtml` — converts the *already-sanitized* JSON into
 *     an HTML string for contexts that need plain HTML (email bodies,
 *     server-side previews) by manually escaping all text content (no
 *     string interpolation of untrusted values into markup) and then running
 *     the result through `sanitize-html` with a matching allowlist as a
 *     second, independent belt-and-suspenders pass.
 *
 * The portal/customer UI never renders raw HTML via `dangerouslySetInnerHTML`
 * — `RichTextRenderer` (`@rocketcrm/ui`) renders the sanitized JSON through a
 * read-only TipTap instance, which builds its own DOM from typed node
 * definitions and cannot execute injected markup. `renderTipTapToSafeHtml`
 * exists only for non-React contexts (email templates).
 */
import sanitizeHtml from 'sanitize-html';

export type TipTapNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};

export type TipTapDoc = TipTapNode;

export interface SanitizedMention {
  id: string;
  label: string;
}

const ALLOWED_NODE_TYPES = new Set([
  'doc',
  'paragraph',
  'text',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'codeBlock',
  'hardBreak',
  'blockquote',
  'mention',
]);

const ALLOWED_MARK_TYPES = new Set(['bold', 'italic', 'code', 'link', 'strike']);

const SAFE_URL_SCHEMES = ['http:', 'https:'];

function isSafeHref(href: unknown): href is string {
  if (typeof href !== 'string' || href.length === 0) return false;
  try {
    // A relative path (no scheme) is safe by construction — it can't be
    // `javascript:`/`data:`. Only validate absolute URLs' schemes.
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) return true;
    const url = new URL(href);
    return SAFE_URL_SCHEMES.includes(url.protocol);
  } catch {
    return false;
  }
}

const MAX_DEPTH = 32;

/** Recursively strip disallowed node/mark types, unwrapping (not deleting) unknown nodes' content. */
function sanitizeNode(node: unknown, depth: number): TipTapNode[] {
  if (depth > MAX_DEPTH || node == null || typeof node !== 'object') return [];
  const n = node as TipTapNode;

  // Text nodes: keep text, drop disallowed marks, validate link hrefs.
  if (n.type === 'text') {
    const text = typeof n.text === 'string' ? n.text : '';
    if (!text) return [];
    const marks = (n.marks ?? []).filter((m) => {
      if (!ALLOWED_MARK_TYPES.has(m.type)) return false;
      if (m.type === 'link') {
        return isSafeHref(m.attrs?.href);
      }
      return true;
    });
    const cleanedMarks = marks.map((m) =>
      m.type === 'link' ? { type: 'link', attrs: { href: String(m.attrs?.href) } } : { type: m.type },
    );
    return [{ type: 'text', text, ...(cleanedMarks.length ? { marks: cleanedMarks } : {}) }];
  }

  if (n.type === 'mention') {
    const id = typeof n.attrs?.id === 'string' ? n.attrs.id : '';
    const label = typeof n.attrs?.label === 'string' ? n.attrs.label : '';
    if (!id) return [];
    return [{ type: 'mention', attrs: { id, label: label.slice(0, 200) } }];
  }

  const children = Array.isArray(n.content)
    ? n.content.flatMap((child) => sanitizeNode(child, depth + 1))
    : [];

  if (!ALLOWED_NODE_TYPES.has(n.type)) {
    // Unwrap: keep the sanitized children in place of the disallowed wrapper
    // so a hostile/unknown node type can't smuggle content past the walk,
    // but a user's actual words aren't silently deleted either.
    return children;
  }

  const node2: TipTapNode = { type: n.type };
  if (children.length) node2.content = children;
  return [node2];
}

/** Sanitize a whole TipTap document. Always returns a valid `doc` node. */
export function sanitizeTipTapDoc(input: unknown): TipTapDoc {
  if (input == null || typeof input !== 'object' || (input as TipTapNode).type !== 'doc') {
    return { type: 'doc', content: [{ type: 'paragraph', content: [] }] };
  }
  const sanitized = sanitizeNode(input, 0)[0] ?? { type: 'doc' };
  if (!sanitized.content || sanitized.content.length === 0) {
    sanitized.content = [{ type: 'paragraph', content: [] }];
  }
  return sanitized;
}

/** Extract every `mention` node's {id, label} from a (sanitized) doc, de-duplicated. */
export function extractMentions(doc: TipTapDoc): SanitizedMention[] {
  const seen = new Map<string, SanitizedMention>();
  const walk = (node: TipTapNode) => {
    if (node.type === 'mention' && typeof node.attrs?.id === 'string') {
      const id = node.attrs.id as string;
      if (!seen.has(id)) {
        seen.set(id, { id, label: typeof node.attrs.label === 'string' ? (node.attrs.label as string) : id });
      }
    }
    node.content?.forEach(walk);
  };
  walk(doc);
  return [...seen.values()];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function nodeToHtml(node: TipTapNode): string {
  switch (node.type) {
    case 'doc':
      return (node.content ?? []).map(nodeToHtml).join('');
    case 'paragraph':
      return `<p>${(node.content ?? []).map(nodeToHtml).join('')}</p>`;
    case 'heading':
      return `<h4>${(node.content ?? []).map(nodeToHtml).join('')}</h4>`;
    case 'bulletList':
      return `<ul>${(node.content ?? []).map(nodeToHtml).join('')}</ul>`;
    case 'orderedList':
      return `<ol>${(node.content ?? []).map(nodeToHtml).join('')}</ol>`;
    case 'listItem':
      return `<li>${(node.content ?? []).map(nodeToHtml).join('')}</li>`;
    case 'blockquote':
      return `<blockquote>${(node.content ?? []).map(nodeToHtml).join('')}</blockquote>`;
    case 'codeBlock':
      return `<pre><code>${(node.content ?? []).map(nodeToHtml).join('')}</code></pre>`;
    case 'hardBreak':
      return '<br/>';
    case 'mention':
      return `<span class="mention" data-mention-id="${escapeHtml(String(node.attrs?.id ?? ''))}">@${escapeHtml(
        String(node.attrs?.label ?? ''),
      )}</span>`;
    case 'text': {
      let text = escapeHtml(node.text ?? '');
      for (const mark of node.marks ?? []) {
        if (mark.type === 'bold') text = `<strong>${text}</strong>`;
        else if (mark.type === 'italic') text = `<em>${text}</em>`;
        else if (mark.type === 'strike') text = `<s>${text}</s>`;
        else if (mark.type === 'code') text = `<code>${text}</code>`;
        else if (mark.type === 'link' && isSafeHref(mark.attrs?.href)) {
          text = `<a href="${escapeHtml(String(mark.attrs?.href))}" rel="noopener noreferrer nofollow">${text}</a>`;
        }
      }
      return text;
    }
    default:
      return (node.content ?? []).map(nodeToHtml).join('');
  }
}

const SANITIZE_HTML_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ['p', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'br', 'span', 'strong', 'em', 's', 'a'],
  allowedAttributes: {
    a: ['href', 'rel'],
    span: ['class', 'data-mention-id'],
  },
  allowedSchemes: ['http', 'https'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  // Belt-and-suspenders: even though our own renderer never emits these,
  // explicitly forbid style/on* attributes and script/style tags.
  exclusiveFilter: (frame) => frame.tag === 'script' || frame.tag === 'style',
};

/**
 * Render an *already-sanitized* TipTap doc to a safe HTML string, then run
 * the result through `sanitize-html` as an independent second pass. Used for
 * email bodies and any non-React rendering context; the portal/customer UI
 * itself renders the JSON directly via a read-only TipTap instance and never
 * calls this for on-screen display.
 */
export function renderTipTapToSafeHtml(doc: TipTapDoc): string {
  const raw = nodeToHtml(doc);
  return sanitizeHtml(raw, SANITIZE_HTML_OPTIONS);
}

/** Sanitize a raw (untrusted) TipTap JSON payload straight to safe HTML in one call. */
export function sanitizeTipTapToHtml(input: unknown): { json: TipTapDoc; html: string; mentions: SanitizedMention[] } {
  const json = sanitizeTipTapDoc(input);
  return { json, html: renderTipTapToSafeHtml(json), mentions: extractMentions(json) };
}

/** Plain-text extraction (for search snippets / notification previews). */
export function tipTapToPlainText(doc: TipTapDoc): string {
  const parts: string[] = [];
  const walk = (node: TipTapNode) => {
    if (node.type === 'text' && node.text) parts.push(node.text);
    if (node.type === 'mention') parts.push(`@${node.attrs?.label ?? ''}`);
    if (node.type === 'hardBreak' || node.type === 'paragraph') parts.push(' ');
    node.content?.forEach(walk);
  };
  walk(doc);
  return parts.join('').replace(/\s+/g, ' ').trim();
}
