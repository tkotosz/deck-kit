import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bookmark, EyeOff, SkipForward } from 'lucide-react';
import { DeckApp, DeckSettings, Group, SelectRow, type Pile, type Swipe, type Feed, type Editor } from '@tkotosz/deck-kit';
import '@tkotosz/deck-kit/styles.css';

const actions = {
  bookmark: { label: 'Bookmark', Icon: Bookmark, tone: 'blue' },
  dismiss: { label: 'Dismiss', Icon: EyeOff, tone: 'red' },
  skip: { label: 'Skip', Icon: SkipForward, tone: 'gray' },
};
type Id = keyof typeof actions;
type NewsSwipe = Swipe<{ id: Id }>;
type Topic = 'All' | 'Science' | 'Arts';
type NewsPile = Pile<NewsSwipe, Topic>;
type Story = { slug: string; topic: Topic; title: string };
const stories: Story[] = [
  { slug: 'stage', topic: 'Arts', title: 'The theater reopens' },
  { slug: 'sky', topic: 'Science', title: 'A new telescope sees first light' },
];
type Step = Id | null;
const processed = new Map<string, Id>();
const swipe = (id: Id): NewsSwipe => ({ name: '', actions: [{ id }] });
const display = (swipe: NewsSwipe) => {
  const action = swipe.actions[0];
  const view = actions[action?.id ?? 'skip'];
  return { ...view, label: swipe.name || (action ? view.label : 'Nothing') };
};
const editor: Editor<NewsPile> = {
  newPile: (id, name) => ({
    id,
    name,
    filters: 'All',
    swipes: { left: swipe('dismiss'), right: swipe('bookmark'), up: swipe('skip'), down: swipe('skip') },
  }),
  summary: pile => pile.filters,
  rules: (pile, change) => (
    <Group>
      <SelectRow
        title="Topic"
        value={pile.filters}
        options={[
          ['All', 'All'],
          ['Science', 'Science'],
          ['Arts', 'Arts'],
        ]}
        onChange={filters => change({ ...pile, filters })}
      />
    </Group>
  ),
  choices: (Object.keys(actions) as Id[]).map(id => ({ action: { id }, ...actions[id], standalone: true })),
  display,
};
const feed: Feed<Story, Step, NewsSwipe, Topic> = {
  id: story => story.slug,
  load: async (topic, seen) => ({
    cards: stories.filter(s => (topic === 'All' || topic === s.topic) && !seen.has(s.slug) && !processed.has(s.slug)),
    more: false,
  }),
  display,
  plan: swipe => (swipe.actions[0]!.id === 'skip' ? { steps: [], undo: [] } : { steps: [swipe.actions[0]!.id], undo: [null] }),
  async apply(writes) {
    for (const { card, steps } of writes)
      for (const step of steps) {
        if (step === null) processed.delete(card.slug);
        else processed.set(card.slug, step);
      }
    return { failed: [] };
  },
  done: swipe => ({ bookmark: 'Bookmarked', dismiss: 'Dismissed', skip: 'Skipped' })[swipe.actions[0]!.id],
  problem: String,
};
function News() {
  const [settings, setSettings] = useState({ piles: [editor.newPile('today', 'Today')] });
  return (
    <DeckApp
      feed={feed}
      piles={settings.piles}
      brand={{ name: 'Morning', guideKey: 'morning.guide' }}
      renderCard={story => (
        <article className="deck-card">
          <small>{story.topic}</small>
          <h2>{story.title}</h2>
        </article>
      )}
      renderSettings={({ onClose }) => (
        <DeckSettings editor={editor} settings={settings} onChange={setSettings} onClose={onClose} />
      )}
    />
  );
}
createRoot(document.getElementById('root')!).render(<News />);
