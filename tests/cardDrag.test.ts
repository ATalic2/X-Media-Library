import { describe, expect, it } from 'vitest';
import { draggedCardIds, droppedCardIds } from '../src/gallery/cardDrag';

describe('card dragging', () => {
  it('drags every selected card when dragging one of them', () => {
    expect(draggedCardIds('a', new Set(['a', 'b']))).toEqual(['a', 'b']);
    expect(draggedCardIds('c', new Set(['a', 'b']))).toEqual(['c']);
  });

  it('restores grouped IDs and falls back to one card', () => {
    expect(droppedCardIds('["a","b","a"]', 'a')).toEqual(['a', 'b']);
    expect(droppedCardIds('invalid', 'a')).toEqual(['a']);
  });
});
