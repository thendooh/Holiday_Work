const MOST_STEPS = 100;

/** Undo and redo for any plain value that is replaced and never edited in place. */
export class History<T> {
  #past: T[] = [];
  #future: T[] = [];

  constructor(private current: T) {}

  get present(): T {
    return this.current;
  }
  get canUndo(): boolean {
    return this.#past.length > 0;
  }
  get canRedo(): boolean {
    return this.#future.length > 0;
  }

  change(next: T): void {
    this.#past.push(this.current);
    if (this.#past.length > MOST_STEPS) this.#past.shift();
    this.#future = [];
    this.current = next;
  }

  undo(): T {
    return this.#step(this.#past, this.#future);
  }
  redo(): T {
    return this.#step(this.#future, this.#past);
  }

  /** Starts over, forgetting everything. */
  reset(value: T): void {
    this.#past = [];
    this.#future = [];
    this.current = value;
  }

  #step(from: T[], to: T[]): T {
    if (from.length) {
      to.push(this.current);
      this.current = from.pop()!;
    }
    return this.current;
  }
}
