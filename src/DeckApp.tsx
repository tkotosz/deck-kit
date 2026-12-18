import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useReducer, useRef, useState } from 'react';
import { CircleCheck, RefreshCw, Settings as SettingsIcon, Share } from 'lucide-react';
import { createDeck, type Decision } from './deck.js';
import { directions, directionArrows, keyDirections, type Pile, type Swipe } from './model.js';
import type { Feed, PileCount } from './feed.js';
import { InstallButton } from './InstallButton.js';
import { Modal } from './Modal.js';
import { settingsOpened } from './SettingsForm.js';
import { SwipeCard, type SwipeAction, type SwipeCardHandle } from './SwipeCard.js';
import { guideSeen, SwipeGuide } from './SwipeGuide.js';
import { useSwipeKeys } from './useSwipeKeys.js';
import { runsInAppBrowser } from './install-prompt.js';

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
  /** Set when the toast offers to undo this decision. */
  decision?: number;
}

const toastTime = { info: 5000, error: 8000 };

const numbers = new Intl.NumberFormat('en-US');
/** A pile's name with its count, such as "Today · 12", or "Latest · ~120" for an estimate. */
const pileLabel = (pile: Pick<Pile, 'name'>, count: PileCount | undefined) =>
  count ? `${pile.name} · ${count.estimate ? '~' : ''}${numbers.format(count.value)}` : pile.name;

export function DeckApp<Card, Step, S extends Swipe, F>({
  feed,
  piles,
  brand,
  renderCard,
  renderSettings,
  loading = 'Loading…',
  empty,
  estimateTitle,
  guideIntro,
  installable = false,
}: {
  feed: Feed<Card, Step, S, F>;
  piles: Pile<S, F>[];
  brand: { name: string; icon?: string; version?: string; guideKey: string };
  renderCard(card: Card): ReactNode;
  renderSettings(props: { onClose(): void; onGuide(): void; notifyError(message: string): void }): ReactNode;
  loading?: string;
  empty?(pile: Pile<S, F>, count?: PileCount): ReactNode;
  estimateTitle?(value: number): string;
  guideIntro?: string;
  installable?: boolean;
}) {
  if (!piles.length) throw new Error('DeckApp needs at least one pile.');
  const { reduceDeck, emptyDeck, needsCards } = useMemo(() => createDeck<Card, Step>(feed.id), [feed.id]);
  const [deck, dispatch] = useReducer(reduceDeck, emptyDeck);
  const [reading, setReading] = useState<Card | null>(null);
  const [dialog, setDialog] = useState<'settings' | 'install' | null>(null);
  /** The swipe guide, shown once on each device when the first card arrives, and again from Settings. */
  const [guide, setGuide] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [counts, setCounts] = useState<Record<string, PileCount>>({});
  /** Each visit starts on the first pile: the choice is not saved. */
  const [pileId, setPileId] = useState(() => piles[0]!.id);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  /** Changes whenever the top card must start fresh, such as after a swipe that opened the read view. */
  const [cardVersion, setCardVersion] = useState(0);
  const card = useRef<SwipeCardHandle>(null);
  const nextId = useRef(1);
  /** Writes run one after the other, so an undo never overtakes the change it undoes. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** Changes on every reload, so a batch that was loading for the previous search is dropped. */
  const generation = useRef(0);

  /** A pile deleted in Settings falls back to the first. */
  const pile = piles.find(item => item.id === pileId) ?? piles[0]!;
  const searchKey = feed.key?.(pile.filters) ?? JSON.stringify(pile.filters);
  /** The search the deck holds cards for; when the pile's search changes, the deck starts again. */
  const deckSearch = useRef(searchKey);
  const top = deck.cards[0];
  const next = deck.cards[1];
  /** Decisions undone while their related cards were still loading: those then stay as they are. */
  const undoneEarly = useRef(new Set<number>());
  const pendingGroups = useRef(new Set<number>());
  /** The first card on a device brings the swipe guide, once. */
  const [guideDue, setGuideDue] = useState(() => !guideSeen(brand.guideKey));
  const showGuide = guide || (guideDue && Boolean(top));

  const showToast = useCallback((toast: Omit<Toast, 'id'>) => setToast({ ...toast, id: nextId.current++ }), []);

  const report = useCallback(
    (error: unknown, prefix = '') => {
      if (!feed.onError?.(error)) showToast({ text: prefix + feed.problem(error), tone: 'error' });
    },
    [feed, showToast],
  );
  const countVersion = useRef(0);
  const refreshCounts = useCallback(() => {
    const version = ++countVersion.current;
    for (const [id, promise] of feed.counts?.(piles) ?? []) {
      promise.then(
        count => {
          if (version === countVersion.current) setCounts(current => ({ ...current, [id]: count }));
        },
        () => undefined,
      );
    }
  }, [feed, piles]);

  const enqueue = <Result,>(task: () => Promise<Result>) => {
    const run = queue.current.then(task);
    queue.current = run.catch(() => undefined);
    return run;
  };

  useEffect(refreshCounts, [refreshCounts]);

  const onSearchChanged = useEffectEvent(() => {
    if (deckSearch.current === searchKey) return false;
    deckSearch.current = searchKey;
    reload();
    return true;
  });

  useEffect(() => {
    // A filter edit must reset seen IDs before requesting the first batch.
    if (onSearchChanged() || !needsCards(deck) || loadProblem) return;
    const current = generation.current;
    dispatch({ type: 'loading' });
    feed.load(pile.filters, deck.seen).then(
      ({ cards, more }) => current === generation.current && dispatch({ type: 'loaded', cards, more }),
      error => {
        if (current !== generation.current) return;
        dispatch({ type: 'loadFailed' });
        if (!feed.onError?.(error)) setLoadProblem(feed.problem(error));
      },
    );
  }, [deck, feed, pile.filters, searchKey, loadProblem, needsCards]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toastTime[toast.tone]);
    return () => clearTimeout(timer);
  }, [toast]);

  function reload() {
    generation.current++;
    dispatch({ type: 'reset' });
    setLoadProblem(null);
    refreshCounts();
  }

  function showPile(id: string) {
    const chosen = piles.find(item => item.id === id);
    if (!chosen) return;
    setPileId(id);
    // Start again now, so the old pile's cards never show with the new pile's swipes.
    deckSearch.current = feed.key?.(chosen.filters) ?? JSON.stringify(chosen.filters);
    reload();
  }

  /** Opens a layer over the deck with a history entry, so the phone's Back closes it instead of leaving the app. */
  function openLayer(layer: 'read' | 'install') {
    history.pushState({ deckLayer: layer }, '');
  }

  function openSettings() {
    history.pushState(settingsOpened, '');
    setDialog('settings');
  }

  // The phone's Back closes the read view and the install help. Settings follows the history itself (SettingsForm).
  const onHistory = useEffectEvent((state: unknown) => {
    const layer = (state as { deckLayer?: string } | null)?.deckLayer;
    if (layer !== 'read') setReading(null);
    if (layer !== 'install' && dialog === 'install') setDialog(null);
  });
  useEffect(() => {
    // A reload starts on the deck, whatever the history entry was.
    if ((history.state as { deckLayer?: string } | null)?.deckLayer) history.replaceState(null, '');
    const listener = (event: PopStateEvent) => onHistory(event.state);
    window.addEventListener('popstate', listener);
    return () => window.removeEventListener('popstate', listener);
  }, []);

  function openDetail(card: Card) {
    openLayer('read');
    setReading(card);
    setCardVersion(version => version + 1);
    const update = feed.detail?.update?.(card);
    if (!update) return;
    dispatch({ type: 'cardChanged', card: update.updated });
    enqueue(() => feed.apply([{ card, steps: update.steps }]))
      .then(result => {
        if (result.failed.length) throw result.error;
        refreshCounts();
      })
      .catch(error => {
        dispatch({ type: 'cardChanged', card });
        report(error);
      });
  }

  async function apply(writes: { card: Card; steps: Step[] }[]) {
    try {
      return await feed.apply(writes);
    } catch (error) {
      return { failed: writes.map(write => feed.id(write.card)), error };
    }
  }
  function decide(card: Card, done: S) {
    if (feed.detail?.opens(done)) return openDetail(card);
    feed.beforeDecision?.(done, card, text => showToast({ text, tone: 'error' }));
    const planned = { card, ...feed.plan(done, card) };
    const id = nextId.current++;
    dispatch({ type: 'decided', decision: { id, action: done.actions[0]!.id, changes: [{ card, undo: planned.undo }] } });
    const text = feed.done(done, card);
    const group = feed.group?.(done, card, pile.filters);
    if (group) pendingGroups.current.add(id);
    showToast({ text: group ? text + group.pending : text, tone: 'info', decision: id });
    // Expand inside the queue so undo cannot overtake the original write.
    enqueue(async () => {
      const changes = [planned];
      if (group) {
        try {
          const others = await group.find();
          changes.push(...others.map(item => ({ card: item, ...feed.plan(done, item) })));
        } catch (error) {
          report(error, group.failure);
        }
        pendingGroups.current.delete(id);
        if (undoneEarly.current.delete(id)) return { failed: [], count: 0 };
        dispatch({ type: 'joined', id, changes: changes.slice(1).map(({ card, undo }) => ({ card, undo })) });
        showToast({ text: text + group.summary(changes.length), tone: 'info', decision: id });
      }
      return { ...(await apply(changes)), count: changes.length };
    }).then(result => {
      refreshCounts();
      if (!result.failed.length) return;
      dispatch({ type: 'decisionFailed', id, cardIds: result.failed });
      report(
        'error' in result ? result.error : undefined,
        result.failed.length < result.count ? feed.partialFailure?.(result.failed.length) : '',
      );
    });
  }

  function undo(decision: Decision<Card, Step> | undefined = deck.history.at(-1)) {
    if (!decision) return;
    dispatch({ type: 'undone', id: decision.id });
    setToast(null);
    if (pendingGroups.current.has(decision.id)) {
      undoneEarly.current.add(decision.id);
      return;
    }
    const changes = decision.changes.map(({ card, undo }) => ({ card, steps: undo }));
    if (!changes.some(change => change.steps.length)) return;
    enqueue(() => apply(changes)).then(({ failed, error }) => {
      refreshCounts();
      if (!failed.length) return;
      const stuck = decision.changes.filter(change => failed.includes(feed.id(change.card)));
      dispatch({ type: 'undoFailed', decision: { ...decision, changes: stuck } });
      report(error, 'Could not undo. ');
    });
  }

  /** Ctrl+Z or Cmd+Z undoes the last decision, unless a dialog or a form field has the keyboard. */
  const onUndoKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return;
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'SELECT') return;
    event.preventDefault();
    undo();
  });
  useEffect(() => {
    window.addEventListener('keydown', onUndoKey);
    return () => window.removeEventListener('keydown', onUndoKey);
  }, []);

  useSwipeKeys(card, Boolean(top) && !reading && !dialog && !showGuide, keyDirections);

  const swipeActions: SwipeAction[] = directions.map(direction => {
    const chosen = pile.swipes[direction];
    return { direction, ...feed.display(chosen) };
  });
  const count = counts[pile.id];
  const lastDecision = deck.history.at(-1);
  const waiting = deck.loading || (deck.more && !loadProblem);

  return (
    <div className="sorter">
      <header className="top-bar">
        <div className="brand">
          {brand.icon && <img src={brand.icon} alt="" width={30} height={30} />}
          <span className="brand-name">
            {brand.name}
            {brand.version && (
              <small className="app-version" title={brand.version}>
                {brand.version}
              </small>
            )}
          </span>
        </div>
        <div className="top-actions">
          <button type="button" className="icon-button" onClick={reload} aria-label="Refresh" title="Refresh">
            <RefreshCw size={21} />
          </button>
          {installable && (
            <InstallButton
              onAppleHelp={() => {
                openLayer('install');
                setDialog('install');
              }}
            />
          )}
          <button type="button" className="icon-button" onClick={openSettings} aria-label="Settings" title="Settings">
            <SettingsIcon size={21} />
          </button>
        </div>
      </header>
      <nav className="pile-tabs" aria-label="Piles">
        {piles.map(item => {
          const itemCount = counts[item.id];
          const shown = item.id === pile.id;
          return (
            <button
              key={item.id}
              type="button"
              className="pile-tab"
              aria-pressed={shown}
              aria-label={pileLabel(item, itemCount)}
              title={itemCount?.estimate ? estimateTitle?.(itemCount.value) : undefined}
              ref={element => {
                if (shown) element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
              onClick={() => showPile(item.id)}
            >
              {item.name}
              {itemCount && (
                <span className="pile-tab-count">
                  {itemCount.estimate ? '~' : ''}
                  {numbers.format(itemCount.value)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <main className="deck-area">
        {top ? (
          <div className="deck">
            {next && (
              <div className="deck-next" aria-hidden="true">
                {renderCard(next)}
              </div>
            )}
            <SwipeCard
              key={`${feed.id(top)}:${cardVersion}`}
              ref={card}
              actions={swipeActions}
              onAction={direction => decide(top, pile.swipes[direction])}
            >
              {renderCard(top)}
            </SwipeCard>
          </div>
        ) : waiting ? (
          <div className="deck-message" role="status">
            <div className="spinner" />
            <p>{loading}</p>
          </div>
        ) : loadProblem ? (
          <div className="deck-message">
            <p>{loadProblem}</p>
            <button type="button" className="button primary" onClick={reload}>
              <RefreshCw size={18} aria-hidden="true" /> Try again
            </button>
          </div>
        ) : (
          <div className="deck-message pile-empty">
            <CircleCheck className="empty-icon" size={56} strokeWidth={1.5} aria-hidden="true" />
            <h2>All sorted</h2>
            <p>{empty ? empty(pile, count) : `You emptied ${pile.name}. Nice work.`}</p>
            <button type="button" className="button text" onClick={reload}>
              <RefreshCw size={18} aria-hidden="true" /> Check again
            </button>
          </div>
        )}
      </main>

      <nav className="action-bar" aria-label="Actions" hidden={!top}>
        {directions.map(direction => {
          const chosen = pile.swipes[direction];
          const { Icon, tone, label } = feed.display(chosen);
          return (
            <button
              key={direction}
              type="button"
              className={`action-button tone-${tone}`}
              disabled={!top}
              onClick={() => void card.current?.swipe(direction)}
            >
              <Icon size={22} aria-hidden="true" />
              <span>{label}</span>
              <kbd aria-hidden="true">{directionArrows[direction]}</kbd>
            </button>
          );
        })}
      </nav>

      {toast && (
        <div key={toast.id} className={`toast toast-${toast.tone}`} role="status">
          <span>{toast.text}</span>
          {toast.decision !== undefined && toast.decision === lastDecision?.id && (
            <button type="button" className="toast-undo" onClick={() => undo(lastDecision)}>
              Undo
            </button>
          )}
        </div>
      )}

      {reading &&
        feed.detail?.render(
          reading,
          () => history.back(),
          swipe => {
            const current = deck.cards.find(item => feed.id(item) === feed.id(reading)) ?? reading;
            setReading(null);
            history.back();
            decide(current, swipe);
          },
        )}
      {dialog === 'settings' &&
        renderSettings({
          onClose: () => setDialog(null),
          onGuide: () => setGuide(true),
          notifyError: text => showToast({ text, tone: 'error' }),
        })}
      {showGuide && (
        <SwipeGuide
          name={pile.name}
          intro={guideIntro}
          guideKey={brand.guideKey}
          display={direction => feed.display(pile.swipes[direction])}
          onClose={() => {
            setGuide(false);
            setGuideDue(false);
          }}
        />
      )}

      {dialog === 'install' && (
        <Modal name={`Install ${brand.name}`} onClose={() => history.back()}>
          {runsInAppBrowser() && (
            <p className="install-notice">
              This page is open inside another app, which can't add it to the Home Screen. Open it in <strong>Safari</strong>{' '}
              first: look for <strong>Open in Safari</strong> or <strong>Open in browser</strong> in this app's menu (often behind{' '}
              <strong>•••</strong> or a compass), then follow these steps there.
            </p>
          )}
          <ol className="install-steps">
            <li>
              Tap <strong>Share</strong> <Share size={16} aria-label="(the square with an arrow)" /> in Safari's toolbar. If the
              toolbar only shows <strong>•••</strong>, tap that first.
            </li>
            <li>
              Choose <strong>Add to Home Screen</strong>. You may need to scroll down, or tap <strong>More</strong>, to see it. If
              it isn't there, tap <strong>Edit Actions</strong> at the bottom of the list and add it.
            </li>
            <li>
              Tap <strong>Add</strong>. {brand.name} then opens from your Home Screen like an app.
            </li>
          </ol>
        </Modal>
      )}
    </div>
  );
}
