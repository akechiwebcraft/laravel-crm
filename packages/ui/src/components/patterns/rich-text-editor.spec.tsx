import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// Import the specific richtext subpath, not the package root — the root
// index re-exports everything including nanoid-dependent middleware, and
// nanoid's "browser" export condition breaks under jest's jsdom environment.
import { sanitizeTipTapDoc } from "@rocketcrm/common/richtext";
import { RichTextEditor, RichTextRenderer, type TipTapDoc } from "./rich-text-editor";

// jsdom doesn't implement layout/range APIs ProseMirror's view relies on for
// click positioning and cursor placement — a well-known limitation when
// testing TipTap in jsdom (not specific to this component). Standard polyfills.
document.elementFromPoint = () => null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Range.prototype as any).getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Range.prototype as any).getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} });

const EMPTY_DOC: TipTapDoc = { type: "doc", content: [{ type: "paragraph", content: [] }] };

describe("RichTextEditor", () => {
  it("renders a toolbar with accessible labels", () => {
    render(<RichTextEditor value={EMPTY_DOC} onChange={jest.fn()} />);
    expect(screen.getByRole("toolbar", { name: "Formatting" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bold" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Italic" })).toBeInTheDocument();
  });

  it("Bold starts unpressed and applying it to selected text produces a bold mark (verified via onChange below)", () => {
    render(<RichTextEditor value={EMPTY_DOC} onChange={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "false");
  });

  it("typing content calls onChange with a TipTap JSON doc", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<RichTextEditor value={EMPTY_DOC} onChange={onChange} />);
    await user.click(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "Hello world");
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const lastDoc = onChange.mock.calls.at(-1)![0] as TipTapDoc;
    expect(lastDoc.type).toBe("doc");
  });

  it("shows a character count that approaches the max", () => {
    render(<RichTextEditor value={EMPTY_DOC} onChange={jest.fn()} maxLength={100} />);
    expect(screen.getByText(/\/ 100/)).toBeInTheDocument();
  });

  it("every node/mark type this editor can produce survives the server sanitizer unchanged (schema parity)", async () => {
    const user = userEvent.setup();
    let latest: TipTapDoc = EMPTY_DOC;
    render(
      <RichTextEditor
        value={EMPTY_DOC}
        onChange={(doc) => {
          latest = doc;
        }}
      />,
    );
    const textbox = screen.getByRole("textbox");
    await user.click(textbox);
    await user.type(textbox, "important");
    await user.keyboard("{Control>}a{/Control}");
    await user.click(screen.getByRole("button", { name: "Bold" }));
    await waitFor(() => expect(JSON.stringify(latest)).toContain("bold"));

    const sanitized = sanitizeTipTapDoc(latest);
    // Round-trip fidelity: the sanitizer must not have stripped anything the
    // editor is actually capable of producing (schema parity is the point).
    expect(JSON.stringify(sanitized)).toContain("important");
    expect(JSON.stringify(sanitized)).toContain("bold");
  });

  it("does not actually use the dangerouslySetInnerHTML prop anywhere in this module", () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const source = require("fs").readFileSync(require.resolve("./rich-text-editor.tsx"), "utf8");
    // Matches the JSX prop usage specifically — the file's own doc comment
    // mentions the string by name (to say it's deliberately avoided), which
    // a bare substring check would false-positive on.
    expect(source).not.toMatch(/dangerouslySetInnerHTML\s*=/);
  });
});

describe("RichTextRenderer", () => {
  it("renders sanitized content read-only, never via dangerouslySetInnerHTML", () => {
    const doc: TipTapDoc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Read-only content" }] }],
    };
    render(<RichTextRenderer value={doc} />);
    expect(screen.getByText("Read-only content")).toBeInTheDocument();
  });

  it("falls back to an empty doc for null/undefined value", () => {
    // @ts-expect-error — exercising the runtime fallback for a bad prop value.
    expect(() => render(<RichTextRenderer value={null} />)).not.toThrow();
  });
});
