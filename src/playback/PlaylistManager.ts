import type { PlaylistItem } from '../types/phase6';

export type PlaylistRepeatMode = 'off' | 'one' | 'all';

export function buildShuffleOrder(length: number, currentIndex: number, rng = Math.random): number[] {
  const indices: number[] = [];
  for (let i = 0; i < length; i++) {
    if (i !== currentIndex) indices.push(i);
  }
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return currentIndex >= 0 && currentIndex < length ? [currentIndex, ...indices] : indices;
}

export class PlaylistController {
  items: PlaylistItem[] = [];
  currentIndex = 0;
  repeatMode: PlaylistRepeatMode = 'off';
  shuffle = false;
  shuffleOrder: number[] = [];
  history: number[] = [];

  constructor(options?: {
    items?: PlaylistItem[];
    initialIndex?: number;
    repeatMode?: PlaylistRepeatMode;
    shuffle?: boolean;
  }) {
    this.items = [...(options?.items ?? [])];
    this.repeatMode = options?.repeatMode ?? 'off';
    this.shuffle = !!options?.shuffle;
    this.currentIndex =
      this.items.length > 0
        ? Math.max(0, Math.min(this.items.length - 1, options?.initialIndex ?? 0))
        : -1;
    if (this.shuffle && this.items.length) {
      this.shuffleOrder = buildShuffleOrder(this.items.length, this.currentIndex);
    }
    if (this.currentIndex >= 0) this.history = [this.currentIndex];
  }

  get currentItem(): PlaylistItem | undefined {
    return this.currentIndex >= 0 ? this.items[this.currentIndex] : undefined;
  }

  peekNextIndex(): number | null {
    if (!this.items.length || this.currentIndex < 0) return null;
    if (this.repeatMode === 'one') return this.currentIndex;

    if (this.shuffle) {
      const pos = this.shuffleOrder.indexOf(this.currentIndex);
      if (pos !== -1 && pos + 1 < this.shuffleOrder.length) {
        return this.shuffleOrder[pos + 1];
      }
      return this.repeatMode === 'all' ? this.shuffleOrder[0] ?? 0 : null;
    }

    if (this.currentIndex + 1 < this.items.length) {
      return this.currentIndex + 1;
    }
    return this.repeatMode === 'all' ? 0 : null;
  }

  next(): number | null {
    const target = this.peekNextIndex();
    if (target === null) return null;
    this.currentIndex = target;
    if (this.history[this.history.length - 1] !== target) {
      this.history.push(target);
      if (this.history.length > 200) this.history.shift();
    }
    return target;
  }

  previous(): number | null {
    if (!this.items.length || this.currentIndex < 0) return null;
    if (this.shuffle && this.history.length > 1) {
      this.history.pop();
      const prev = this.history[this.history.length - 1];
      if (prev >= 0 && prev < this.items.length) {
        this.currentIndex = prev;
        return prev;
      }
    }
    if (this.currentIndex > 0) {
      this.currentIndex -= 1;
      return this.currentIndex;
    }
    if (this.repeatMode === 'all') {
      this.currentIndex = this.items.length - 1;
      return this.currentIndex;
    }
    return null;
  }

  playAt(index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.items.length) return false;
    this.currentIndex = index;
    if (this.history[this.history.length - 1] !== index) {
      this.history.push(index);
    }
    return true;
  }

  add(item: PlaylistItem, index?: number) {
    const at =
      index === undefined ? this.items.length : Math.max(0, Math.min(this.items.length, index));
    this.items.splice(at, 0, item);
    if (this.currentIndex === -1) {
      this.currentIndex = 0;
      this.history = [0];
    } else if (at <= this.currentIndex) {
      this.currentIndex += 1;
    }
    if (this.shuffle) {
      this.shuffleOrder = buildShuffleOrder(this.items.length, this.currentIndex);
    }
  }

  remove(itemId: string): boolean {
    const idx = this.items.findIndex((it) => it.id === itemId);
    if (idx === -1) return false;
    this.items.splice(idx, 1);
    this.history = this.history
      .filter((h) => h !== idx)
      .map((h) => (h > idx ? h - 1 : h));

    if (!this.items.length) {
      this.currentIndex = -1;
      this.shuffleOrder = [];
      return true;
    }
    if (idx < this.currentIndex) {
      this.currentIndex -= 1;
    } else if (idx === this.currentIndex && this.currentIndex >= this.items.length) {
      this.currentIndex = this.items.length - 1;
    }
    if (this.shuffle) {
      this.shuffleOrder = buildShuffleOrder(this.items.length, this.currentIndex);
    }
    return true;
  }

  replace(itemId: string, nextItem: PlaylistItem): boolean {
    const idx = this.items.findIndex((it) => it.id === itemId);
    if (idx === -1) return false;
    this.items[idx] = nextItem;
    return true;
  }

  move(fromIndex: number, toIndex: number): boolean {
    if (
      fromIndex < 0 ||
      fromIndex >= this.items.length ||
      toIndex < 0 ||
      toIndex >= this.items.length ||
      fromIndex === toIndex
    ) {
      return false;
    }
    const currentId = this.currentItem?.id;
    const [item] = this.items.splice(fromIndex, 1);
    this.items.splice(toIndex, 0, item);
    if (currentId !== undefined) {
      this.currentIndex = this.items.findIndex((it) => it.id === currentId);
    }
    if (this.shuffle) {
      this.shuffleOrder = buildShuffleOrder(this.items.length, this.currentIndex);
    }
    return true;
  }

  clear() {
    this.items = [];
    this.currentIndex = -1;
    this.shuffleOrder = [];
    this.history = [];
  }

  setShuffle(enabled: boolean) {
    this.shuffle = enabled;
    this.shuffleOrder =
      enabled && this.items.length
        ? buildShuffleOrder(this.items.length, this.currentIndex)
        : [];
  }
}
