"use client";

import * as React from "react";
import { EditorContent, ReactRenderer, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import type { SuggestionProps } from "@tiptap/suggestion";
import {
  BoldIcon,
  CodeIcon,
  Italic as ItalicIcon,
  Link as LinkIcon,
  List as ListIcon,
  ListOrdered as ListOrderedIcon,
  Quote as QuoteIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * Structurally compatible with `@rocketcrm/common`'s `TipTapDoc` (the
 * sanitizer's type) — declared locally rather than importing across package
 * boundaries for a type-only need (this package has no runtime dependency on
 * `@rocketcrm/common`). The node/mark vocabulary below (paragraph, text,
 * heading, bulletList, orderedList, listItem, codeBlock, hardBreak,
 * blockquote, mention / bold, italic, code, link, strike) matches the
 * server-side allowlist exactly — every extension disabled here (underline,
 * horizontalRule, …) would otherwise produce content the sanitizer silently
 * strips.
 */
export type TipTapDoc = { type: string; content?: unknown[]; [key: string]: unknown };

// Re-exported from `mention-input.tsx` (same {id, label} shape) rather than a
// second, duplicate declaration — keeps one canonical `MentionCandidate` type
// shared by both this editor's mention extension and the standalone
// `MentionInput` pattern, and avoids an `export *` barrel collision.
export type { MentionCandidate } from "./mention-input";
import type { MentionCandidate } from "./mention-input";

export interface RichTextEditorProps {
  value: TipTapDoc;
  onChange: (doc: TipTapDoc) => void;
  /** Data source for the `@` mention popover — no network calls happen inside this component. */
  searchUsers?: (query: string) => Promise<MentionCandidate[]>;
  placeholder?: string;
  /** Character-count guard (doc 20's 20k-char cap) — warns near the limit, never hard-blocks typing. */
  maxLength?: number;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

const EMPTY_DOC: TipTapDoc = { type: "doc", content: [{ type: "paragraph", content: [] }] };

function ToolbarButton({
  active,
  onToggle,
  icon: Icon,
  label,
}: {
  active: boolean;
  onToggle: () => void;
  icon: typeof BoldIcon;
  label: string;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant={active ? "secondary" : "ghost"}
      onClick={onToggle}
      aria-label={label}
      aria-pressed={active}
      className="size-7"
    >
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
}

function buildMentionExtension(searchUsers?: (q: string) => Promise<MentionCandidate[]>) {
  return Mention.configure({
    HTMLAttributes: { class: "mention" },
    suggestion: {
      char: "@",
      items: async ({ query }: { query: string }) => (searchUsers ? searchUsers(query) : []),
      render: () => {
        let popup: HTMLDivElement | null = null;
        let renderer: ReactRenderer | null = null;
        return {
          onStart: (props: SuggestionProps<MentionCandidate>) => {
            popup = document.createElement("div");
            popup.className =
              "z-50 max-h-48 overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md";
            document.body.appendChild(popup);
            renderer = new ReactRenderer(MentionList, { props, editor: props.editor });
            popup.appendChild(renderer.element as HTMLElement);
            positionPopup(popup, props.clientRect);
          },
          onUpdate: (props: SuggestionProps<MentionCandidate>) => {
            renderer?.updateProps(props);
            if (popup) positionPopup(popup, props.clientRect);
          },
          onKeyDown: (props: { event: KeyboardEvent }) => {
            const instance = renderer?.ref as { onKeyDown?: (p: { event: KeyboardEvent }) => boolean } | null;
            return instance?.onKeyDown?.(props) ?? false;
          },
          onExit: () => {
            popup?.remove();
            renderer?.destroy();
          },
        };
      },
    },
  });
}

function positionPopup(popup: HTMLDivElement, clientRect?: (() => DOMRect | null) | null) {
  const rect = clientRect?.();
  if (!rect) return;
  popup.style.position = "absolute";
  popup.style.left = `${rect.left + window.scrollX}px`;
  popup.style.top = `${rect.bottom + window.scrollY + 4}px`;
}

const MentionList = React.forwardRef<
  { onKeyDown: (props: { event: KeyboardEvent }) => boolean },
  SuggestionProps<MentionCandidate>
>(function MentionList({ items, command }, ref) {
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => setIndex(0), [items]);

  const select = React.useCallback(
    (i: number) => {
      const item = items[i];
      if (item) command({ id: item.id, label: item.label } as never);
    },
    [items, command],
  );

  React.useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (event.key === "ArrowDown") {
        setIndex((i) => (i + 1) % items.length);
        return true;
      }
      if (event.key === "ArrowUp") {
        setIndex((i) => (i - 1 + items.length) % items.length);
        return true;
      }
      if (event.key === "Enter") {
        select(index);
        return true;
      }
      return false;
    },
  }));

  if (items.length === 0) {
    return <div className="px-2 py-1.5 text-sm text-muted-foreground">No matches</div>;
  }

  return (
    <ul role="listbox" aria-label="Mention suggestions">
      {items.map((item, i) => (
        <li
          key={item.id}
          role="option"
          aria-selected={i === index}
          onMouseDown={(e) => {
            e.preventDefault();
            select(i);
          }}
          className={cn("cursor-pointer rounded-sm px-2 py-1.5 text-sm", i === index && "bg-accent text-accent-foreground")}
        >
          {item.label}
        </li>
      ))}
    </ul>
  );
});

/**
 * TipTap-based rich-text comment editor (doc 20 FR2). Node/mark vocabulary is
 * deliberately restricted to exactly what `@rocketcrm/common`'s server-side
 * sanitizer allowlists — anything else produced here would be silently
 * stripped on save, so it's disabled at the source instead.
 */
function RichTextEditor({
  value,
  onChange,
  searchUsers,
  placeholder = "Write a comment…",
  maxLength = 20_000,
  disabled = false,
  className,
  "aria-label": ariaLabel = "Rich text comment editor",
}: RichTextEditorProps) {
  const editor = useEditor({
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        // Node/mark types this component's schema doesn't include (matches
        // the server-side sanitizer's allowlist — see file header comment).
        underline: false,
        horizontalRule: false,
      }),
      buildMentionExtension(searchUsers),
    ],
    content: value as never,
    onUpdate: ({ editor: e }) => onChange(e.getJSON() as TipTapDoc),
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": ariaLabel,
        class: cn(
          "prose prose-sm max-w-none rounded-md border border-input px-3 py-2 text-sm",
          "min-h-[6rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        ),
      },
    },
  });

  const charCount = React.useMemo(() => JSON.stringify(editor?.getJSON() ?? value).length, [editor, value]);
  const nearLimit = charCount > maxLength * 0.9;

  if (!editor) return null;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center gap-1 rounded-md border border-input bg-muted/30 p-1" role="toolbar" aria-label="Formatting">
        <ToolbarButton
          active={editor.isActive("bold")}
          onToggle={() => editor.chain().focus().toggleBold().run()}
          icon={BoldIcon}
          label="Bold"
        />
        <ToolbarButton
          active={editor.isActive("italic")}
          onToggle={() => editor.chain().focus().toggleItalic().run()}
          icon={ItalicIcon}
          label="Italic"
        />
        <ToolbarButton
          active={editor.isActive("code")}
          onToggle={() => editor.chain().focus().toggleCode().run()}
          icon={CodeIcon}
          label="Code"
        />
        <ToolbarButton
          active={editor.isActive("bulletList")}
          onToggle={() => editor.chain().focus().toggleBulletList().run()}
          icon={ListIcon}
          label="Bulleted list"
        />
        <ToolbarButton
          active={editor.isActive("orderedList")}
          onToggle={() => editor.chain().focus().toggleOrderedList().run()}
          icon={ListOrderedIcon}
          label="Numbered list"
        />
        <ToolbarButton
          active={editor.isActive("blockquote")}
          onToggle={() => editor.chain().focus().toggleBlockquote().run()}
          icon={QuoteIcon}
          label="Quote"
        />
        <ToolbarButton
          active={editor.isActive("link")}
          onToggle={() => {
            const url = window.prompt("Link URL (http/https only)");
            if (!url) return;
            if (!/^https?:\/\//i.test(url)) return;
            editor.chain().focus().setLink({ href: url }).run();
          }}
          icon={LinkIcon}
          label="Link"
        />
      </div>
      <EditorContent editor={editor} placeholder={placeholder} />
      <div className={cn("self-end text-xs text-muted-foreground", nearLimit && "text-destructive")}>
        {charCount.toLocaleString()} / {maxLength.toLocaleString()}
      </div>
    </div>
  );
}

/** Read-only display of a sanitized TipTap doc — never `dangerouslySetInnerHTML`; TipTap builds its own DOM from typed node definitions. */
function RichTextRenderer({ value, className }: { value: TipTapDoc; className?: string }) {
  const editor = useEditor({
    editable: false,
    extensions: [StarterKit.configure({ underline: false, horizontalRule: false }), Mention],
    content: (value ?? EMPTY_DOC) as never,
    editorProps: {
      attributes: { class: cn("prose prose-sm max-w-none", className) },
    },
  });
  if (!editor) return null;
  return <EditorContent editor={editor} />;
}

export { RichTextEditor, RichTextRenderer };
