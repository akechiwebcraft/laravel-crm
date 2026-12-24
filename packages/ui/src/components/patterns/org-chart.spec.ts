import { buildOrgTree, OrgChart, TreePicker } from "./org-chart";

describe("buildOrgTree", () => {
  it("builds a tree from a flat list", () => {
    const flat = [
      { id: "1", name: "Corp", type: "COMPANY", parentId: null },
      { id: "2", name: "Eng", type: "DEPARTMENT", parentId: "1" },
      { id: "3", name: "Design", type: "TEAM", parentId: "1" },
      { id: "4", name: "Frontend", type: "TEAM", parentId: "2" },
    ];
    const tree = buildOrgTree(flat);
    expect(tree).toHaveLength(1);
    expect(tree[0].children).toHaveLength(2);
    const eng = tree[0].children!.find((c) => c.id === "2");
    expect(eng?.children).toHaveLength(1);
  });

  it("handles orphaned nodes as roots", () => {
    const flat = [
      { id: "a", name: "A", type: "TEAM", parentId: "nonexistent" },
    ];
    const tree = buildOrgTree(flat);
    expect(tree).toHaveLength(1);
    expect(tree[0].id).toBe("a");
  });

  it("returns an empty array for empty input", () => {
    expect(buildOrgTree([])).toEqual([]);
  });
});
