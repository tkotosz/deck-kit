import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeck, historyLimit } from '@tkotosz/deck-kit/deck';

const { emptyDeck, reduceDeck, needsCards } = createDeck<{ slug: string }, boolean>(story => story.slug);
const card = (slug: string) => ({ slug });
const change = (slug: string) => ({ card: card(slug), undo: [false] });
const start = reduceDeck(emptyDeck, { type: 'loaded', cards: ['a', 'a', 'b', 'c'].map(card), more: true });
const decision = { id: 1, action: 'bookmark', changes: [change('a')] };
const decided = reduceDeck(start, { type: 'decided', decision });

test('one card per ID, including across pages and decisions', () => {
  assert.deepEqual(start.cards, ['a', 'b', 'c'].map(card));
  assert.equal(needsCards(start), true);
  assert.equal(needsCards(reduceDeck(start, { type: 'loading' })), false);
  const next = reduceDeck(decided, { type: 'loaded', cards: ['a', 'c', 'd'].map(card), more: false });
  assert.deepEqual(next.cards, ['b', 'c', 'd'].map(card));
  assert.equal(needsCards(next), false);
});
test('partial failure restores only failed cards and leaves the rest undoable', () => {
  const joined = reduceDeck(decided, { type: 'joined', id: 1, changes: [change('b'), change('d')] });
  assert.deepEqual(joined.cards, [card('c')]);
  const failed = reduceDeck(joined, { type: 'decisionFailed', id: 1, cardIds: ['b'] });
  assert.deepEqual(failed.cards, ['b', 'c'].map(card));
  assert.deepEqual(failed.history[0]?.changes, [change('a'), change('d')]);
  const undone = reduceDeck(failed, { type: 'undone', id: 1 });
  assert.deepEqual(undone.cards, ['a', 'd', 'b', 'c'].map(card));
  assert.equal(reduceDeck(undone, { type: 'joined', id: 1, changes: [change('c')] }), undone);
});
test('reload preserves undo and failed undo restores the decision', () => {
  const reset = reduceDeck(decided, { type: 'reset' });
  const undone = reduceDeck(reset, { type: 'undone', id: 1 });
  assert.deepEqual(undone.cards, [card('a')]);
  assert.ok(undone.seen.has('a'));
  const failed = reduceDeck(undone, { type: 'undoFailed', decision });
  assert.deepEqual(failed.cards, []);
  assert.deepEqual(failed.history, [decision]);
});
test('history retains the most recent decisions', () => {
  let state = emptyDeck;
  for (let id = 0; id <= historyLimit; id++)
    state = reduceDeck(state, { type: 'decided', decision: { ...decision, id, changes: [change(String(id))] } });
  assert.equal(state.history.length, historyLimit);
  assert.equal(state.history[0]?.id, 1);
});
