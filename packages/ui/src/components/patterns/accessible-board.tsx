"use client";

/**
 * AccessibleBoard — the one drag-and-drop implementation shared by every
 * reorder/move surface (sales pipeline, task kanban, sticky notes). Native
 * HTML5 `draggable` is keyboard-inaccessible (WCAG 2.1.1) and dead on touch;
 * this wraps `@dnd-kit/core`+`sortable` so pointer drag, touch drag, and
 * keyboard reordering (focus → Space picks up → arrows move → Space drops →
 * Esc cancels) all go through one code path. Multi-column boards
 * (`variant="board"`, sales/tasks) additionally get a "Move to…" menu on
 * every card — keyboard cross-container drag is inherently less reliable
 * than same-container drag in every dnd-kit-based implementation, so the menu
 * is the GUARANTEED accessible path for moving between columns, not a
 * fallback. Single-list reorder (`variant="list"`, sticky notes) has no
 * columns to move between, so native sortable keyboard support alone is
 * already fully accessible — no menu is rendered there.
 *
 * This component only reports intent via `onMove`; callers own the
 * optimistic state update + API call + rollback (the established pattern
 * from `governance-approvals.tsx`/`wbs-approval.tsx`/doc 13's inbox), so a
 * failed move rolls back exactly like every other mutation in the app.
 */
import * as React from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowRightLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { KanbanBoard, KanbanColumn } from "./kanban";

const COLUMN_PREFIX = "col:";

export interface AccessibleBoardColumn {
  key: string;
  label: string;
  /** Accent bar color — any semantic token class, e.g. "bg-primary". */
  accentColor?: string;
  /** Optional content under the column header (e.g. a total-value line). */
  extra?: React.ReactNode;
}

/** Spread onto whatever element should act as the drag grip (a `GripVertical`
 * icon, a card header, …) — includes pointer/keyboard listeners and ARIA
 * attributes (role, tabIndex, aria-describedby). */
export type DragHandleProps = Record<string, unknown>;

export interface AccessibleBoardProps<T> {
  columns: AccessibleBoardColumn[];
  /** Items already grouped + ordered per column key. */
  itemsByColumn: Record<string, T[]>;
  getItemId: (item: T) => string;
  /** Human-readable name used in the "Move to…" menu and live announcements. */
  getItemLabel: (item: T) => string;
  /**
   * `renderCard(item)` (arity 1) makes the WHOLE card the drag grip — correct
   * for read-only cards (deal/task cards, which are just links). Declare a
   * second parameter, `renderCard(item, dragHandle)`, to scope the grip to a
   * specific element instead (spread `dragHandle` onto it) — required for
   * cards with editable content (text areas, buttons) where whole-card drag
   * listeners would swallow text-selection and click gestures.
   */
  renderCard: (item: T, dragHandle: DragHandleProps) => React.ReactNode;
  /** Called once per completed move; the caller owns state + persistence. */
  onMove: (itemId: string, toColumn: string, toIndex: number) => void;
  emptyLabel?: React.ReactNode;
  /** "board" (default): multi-column kanban + Move-to menu. "list": single
   * sortable list (no columns/menu) — pass exactly one entry in `columns`. */
  variant?: "board" | "list";
  /** Layout classes for the item container in `variant="list"` (e.g. a
   * responsive CSS grid) — ignored in "board" mode, which always uses
   * `KanbanBoard`/`KanbanColumn`. */
  listClassName?: string;
  columnClassName?: string;
  className?: string;
}

function useAnnouncer() {
  const [message, setMessage] = React.useState("");
  const announce = React.useCallback((text: string) => setMessage(text), []);
  const region = (
    <div aria-live="assertive" role="status" className="sr-only">
      {message}
    </div>
  );
  return { announce, region };
}

interface SortableCardProps<T> {
  item: T;
  id: string;
  label: string;
  otherColumns: AccessibleBoardColumn[];
  showMoveMenu: boolean;
  moveMenuLabel: string;
  onMenuMove: (toColumn: string) => void;
  renderCard: (item: T, dragHandle: DragHandleProps) => React.ReactNode;
}

function SortableCard<T>({
  item,
  id,
  label,
  otherColumns,
  showMoveMenu,
  moveMenuLabel,
  onMenuMove,
  renderCard,
}: SortableCardProps<T>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const dragHandle: DragHandleProps = { ...attributes, ...listeners };
  // arity 1 (`(item) => ...`) opts into whole-card drag; arity 2 opts into a
  // caller-placed handle (e.g. a grip icon) instead — see `renderCard`'s doc.
  const wholeCardDrag = renderCard.length < 2;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("group/card relative", isDragging && "z-10 opacity-40")}
    >
      <div
        {...(wholeCardDrag ? dragHandle : {})}
        className={wholeCardDrag ? "cursor-grab touch-none active:cursor-grabbing" : undefined}
      >
        {renderCard(item, dragHandle)}
      </div>
      {showMoveMenu && otherColumns.length > 0 && (
        <div className="absolute end-1 top-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/card:opacity-100">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="size-6 shadow-sm"
                aria-label={`${moveMenuLabel} — ${label}`}
              >
                <ArrowRightLeft className="size-3" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{moveMenuLabel}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {otherColumns.map((col) => (
                <DropdownMenuItem key={col.key} onSelect={() => onMenuMove(col.key)}>
                  {col.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}

function DroppableColumn({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn("flex flex-1 flex-col gap-2", className)}>
      {children}
    </div>
  );
}

export function AccessibleBoard<T>({
  columns,
  itemsByColumn,
  getItemId,
  getItemLabel,
  renderCard,
  onMove,
  emptyLabel = "No items",
  variant = "board",
  listClassName,
  columnClassName,
  className,
}: AccessibleBoardProps<T>) {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const { announce, region } = useAnnouncer();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const columnOf = React.useCallback(
    (itemId: string): string | undefined =>
      columns.find((c) => (itemsByColumn[c.key] ?? []).some((i) => getItemId(i) === itemId))?.key,
    [columns, itemsByColumn, getItemId],
  );

  const findItem = React.useCallback(
    (itemId: string): T | undefined => {
      for (const col of columns) {
        const found = (itemsByColumn[col.key] ?? []).find((i) => getItemId(i) === itemId);
        if (found) return found;
      }
      return undefined;
    },
    [columns, itemsByColumn, getItemId],
  );

  const activeItem = activeId ? findItem(activeId) : undefined;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragCancel = () => setActiveId(null);

  const commitMove = (itemId: string, toColumn: string, toIndex: number, fromColumn: string) => {
    const fromList = itemsByColumn[fromColumn] ?? [];
    const fromIndex = fromList.findIndex((i) => getItemId(i) === itemId);
    if (fromColumn === toColumn && fromIndex === toIndex) return; // same position — no-op

    onMove(itemId, toColumn, toIndex);

    const item = findItem(itemId);
    const label = item ? getItemLabel(item) : itemId;
    const columnLabel = columns.find((c) => c.key === toColumn)?.label ?? toColumn;
    const total = fromColumn === toColumn ? fromList.length : (itemsByColumn[toColumn] ?? []).length + 1;
    announce(
      variant === "list"
        ? `${label} moved to position ${toIndex + 1} of ${total}`
        : `${label} moved to ${columnLabel}, position ${toIndex + 1} of ${total}`,
    );
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const activeItemId = String(active.id);
    const overId = String(over.id);
    const fromColumn = columnOf(activeItemId);
    if (!fromColumn) return;

    let toColumn: string;
    let toIndex: number;
    if (overId.startsWith(COLUMN_PREFIX)) {
      toColumn = overId.slice(COLUMN_PREFIX.length);
      toIndex = (itemsByColumn[toColumn] ?? []).length;
    } else {
      toColumn = columnOf(overId) ?? fromColumn;
      const list = itemsByColumn[toColumn] ?? [];
      const idx = list.findIndex((i) => getItemId(i) === overId);
      toIndex = idx === -1 ? list.length : idx;
    }

    const fromList = itemsByColumn[fromColumn] ?? [];
    const fromIndex = fromList.findIndex((i) => getItemId(i) === activeItemId);
    const adjustedIndex = fromColumn === toColumn && fromIndex < toIndex ? toIndex - 1 : toIndex;

    commitMove(activeItemId, toColumn, adjustedIndex, fromColumn);
  };

  const renderColumnItems = (columnKey: string) => {
    const items = itemsByColumn[columnKey] ?? [];
    const otherColumns = columns.filter((c) => c.key !== columnKey);
    if (items.length === 0) {
      return <p className="px-1 py-6 text-center text-xs text-muted-foreground">{emptyLabel}</p>;
    }
    return items.map((item) => {
      const id = getItemId(item);
      return (
        <SortableCard
          key={id}
          item={item}
          id={id}
          label={getItemLabel(item)}
          otherColumns={otherColumns}
          showMoveMenu={variant === "board"}
          moveMenuLabel="Move to…"
          onMenuMove={(toColumn) => commitMove(id, toColumn, (itemsByColumn[toColumn] ?? []).length, columnKey)}
          renderCard={renderCard}
        />
      );
    });
  };

  if (variant === "list") {
    const column = columns[0];
    const items = column ? (itemsByColumn[column.key] ?? []) : [];
    const ids = items.map((i) => getItemId(i));
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {region}
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <div className={cn(listClassName, className)}>
            {items.length === 0 ? (
              <p className="px-1 py-6 text-center text-xs text-muted-foreground">{emptyLabel}</p>
            ) : (
              items.map((item) => {
                const id = getItemId(item);
                return (
                  <SortableCard
                    key={id}
                    item={item}
                    id={id}
                    label={getItemLabel(item)}
                    otherColumns={[]}
                    showMoveMenu={false}
                    moveMenuLabel=""
                    onMenuMove={() => {}}
                    renderCard={renderCard}
                  />
                );
              })
            )}
          </div>
        </SortableContext>
        <DragOverlay>{activeItem ? renderCard(activeItem, {}) : null}</DragOverlay>
      </DndContext>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      {region}
      <KanbanBoard className={className}>
        {columns.map((col) => {
          const items = itemsByColumn[col.key] ?? [];
          const ids = items.map((i) => getItemId(i));
          return (
            <KanbanColumn
              key={col.key}
              title={col.label}
              count={items.length}
              accentColor={col.accentColor}
              className={cn("min-w-72", columnClassName)}
            >
              {col.extra}
              <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                <DroppableColumn id={`${COLUMN_PREFIX}${col.key}`}>{renderColumnItems(col.key)}</DroppableColumn>
              </SortableContext>
            </KanbanColumn>
          );
        })}
      </KanbanBoard>
      <DragOverlay>{activeItem ? renderCard(activeItem, {}) : null}</DragOverlay>
    </DndContext>
  );
}
