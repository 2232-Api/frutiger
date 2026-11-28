import "./numeric-scrubber.css";

export type NumericEdit = "preview" | "commit" | "cancel";

type Options = {
  label: string;
  step: number;
  min?: number;
  max?: number;
  onEdit: (value: number, edit: NumericEdit) => void;
};

type Scrub = {
  pointer: number;
  origin: number;
  lastX: number;
  value: number;
  dragging: boolean;
  previewFrame?: number;
};

let cancelActiveScrub: (() => void) | undefined;
const threshold = 4;

function displayValue(value: number): string {
  const rounded = Number(value.toFixed(4));
  return String(rounded === 0 && value !== 0 ? value : rounded);
}

function modifier(event: MouseEvent | KeyboardEvent): number {
  return event.altKey ? 0.1 : event.shiftKey ? 5 : 1;
}

export function createNumericScrubber({ label, step, min, max, onEdit }: Options) {
  const element = document.createElement("span");
  element.className = "number-field";
  const input = document.createElement("input");
  input.type = "number";
  input.step = "any";
  input.setAttribute("aria-label", label);
  input.title = "Drag to adjust, or click to type";
  input.min = min === undefined ? "" : String(min);
  input.max = max === undefined ? "" : String(max);
  const indicator = document.createElement("span");
  indicator.className = "number-grip";
  indicator.setAttribute("aria-hidden", "true");
  indicator.textContent = "↔";
  element.append(input, indicator);

  let scrub: Scrub | undefined;
  let authoritative: number | undefined;
  let typing = false;
  const editable = () => !input.disabled && !input.readOnly && !input.closest("[inert]");
  const read = () => input.validity.valid ? input.valueAsNumber : Number.NaN;
  const numericValue = () => input.value === (authoritative === undefined ? "" : displayValue(authoritative))
    ? authoritative ?? Number.NaN : input.valueAsNumber;

  function clamp(value: number): number {
    const lower = input.min === "" ? -Infinity : Number(input.min);
    const upper = input.max === "" ? Infinity : Number(input.max);
    return Math.max(lower, Math.min(upper, value));
  }

  function show(value: number | undefined): void {
    input.value = value === undefined ? "" : displayValue(value);
    if (value !== undefined && !input.validity.valid) input.value = String(value);
  }

  function clear(): Scrub | undefined {
    const finished = scrub;
    if (!finished) return;
    scrub = undefined;
    if (finished.previewFrame !== undefined) cancelAnimationFrame(finished.previewFrame);
    if (input.hasPointerCapture(finished.pointer)) input.releasePointerCapture(finished.pointer);
    delete element.dataset.scrubbing;
    element.style.removeProperty("--scrub-left");
    element.style.removeProperty("--scrub-width");
    document.documentElement.classList.remove("scrubbing-number");
    window.removeEventListener("keydown", escapeScrub, true);
    window.removeEventListener("blur", cancel);
    if (cancelActiveScrub === cancel) cancelActiveScrub = undefined;
    return finished;
  }

  function cancel(): void {
    if (!clear()?.dragging) return;
    show(authoritative);
    onEdit(authoritative ?? Number.NaN, "cancel");
  }

  function escapeScrub(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }

  input.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || !editable()) return;
    cancelActiveScrub?.();
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement && focused !== input) focused.blur();
    if (!editable()) return;
    const value = numericValue();
    scrub = { pointer: event.pointerId, origin: event.clientX, lastX: event.clientX,
      value: clamp(Number.isFinite(value) ? value : authoritative ?? 0), dragging: false };
    event.preventDefault();
    input.setPointerCapture(event.pointerId);
    cancelActiveScrub = cancel;
    window.addEventListener("keydown", escapeScrub, true);
    window.addEventListener("blur", cancel);
  });

  input.addEventListener("pointermove", (event) => {
    if (scrub?.pointer !== event.pointerId) return;
    if (!editable()) return cancel();
    const distance = event.clientX - scrub.origin;
    if (!scrub.dragging && Math.abs(distance) < threshold) return;
    scrub.dragging = true;
    const delta = event.clientX - scrub.lastX;
    scrub.lastX = event.clientX;
    scrub.value = clamp(scrub.value + delta * step * 0.5 * modifier(event));
    show(scrub.value);
    element.dataset.scrubbing = "true";
    document.documentElement.classList.add("scrubbing-number");
    const sweep = Math.max(-50, Math.min(50, distance / 2));
    element.style.setProperty("--scrub-left", `${50 + Math.min(0, sweep)}%`);
    element.style.setProperty("--scrub-width", `${Math.max(2, Math.abs(sweep))}%`);
    scrub.previewFrame ??= requestAnimationFrame(() => {
      if (!scrub) return;
      scrub.previewFrame = undefined;
      onEdit(read(), "preview");
    });
  });

  input.addEventListener("pointerup", (event) => {
    if (scrub?.pointer !== event.pointerId) return;
    const finished = clear();
    if (finished?.dragging) {
      event.preventDefault();
      onEdit(read(), "commit");
    } else {
      input.focus({ preventScroll: true });
      input.select();
    }
  });

  for (const name of ["pointercancel", "lostpointercapture"] as const) {
    input.addEventListener(name, (event) => { if (scrub?.pointer === event.pointerId) cancel(); });
  }

  input.addEventListener("input", () => {
    typing = true;
    onEdit(read(), "preview");
  });
  input.addEventListener("change", () => { if (!scrub?.dragging) onEdit(read(), "commit"); });
  input.addEventListener("keydown", (event) => {
    if (!editable() || event.metaKey || event.ctrlKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      show(authoritative);
      onEdit(authoritative ?? Number.NaN, "cancel");
    } else if (event.key === "Enter") {
      event.preventDefault();
      onEdit(read(), "commit");
    } else if (["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"].includes(event.key)) {
      if (typing && (event.key === "ArrowLeft" || event.key === "ArrowRight")) return;
      event.preventDefault();
      const direction = event.key === "ArrowDown" || event.key === "ArrowLeft" ? -1 : 1;
      const value = numericValue();
      show(clamp((Number.isFinite(value) ? value : authoritative ?? 0) + direction * step * modifier(event)));
      onEdit(read(), "commit");
    }
  });

  return {
    element,
    input,
    setValue(value: number | undefined) {
      authoritative = value;
      typing = false;
      if (!scrub?.dragging) show(value);
    },
  };
}
