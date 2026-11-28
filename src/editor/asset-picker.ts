import type { AssetRecord } from "../world/scene";
import { AssetThumbnails } from "./asset-thumbnails";

const categoryOrder = ["Water", "Terrain", "Decor", "Aerial", "Architecture"];

type PickerOptions = {
  list: HTMLElement;
  categories: HTMLElement;
  search: HTMLInputElement;
  assets: readonly AssetRecord[];
  onPlace: (asset: AssetRecord) => void;
};

type Card = { asset: AssetRecord; button: HTMLButtonElement; searchText: string };

export class AssetPicker {
  private readonly options: PickerOptions;
  private readonly thumbnails = new AssetThumbnails();
  private readonly events = new AbortController();
  private readonly observer: IntersectionObserver;
  private readonly cards = new Map<string, Card>();
  private readonly categoryButtons = new Map<string | undefined, HTMLButtonElement>();
  private readonly empty = document.createElement("p");
  private category: string | undefined;

  constructor(options: PickerOptions) {
    this.options = options;
    this.observer = new IntersectionObserver(this.observeImages, { root: options.list, rootMargin: "80px 0px" });
    this.empty.className = "empty-state";
    this.empty.textContent = "No matching assets.";
    this.empty.setAttribute("role", "status");
    options.list.replaceChildren(...options.assets.map((asset) => this.makeCard(asset)), this.empty);

    const populated = new Set(options.assets.map((asset) => asset.category));
    const categories = categoryOrder.filter((category) => populated.delete(category));
    options.categories.replaceChildren(this.makeCategory(undefined), ...[...categories, ...populated].map((category) => this.makeCategory(category)));
    options.categories.addEventListener("wheel", this.scrollCategories, { passive: false, signal: this.events.signal });
    options.search.addEventListener("input", this.filter, { signal: this.events.signal });
    this.filter();
  }

  setPlacement(id?: string): void {
    for (const { asset, button } of this.cards.values()) {
      button.setAttribute("aria-pressed", String(asset.id === id));
    }
  }

  setDisabled(disabled: boolean): void {
    this.options.search.disabled = disabled;
    this.options.categories.inert = disabled;
    this.options.list.inert = disabled;
  }

  dispose(): void {
    this.events.abort();
    this.observer.disconnect();
    this.thumbnails.dispose();
  }

  private makeCategory(category: string | undefined): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = category ?? "All";
    button.setAttribute("aria-controls", this.options.list.id);
    button.addEventListener("click", () => {
      this.category = category;
      this.filter();
    }, { signal: this.events.signal });
    this.categoryButtons.set(category, button);
    return button;
  }

  private makeCard(asset: AssetRecord): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.draggable = true;
    button.title = asset.name;
    button.dataset.assetId = asset.id;
    button.setAttribute("aria-label", `Place ${asset.name}`);
    button.setAttribute("aria-pressed", "false");

    const preview = document.createElement("span");
    preview.className = "asset-preview";
    preview.dataset.thumbnail = "loading";
    preview.setAttribute("aria-hidden", "true");
    const image = document.createElement("img");
    image.alt = "";
    image.draggable = false;
    image.dataset.assetId = asset.id;
    preview.append(image);
    button.append(preview);
    this.observer.observe(image);

    button.addEventListener("click", () => this.options.onPlace(asset), { signal: this.events.signal });
    button.addEventListener("dragstart", (event) => {
      if (!event.dataTransfer) return;
      event.dataTransfer.setData("application/x-frutiger-asset", asset.id);
      event.dataTransfer.effectAllowed = "copy";
    }, { signal: this.events.signal });
    this.cards.set(asset.id, { asset, button, searchText: `${asset.name} ${asset.category}`.toLowerCase() });
    return button;
  }

  private filter = (): void => {
    const query = this.options.search.value.trim().toLowerCase();
    let hasMatches = false;
    for (const { asset, button, searchText } of this.cards.values()) {
      const matches = (this.category === undefined || asset.category === this.category) && searchText.includes(query);
      button.hidden = !matches;
      hasMatches ||= matches;
    }
    this.empty.hidden = hasMatches;
    this.options.list.scrollTop = 0;
    for (const [category, button] of this.categoryButtons) {
      button.setAttribute("aria-pressed", String(this.category === category));
    }
  };

  private observeImages = (entries: IntersectionObserverEntry[]): void => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting || !(target instanceof HTMLImageElement)) continue;
      const card = this.cards.get(target.dataset.assetId ?? "");
      const preview = target.parentElement;
      this.observer.unobserve(target);
      if (!card || !preview) continue;
      void this.thumbnails.get(card.asset).then((src) => {
        if (this.events.signal.aborted) return;
        target.onload = () => { preview.dataset.thumbnail = "ready"; };
        target.onerror = () => { preview.dataset.thumbnail = "unavailable"; };
        target.src = src;
      }).catch(() => { preview.dataset.thumbnail = "unavailable"; });
    }
  };

  private scrollCategories = (event: WheelEvent): void => {
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const strip = this.options.categories;
    const before = strip.scrollLeft;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? strip.clientWidth : 1;
    strip.scrollLeft += event.deltaY * unit;
    if (strip.scrollLeft !== before) event.preventDefault();
  };
}
