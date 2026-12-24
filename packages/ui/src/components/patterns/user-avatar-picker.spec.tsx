import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UserAvatarPicker, type UserAvatarPickerOption } from "./user-avatar-picker";

// jsdom has no ResizeObserver; cmdk (Command) uses it for list measurement.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(global as any).ResizeObserver = ResizeObserverStub;
// jsdom has no scrollIntoView; cmdk calls it when the active item changes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Element.prototype as any).scrollIntoView = jest.fn();

const OPTIONS: UserAvatarPickerOption[] = [
  { id: "u1", name: "Ada Lovelace" },
  { id: "u2", name: "Grace Hopper" },
];

describe("UserAvatarPicker", () => {
  it("single mode: shows a placeholder, then the selected name after picking", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<UserAvatarPicker options={OPTIONS} value={null} onChange={onChange} placeholder="Assign to…" />);

    expect(screen.getByText("Assign to…")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByText("Ada Lovelace"));
    expect(onChange).toHaveBeenCalledWith("u1");
  });

  it("single mode: re-selecting the current value clears it", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<UserAvatarPicker options={OPTIONS} value="u1" onChange={onChange} />);
    await user.click(screen.getByRole("combobox"));
    const matches = await screen.findAllByText("Ada Lovelace");
    // The trigger button shows the current selection too; the option is the
    // second occurrence (rendered inside the popover's CommandItem list).
    await user.click(matches[matches.length - 1]);
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("multi mode: adds to the selection and renders a removable chip", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<UserAvatarPicker mode="multi" options={OPTIONS} value={["u1"]} onChange={onChange} />);
    expect(screen.getByLabelText("Remove Ada Lovelace")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByText("Grace Hopper"));
    expect(onChange).toHaveBeenCalledWith(["u1", "u2"]);
  });

  it("multi mode: the chip's remove button deselects that user", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<UserAvatarPicker mode="multi" options={OPTIONS} value={["u1", "u2"]} onChange={onChange} />);
    await user.click(screen.getByLabelText("Remove Ada Lovelace"));
    expect(onChange).toHaveBeenCalledWith(["u2"]);
  });

  it("renders initials as an avatar fallback when there is no avatarUrl", () => {
    render(<UserAvatarPicker options={OPTIONS} value="u1" />);
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  it("filters options via the search input", async () => {
    const user = userEvent.setup();
    render(<UserAvatarPicker options={OPTIONS} value={null} />);
    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByPlaceholderText("Search people…"), "Grace");
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
  });
});
