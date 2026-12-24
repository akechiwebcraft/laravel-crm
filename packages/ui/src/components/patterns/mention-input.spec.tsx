import * as React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MentionInput, type MentionCandidate } from "./mention-input";

const CANDIDATES: MentionCandidate[] = [
  { id: "u1", label: "Ada Lovelace" },
  { id: "u2", label: "Grace Hopper" },
];

function Harness({ onMention }: { onMention: (c: MentionCandidate) => void }) {
  const [value, setValue] = React.useState("");
  const searchUsers = React.useCallback(
    async (q: string) => CANDIDATES.filter((c) => c.label.toLowerCase().includes(q.toLowerCase())),
    [],
  );
  return <MentionInput value={value} onValueChange={setValue} onMention={onMention} searchUsers={searchUsers} />;
}

describe("MentionInput", () => {
  it("shows no suggestion list until an unresolved @ is typed", async () => {
    const user = userEvent.setup();
    render(<Harness onMention={jest.fn()} />);
    await user.type(screen.getByRole("combobox"), "hello");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("opens a suggestion list after '@' and filters by the typed query", async () => {
    const user = userEvent.setup();
    render(<Harness onMention={jest.fn()} />);
    await user.type(screen.getByRole("combobox"), "hey @gr");
    await waitFor(() => expect(screen.getByRole("listbox")).toBeInTheDocument());
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
  });

  it("selecting via click inserts the label and calls onMention", async () => {
    const user = userEvent.setup();
    const onMention = jest.fn();
    render(<Harness onMention={onMention} />);
    const input = screen.getByRole("combobox");
    await user.type(input, "hey @ada");
    await waitFor(() => expect(screen.getByText("Ada Lovelace")).toBeInTheDocument());
    await user.click(screen.getByText("Ada Lovelace"));
    expect(onMention).toHaveBeenCalledWith({ id: "u1", label: "Ada Lovelace" });
    expect(input).toHaveValue("hey @Ada Lovelace ");
  });

  it("arrow keys move the active option and Enter selects it", async () => {
    const user = userEvent.setup();
    const onMention = jest.fn();
    render(<Harness onMention={onMention} />);
    const input = screen.getByRole("combobox");
    await user.type(input, "@");
    await waitFor(() => expect(screen.getByRole("listbox")).toBeInTheDocument());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onMention).toHaveBeenCalledWith({ id: "u2", label: "Grace Hopper" });
  });

  it("Escape closes the suggestion list without selecting", async () => {
    const user = userEvent.setup();
    render(<Harness onMention={jest.fn()} />);
    await user.type(screen.getByRole("combobox"), "@a");
    await waitFor(() => expect(screen.getByRole("listbox")).toBeInTheDocument());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("stale async responses never clobber a newer query's results", async () => {
    let resolveFirst!: (v: MentionCandidate[]) => void;
    const search = jest
      .fn()
      .mockImplementationOnce(() => new Promise<MentionCandidate[]>((r) => (resolveFirst = r)))
      .mockResolvedValue([{ id: "u2", label: "Grace Hopper" }]);
    function StaleHarness() {
      const [value, setValue] = React.useState("");
      return <MentionInput value={value} onValueChange={setValue} onMention={jest.fn()} searchUsers={search} />;
    }
    const user = userEvent.setup();
    render(<StaleHarness />);
    const input = screen.getByRole("combobox");
    await user.type(input, "@a"); // first (slow) query in flight
    await user.type(input, "d"); // second query resolves first
    await waitFor(() => expect(screen.getByText("Grace Hopper")).toBeInTheDocument());
    resolveFirst([{ id: "u1", label: "Ada Lovelace" }]); // stale — must not overwrite
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
  });
});
