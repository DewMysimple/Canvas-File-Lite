import type { FileNode } from "./canvas";
import type { Action, Preferences } from "./options";
import type { Undo } from "./wrap";

type Region = "label" | "body";
function region(node: FileNode, event: MouseEvent): Region | null {
  const target = event.target as HTMLElement;
  if (node.labelEl?.contains(target)) return "label";
  if (!node.containerEl?.contains(target) || node.isEditing || node.child?.editMode ||
      target.closest?.("a, button, input, textarea, select, video, audio, iframe, .collapse-indicator, .interactive-child, .pdf-toolbar, [contenteditable=true]")) return null;
  return "body";
}

const modified = (event: MouseEvent) =>
  event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;

// Native selection and dragging start on pointerdown. Only consume the completed
// plain click when a configured action actually needs it.
export function gestures(node: FileNode, prefs: Preferences, active: () => boolean,
  perform: (action: Action) => boolean, hover: (value: boolean) => void, undo: Undo[]) {
  let start: { x: number; y: number; area: Region | null } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dragged = false;
  const down = (e: MouseEvent) => {
    start = { x: e.clientX, y: e.clientY, area: region(node, e) };
    dragged = false;
    clearTimeout(timer);
  };
  const move = (e: MouseEvent) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5) dragged = true;
  };
  const consume = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const click = (e: MouseEvent) => {
    move(e);
    const area = region(node, e);
    const skip = dragged || (start && start.area !== area);
    start = undefined;
    if (!active() || !area || skip || modified(e)) return;
    const action = area === "label" ? prefs.labelClick : prefs.click;
    if (action === "select") return;
    if (e.detail > 1 || perform(action)) consume(e);
  };
  const double = (e: MouseEvent) => {
    if (!active() || modified(e) || dragged) return;
    const area = region(node, e);
    if (!area) return;
    // Suppress the native label double-open and the embed double-edit.
    if (area === "body" && prefs.click === "select") perform(prefs.doubleClick);
    consume(e);
  };
  const enter = (e: MouseEvent) => {
    if (!prefs.hover || !active() || e.buttons) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (active() && prefs.hover && !node.canvas.isDragging && !node.isEditing) hover(true);
    }, prefs.hoverDelay);
  };
  const leave = () => {
    clearTimeout(timer);
    hover(false);
  };
  const handlers = { pointerdown: down, pointermove: move, click, dblclick: double,
    pointerenter: enter, pointerleave: leave, pointercancel: leave };
  for (const [type, fn] of Object.entries(handlers)) {
    // pointerenter/leave do not bubble and capturing them would monitor children too.
    const capture = type !== "pointerenter" && type !== "pointerleave";
    const listener = fn as EventListener;
    node.nodeEl.addEventListener(type, listener, capture);
    undo.push(() => node.nodeEl.removeEventListener(type, listener, capture));
  }
  undo.push(() => clearTimeout(timer));
}
