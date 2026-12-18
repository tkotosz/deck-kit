# Deck Kit

A React sorting screen and settings editor for one or more feeds. A **pile** is a saved
set of filters and four swipes. The **deck** holds the active pile's loaded cards and
the undo history. Use one pile for a single queue, or let people add piles in Settings.

## Use in another app

Install the package in a React 19.2+ app with `npm install @tkotosz/deck-kit`.
It ships ES modules, TypeScript declarations and CSS. Use a bundler that handles CSS
imports and the React, Motion and Lucide versions listed in the peer dependencies.

```tsx
import { DeckApp, DeckSettings, type Feed, type Editor } from '@tkotosz/deck-kit';
import '@tkotosz/deck-kit/styles.css';
```

The stylesheet supplies global defaults and a full-screen `#root`. Use `deck-card`
on your card element. Set the name, icon, version and unique local storage key for the
guide in `brand`.

See the [working example](https://github.com/tkotosz/deck-kit/blob/main/examples/news.tsx)
for a news feed with topic filters and in-memory decisions. To test locally, use Node 26,
run `npm ci`, then `npm run check` and `npm run test:e2e`. The latter runs the example
on localhost with Chrome. Set `DECK_KIT_CHROME` to override the browser path.

## Connect a feed

- Define a card, a filter type, a write step and a swipe type. Card IDs must be stable
  across piles. Supply at least one pile, with a unique ID and a nonempty swipe for
  every direction. Keep settings JSON serializable. The host validates saved settings,
  migrates old action IDs, and handles persistence.
- Pass a `Feed` to `DeckApp`. Its `load(filters, seen)` returns a batch of unseen cards
  and a flag indicating whether to request more. Return `more: false` when exhausted.
  A changed filter key discards stale batches. Include a source identifier in the filters
  if different piles load different feeds.
- `plan` calculates forward and inverse steps from the original card. `apply` executes
  the steps for each card, returning failed IDs and an optional error. The screen queues
  decisions and undo in order. A rejected batch counts as a failure for every card.
  A skip can return two empty step arrays. Optional hooks support counts, a detail
  view and extending a decision to related cards.
- Render `DeckSettings` from `renderSettings`. Its `Editor` supplies new pile defaults,
  a summary, rule controls and an ordered array of action choices. Each choice appears
  automatically in the picker. Use `standalone` for exclusive actions, `replaces` for
  conflicting IDs, and `configure` for a parameter picker. Use the same `display`
  function for the feed and editor. It must handle an empty draft while editing.
- For a custom screen, import `createDeck` from `@tkotosz/deck-kit/deck` or use
  `SwipeCard` and `useSwipeKeys` independently. The reducer and model have no React
  dependencies.
