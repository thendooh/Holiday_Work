import { describe, expect, it } from 'vitest';
import { History } from '../../src/engine/timeline/history';

describe('undo', () => {
  it('steps back and forward, and forgets the future after a new change', () => {
    const history = new History({ n: 0 });
    history.change({ n: 1 });
    history.change({ n: 2 });
    expect(history.undo()).toEqual({ n: 1 });
    expect(history.undo()).toEqual({ n: 0 });
    expect(history.canUndo).toBe(false);
    expect(history.undo()).toEqual({ n: 0 });
    expect(history.redo()).toEqual({ n: 1 });
    history.change({ n: 9 });
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toEqual({ n: 1 });
  });

  it('keeps a sensible number of steps, and reset forgets them all', () => {
    const history = new History(0);
    for (let i = 1; i <= 200; i++) history.change(i);
    let steps = 0;
    while (history.canUndo) {
      history.undo();
      steps++;
    }
    expect(steps).toBe(100);
    history.reset(7);
    expect([history.present, history.canUndo, history.canRedo]).toEqual([7, false, false]);
  });
});
