/**
 * Tiny, dependency-free Markdown renderer — enough for knowledge-base article
 * bodies (headings, lists, paragraphs, bold). Not a full CommonMark parser.
 */
import type { ReactNode } from 'react';

function inline(text: string): ReactNode {
  // Bold: **text**
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-semibold text-[var(--color-fg)]">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let list: string[] = [];

  const flushList = (key: number) => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`ul-${key}`} className="my-4 flex list-disc flex-col gap-1.5 pl-5 text-[var(--color-fg-muted)]">
        {list.map((item, i) => (
          <li key={i}>{inline(item)}</li>
        ))}
      </ul>,
    );
    list = [];
  };

  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    if (/^#{2,3}\s+/.test(line)) {
      flushList(idx);
      const text = line.replace(/^#{2,3}\s+/, '');
      blocks.push(
        <h2 key={idx} className="mt-8 mb-3 text-xl font-semibold tracking-tight">
          {inline(text)}
        </h2>,
      );
    } else if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      list.push(line.replace(/^\s*(?:[-*]|\d+\.)\s+/, ''));
    } else if (line.trim() === '') {
      flushList(idx);
    } else {
      flushList(idx);
      blocks.push(
        <p key={idx} className="my-3 leading-relaxed text-[var(--color-fg-muted)]">
          {inline(line)}
        </p>,
      );
    }
  });
  flushList(lines.length);

  return <div>{blocks}</div>;
}
