interface Change<Card, Step> {
  card: Card;
  /** Inverse steps captured before the optimistic update. */
  undo: Step[];
}

export interface Decision<Card, Step> {
  id: number;
  action: string;
  changes: Change<Card, Step>[];
}

export interface DeckState<Card, Step> {
  /** The top card is first. */
  cards: Card[];
  /** Includes skipped cards and cards added to a group before they reached the deck. */
  seen: ReadonlySet<string>;

  /** Newest last. Reloading keeps undo available. */
  history: Decision<Card, Step>[];
  loading: boolean;
  more: boolean;
}

export const historyLimit = 20;

export type DeckEvent<Card, Step> =
  | { type: 'loading' }
  | { type: 'loaded'; cards: Card[]; more: boolean }
  | { type: 'loadFailed' }
  | { type: 'decided'; decision: Decision<Card, Step> }
  | { type: 'decisionFailed'; id: number; cardIds: string[] }
  | { type: 'undone'; id: number }
  | { type: 'undoFailed'; decision: Decision<Card, Step> }
  | { type: 'joined'; id: number; changes: Change<Card, Step>[] }
  | { type: 'cardChanged'; card: Card }
  | { type: 'reset' };

/** Card identity must be stable across batches and piles. */
export function createDeck<Card, Step>(idOf: (card: Card) => string) {
  const emptyDeck: DeckState<Card, Step> = { cards: [], seen: new Set(), history: [], loading: false, more: true };

  const union = (seen: ReadonlySet<string>, ids: Iterable<string>) => new Set([...seen, ...ids]);
  const cardIds = (decision: Decision<Card, Step>) => new Set(decision.changes.map(change => idOf(change.card)));
  const withoutCards = (cards: Card[], ids: ReadonlySet<string>) => cards.filter(card => !ids.has(idOf(card)));

  function putBack(state: DeckState<Card, Step>, changes: Change<Card, Step>[]): Pick<DeckState<Card, Step>, 'cards' | 'seen'> {
    const back = changes.map(change => change.card);
    const ids = new Set(back.map(card => idOf(card)));

    return { cards: [...back, ...withoutCards(state.cards, ids)], seen: union(state.seen, ids) };
  }

  function reduceDeck(state: DeckState<Card, Step>, event: DeckEvent<Card, Step>): DeckState<Card, Step> {
    switch (event.type) {
      case 'loading':
        return { ...state, loading: true };
      case 'loaded': {
        const seen = new Set(state.seen);
        const fresh = event.cards.filter(card => {
          const id = idOf(card);
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        return { ...state, cards: [...state.cards, ...fresh], seen, loading: false, more: event.more };
      }
      case 'loadFailed':
        return { ...state, loading: false };
      case 'decided': {
        const ids = cardIds(event.decision);
        return {
          ...state,
          cards: withoutCards(state.cards, ids),
          seen: union(state.seen, ids),
          history: [...state.history, event.decision].slice(-historyLimit),
        };
      }
      case 'decisionFailed': {
        const decision = state.history.find(item => item.id === event.id);
        if (!decision) return state;
        const failed = decision.changes.filter(change => event.cardIds.includes(idOf(change.card)));
        const kept = decision.changes.filter(change => !event.cardIds.includes(idOf(change.card)));
        return {
          ...state,
          ...putBack(state, failed),
          history: kept.length
            ? state.history.map(item => (item.id === event.id ? { ...item, changes: kept } : item))
            : state.history.filter(item => item.id !== event.id),
        };
      }
      case 'undone': {
        const decision = state.history.find(item => item.id === event.id);
        if (!decision) return state;
        return { ...state, ...putBack(state, decision.changes), history: state.history.filter(item => item.id !== event.id) };
      }
      case 'undoFailed':
        return {
          ...state,
          cards: withoutCards(state.cards, cardIds(event.decision)),
          history: [...state.history, event.decision].slice(-historyLimit),
        };
      case 'joined': {
        if (!state.history.some(item => item.id === event.id)) return state;
        const ids = new Set(event.changes.map(change => idOf(change.card)));
        return {
          ...state,
          cards: withoutCards(state.cards, ids),
          seen: union(state.seen, ids),
          history: state.history.map(item =>
            item.id === event.id ? { ...item, changes: [...item.changes, ...event.changes] } : item,
          ),
        };
      }
      case 'cardChanged':
        return { ...state, cards: state.cards.map(card => (idOf(card) === idOf(event.card) ? event.card : card)) };
      case 'reset':
        return { ...emptyDeck, history: state.history };
    }
  }

  const refillAt = 5;

  const needsCards = (state: DeckState<Card, Step>) => state.more && !state.loading && state.cards.length <= refillAt;

  return { emptyDeck, reduceDeck, needsCards };
}
