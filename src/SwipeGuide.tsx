import { directionArrows, directionNames, type Direction } from './model.js';
import type { SwipeDisplay } from './feed.js';
import { Modal } from './Modal.js';
type Display = (direction: Direction) => SwipeDisplay;
/** Whether this device has shown the swipe guide; a browser that keeps nothing counts as having seen it. */
export function guideSeen(guideKey: string): boolean {
  try {
    return localStorage.getItem(guideKey) !== null;
  } catch {
    return true;
  }
}

function markGuideSeen(guideKey: string) {
  try {
    localStorage.setItem(guideKey, '1');
  } catch {
    // Nothing to keep it in: the guide may show again, which does no harm.
  }
}

function GuideSwipe({ display, direction }: { display: Display; direction: Direction }) {
  const { Icon, tone, label } = display(direction);
  return (
    <div className={`guide-swipe guide-${direction}`}>
      <span className={`guide-icon tone-${tone}`} aria-hidden="true">
        <Icon size={20} />
      </span>
      <span className="guide-text">
        <span className="guide-direction">
          <span aria-hidden="true">{directionArrows[direction]}</span> {directionNames[direction]}
        </span>
        <strong>{label}</strong>
      </span>
    </div>
  );
}

/**
 * What each swipe does in a pile, laid out around a card the way the swipes go. It shows once on each device, when the
 * first card arrives, and again from Settings.
 */
export function SwipeGuide({
  display,
  guideKey,
  name,
  intro,
  onClose,
}: {
  display: Display;
  guideKey: string;
  name: string;
  intro?: string;
  onClose(): void;
}) {
  const close = () => {
    markGuideSeen(guideKey);
    onClose();
  };
  return (
    <Modal name="How to sort" onClose={close} className="swipe-guide">
      <p className="guide-intro">
        {intro} In <strong>{name}</strong>, each direction has its own action.
      </p>
      <div className="guide-cross">
        <GuideSwipe display={display} direction="up" />
        <GuideSwipe display={display} direction="left" />
        <div className="guide-card" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <GuideSwipe display={display} direction="right" />
        <GuideSwipe display={display} direction="down" />
      </div>
      <p className="guide-note">
        The buttons under the card and the arrow keys do the same. Use Undo to reverse a decision. Each pile has its own swipes,
        which you can change in Settings.
      </p>
      <div className="dialog-actions">
        <button type="button" className="button primary" onClick={close}>
          Got it
        </button>
      </div>
    </Modal>
  );
}
