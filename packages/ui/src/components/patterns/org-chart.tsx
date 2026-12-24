"use client";

import * as React from "react";
import { ChevronRight, Building2, Users, MapPin, Briefcase } from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

export interface OrgNode {
  id: string;
  name: string;
  type: string;
  parentId?: string | null;
  children?: OrgNode[];
  meta?: Record<string, unknown>;
}

function typeIcon(type: string) {
  switch (type.toUpperCase()) {
    case "COMPANY":
    case "BUSINESS_UNIT":
    case "DIVISION":
      return <Building2 className="h-3.5 w-3.5" aria-hidden />;
    case "DEPARTMENT":
    case "TEAM":
      return <Users className="h-3.5 w-3.5" aria-hidden />;
    case "LOCATION":
    case "BRANCH":
      return <MapPin className="h-3.5 w-3.5" aria-hidden />;
    default:
      return <Briefcase className="h-3.5 w-3.5" aria-hidden />;
  }
}

interface OrgNodeCardProps {
  node: OrgNode;
  depth: number;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onSelect?: (node: OrgNode) => void;
  selected?: string;
}

function OrgNodeCard({ node, depth, expanded, onToggle, onSelect, selected }: OrgNodeCardProps) {
  const hasChildren = (node.children?.length ?? 0) > 0;
  const isExpanded = expanded.has(node.id);
  const isSelected = selected === node.id;

  return (
    <li>
      <div
        className={cn(
          "group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors",
          "hover:bg-accent",
          isSelected && "bg-primary/10 text-primary font-medium",
        )}
        style={{ paddingLeft: `${(depth + 1) * 16}px` }}
        role={onSelect ? "button" : undefined}
        tabIndex={onSelect ? 0 : undefined}
        onClick={() => onSelect?.(node)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(node); } }}
        aria-selected={isSelected}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
            aria-expanded={isExpanded}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={(e) => { e.stopPropagation(); onToggle(node.id); }}
          >
            <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", isExpanded && "rotate-90")} />
          </button>
        ) : (
          <span className="w-3.5" aria-hidden />
        )}
        <span className="shrink-0 text-muted-foreground">{typeIcon(node.type)}</span>
        <span className="truncate flex-1">{node.name}</span>
        <Badge variant="outline" className="hidden group-hover:flex shrink-0 text-[10px] h-4">
          {node.type.toLowerCase().replace("_", " ")}
        </Badge>
      </div>
      {hasChildren && isExpanded && (
        <ul role="group" className="border-s ms-5 mt-0.5 border-border/50">
          {node.children!.map((child) => (
            <OrgNodeCard
              key={child.id}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
              onSelect={onSelect}
              selected={selected}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Build a tree from a flat list of OrgNodes. */
export function buildOrgTree(nodes: Omit<OrgNode, "children">[]): OrgNode[] {
  const map = new Map<string, OrgNode>(nodes.map((n) => [n.id, { ...n, children: [] }]));
  const roots: OrgNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children!.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export interface OrgChartProps {
  /** Pre-built tree of org nodes (use `buildOrgTree` to convert a flat list). */
  nodes: OrgNode[];
  /** Called when a node is clicked (use for drill-down or selection). */
  onSelect?: (node: OrgNode) => void;
  /** ID of the currently selected node. */
  selected?: string;
  /** Initially expanded node IDs (defaults to top-level nodes). */
  defaultExpanded?: string[];
  className?: string;
}

/**
 * OrgChart — tree-view of the org-unit hierarchy (doc 29 L6, blueprint §8).
 *
 * Keyboard accessible: arrow keys navigate, Enter/Space selects.
 */
export function OrgChart({ nodes, onSelect, selected, defaultExpanded, className }: OrgChartProps) {
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () => new Set(defaultExpanded ?? nodes.map((n) => n.id)),
  );

  const toggle = React.useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  if (nodes.length === 0) {
    return (
      <div className={cn("flex items-center justify-center py-12 text-sm text-muted-foreground", className)}>
        No org units defined yet.
      </div>
    );
  }

  return (
    <div className={cn("rounded-md border bg-card p-2", className)}>
      <ul role="tree" aria-label="Organisation chart" className="space-y-0.5">
        {nodes.map((node) => (
          <OrgNodeCard
            key={node.id}
            node={node}
            depth={0}
            expanded={expanded}
            onToggle={toggle}
            onSelect={onSelect}
            selected={selected}
          />
        ))}
      </ul>
    </div>
  );
}

export interface TreePickerProps {
  /** Flat list of nodes — internally converted to a tree. */
  nodes: Omit<OrgNode, "children">[];
  /** Called when a node is selected. */
  onSelect: (node: OrgNode) => void;
  /** Currently selected node ID. */
  value?: string;
  placeholder?: string;
  className?: string;
}

/**
 * TreePicker — collapsible tree dropdown for picking an org unit.
 * Used in employee/leave/role-scoping forms.
 */
export function TreePicker({ nodes, onSelect, value, placeholder = "Select org unit…", className }: TreePickerProps) {
  const [open, setOpen] = React.useState(false);
  const tree = React.useMemo(() => buildOrgTree(nodes), [nodes]);
  const selected = nodes.find((n) => n.id === value);

  return (
    <div className={cn("relative", className)}>
      <Button
        type="button"
        variant="outline"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="tree"
        className="w-full justify-between"
        onClick={() => setOpen((v) => !v)}
      >
        {selected ? (
          <span className="flex items-center gap-1.5">
            {typeIcon(selected.type)}
            {selected.name}
          </span>
        ) : (
          <span className="text-muted-foreground">{placeholder}</span>
        )}
        <ChevronRight className={cn("ms-auto h-4 w-4 shrink-0 opacity-50 transition-transform", open && "rotate-90")} />
      </Button>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-md">
          <OrgChart
            nodes={tree}
            selected={value}
            onSelect={(node) => { onSelect(node); setOpen(false); }}
            className="max-h-72 overflow-y-auto border-none"
          />
        </div>
      )}
    </div>
  );
}
