import { render, screen } from "@testing-library/react";
import { DiffViewer } from "./diff-viewer";

describe("DiffViewer", () => {
  it("renders a field label plus before/after values", () => {
    render(<DiffViewer changes={[{ field: "status", before: "OPEN", after: "CLOSED" }]} />);
    expect(screen.getByText("status")).toBeInTheDocument();
    expect(screen.getByText("OPEN")).toBeInTheDocument();
    expect(screen.getByText("CLOSED")).toBeInTheDocument();
  });

  it("renders 'empty' for null/undefined values instead of blank", () => {
    render(<DiffViewer changes={[{ field: "description", before: null, after: "Hello" }]} />);
    expect(screen.getByText("empty")).toBeInTheDocument();
  });

  it("shows the empty-state text when there are no changes", () => {
    render(<DiffViewer changes={[]} emptyText="Nothing changed" />);
    expect(screen.getByText("Nothing changed")).toBeInTheDocument();
  });

  it("truncates long values behind a 'show more' toggle", () => {
    const long = "x".repeat(300);
    render(<DiffViewer changes={[{ field: "notes", before: long, after: "short" }]} maxValueLength={50} />);
    expect(screen.getByText("show more")).toBeInTheDocument();
    expect(screen.queryByText(long)).not.toBeInTheDocument();
  });

  it("pairs color with an icon and screen-reader text, not color alone", () => {
    render(<DiffViewer changes={[{ field: "status", before: "OPEN", after: "CLOSED" }]} />);
    expect(screen.getByText("removed")).toBeInTheDocument();
    expect(screen.getByText("added")).toBeInTheDocument();
  });

  it("stringifies object/array values", () => {
    render(<DiffViewer changes={[{ field: "tags", before: ["a"], after: ["a", "b"] }]} />);
    expect(screen.getByText('["a"]')).toBeInTheDocument();
    expect(screen.getByText('["a","b"]')).toBeInTheDocument();
  });
});
