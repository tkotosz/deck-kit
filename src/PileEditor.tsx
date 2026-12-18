import type { ReactNode } from 'react';
import { ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { directionArrows, directionNames, swipeNameLimit, type Direction, type Pile } from './model.js';
import { FieldRow, Group, NavRow, RowIcon } from './SettingsRows.js';
import type { SwipeDisplay } from './feed.js';

type SwipeOf<P extends Pile> = P['swipes'][Direction];
type ActionOf<P extends Pile> = SwipeOf<P>['actions'][number];
export type PilePage =
  | { name: 'pile' }
  | { name: 'rules'; title: string; key: string }
  | { name: 'swipe' | 'addAction'; direction: Direction }
  | { name: 'configure'; direction: Direction; title: string; id: string };

export interface Choice<P extends Pile> extends SwipeDisplay {
  action: ActionOf<P>;
  standalone?: boolean;
  replaces?: string[];
  configure?(pile: P, direction: Direction, add: (action: ActionOf<P>) => void): ReactNode;
}
export interface Editor<P extends Pile> {
  newPile(id: string, name: string): P;
  summary(pile: P): string;
  rules(pile: P, change: (pile: P) => void, open: (key: string, title: string) => void, key?: string): ReactNode;
  choices: Choice<P>[];
  display(swipe: SwipeOf<P>): SwipeDisplay;
  describe?(swipe: SwipeOf<P>): string;
  detail?(action: ActionOf<P>): string | undefined;
  normalize?(swipe: SwipeOf<P>): SwipeOf<P>;
  options?(swipe: SwipeOf<P>, change: (swipe: SwipeOf<P>) => void): ReactNode;
  deleteMessage?: string;
  actionNote?: string;
}

export function pageTitle(pile: Pile, page: PilePage) {
  switch (page.name) {
    case 'pile':
      return pile.name || 'Pile';
    case 'swipe':
      return `${directionArrows[page.direction]} ${directionNames[page.direction]} swipe`;
    case 'addAction':
      return 'Add an action';
    default:
      return page.title;
  }
}

function icon({ tone, Icon }: SwipeDisplay) {
  return (
    <RowIcon tone={tone}>
      <Icon size={20} />
    </RowIcon>
  );
}

export function PileEditor<P extends Pile>({
  pile,
  editor,
  page,
  onChange,
  onOpen,
  onBack,
  onDelete,
}: {
  pile: P;
  editor: Editor<P>;
  page: PilePage;
  onChange(pile: P): void;
  onOpen(page: PilePage): void;
  onBack(levels?: number): void;
  onDelete?(): void;
}) {
  const open = (key: string, title: string) => onOpen({ name: 'rules', key, title });
  if (page.name === 'rules') return editor.rules(pile, onChange, open, page.key);
  if (page.name === 'pile')
    return (
      <>
        <Group>
          <FieldRow label="Name">
            <input type="text" value={pile.name} onChange={event => onChange({ ...pile, name: event.target.value })} />
          </FieldRow>
        </Group>
        {editor.rules(pile, onChange, open)}
        <Group title="Swipes">
          {(['left', 'right', 'up', 'down'] as const).map(direction => {
            const swipe = pile.swipes[direction];
            const display = editor.display(swipe);
            const text = editor.describe?.(swipe) ?? display.label;
            return (
              <NavRow
                key={direction}
                icon={icon(display)}
                title={`${directionArrows[direction]} ${directionNames[direction]} swipe`}
                label={`${directionNames[direction]} swipe: ${text}`}
                value={text}
                onClick={() => onOpen({ name: 'swipe', direction })}
              />
            );
          })}
        </Group>
        {onDelete && (
          <Group className="danger-group">
            <button type="button" className="row danger-row" onClick={onDelete}>
              <Trash2 size={20} aria-hidden="true" /> Delete this pile
            </button>
          </Group>
        )}
      </>
    );
  const { direction } = page;
  const current: SwipeOf<P> = pile.swipes[direction];
  const change = (next: SwipeOf<P>) =>
    onChange({ ...pile, swipes: { ...pile.swipes, [direction]: editor.normalize?.(next) ?? next } });
  const choice = (id: string) => editor.choices.find(item => item.action.id === id)!;
  const add = (action: ActionOf<P>) => {
    const selected = choice(action.id);
    const kept = current.actions.filter(item => !choice(item.id).standalone && !selected.replaces?.includes(item.id));
    change({ ...current, actions: selected.standalone ? [action] : [...kept, action] });
    onBack(page.name === 'configure' ? 2 : 1);
  };
  if (page.name === 'configure') return choice(page.id).configure?.(pile, direction, add);
  if (page.name === 'addAction')
    return (
      <>
        {[false, true].map(alone => {
          const items = editor.choices.filter(item => Boolean(item.standalone) === alone);
          return (
            items.length > 0 && (
              <Group key={String(alone)} title={alone ? 'On their own' : undefined}>
                {items.map(item => {
                  const { id } = item.action;
                  const done = !item.configure && current.actions.some(action => action.id === id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className="row"
                      disabled={done}
                      onClick={() =>
                        item.configure ? onOpen({ name: 'configure', id, title: item.label, direction }) : add(item.action)
                      }
                    >
                      {icon(item)}
                      <span className="row-text">
                        <span className="row-title">{item.label}</span>
                        {(done || alone) && (
                          <span className="row-value">{done ? 'Already in this swipe' : 'Replaces the other actions'}</span>
                        )}
                      </span>
                      {item.configure && <ChevronRight size={20} aria-hidden="true" className="row-trailing" />}
                    </button>
                  );
                })}
              </Group>
            )
          );
        })}
      </>
    );
  return (
    <>
      <Group>
        <FieldRow label="Name">
          <input
            type="text"
            value={current.name}
            maxLength={swipeNameLimit}
            placeholder={`Optional, such as ${editor.display({ ...current, name: '' }).label}`}
            onChange={event => change({ ...current, name: event.target.value })}
          />
        </FieldRow>
      </Group>
      <p className="group-note">
        The name shows on the swipe's button and while you swipe. Without one, the button names the actions.
      </p>
      <Group title="Does">
        {current.actions.map((action, index) => {
          const item = choice(action.id);
          const detail = editor.detail?.(action);
          return (
            <div key={index} className="row">
              {icon(item)}
              <span className="row-text">
                <span className="row-title">{item.label}</span>
                {detail && <span className="row-value">{detail}</span>}
              </span>
              <button
                type="button"
                className="icon-button small"
                aria-label={`Remove ${item.label}${detail ? ' ' + detail : ''}`}
                onClick={() => change({ ...current, actions: current.actions.filter((_, at) => at !== index) })}
              >
                <X size={20} />
              </button>
            </div>
          );
        })}
        <button type="button" className="row add-row" onClick={() => onOpen({ name: 'addAction', direction })}>
          <RowIcon>
            <Plus size={20} />
          </RowIcon>
          <span className="row-title">Add an action</span>
        </button>
      </Group>
      {editor.actionNote && <p className="group-note">{editor.actionNote}</p>}
      {editor.options?.(current, change)}
    </>
  );
}
