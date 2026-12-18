/** A swipe direction; each one is mapped to an action in the settings. */
export type Direction = 'left' | 'right' | 'up' | 'down';

export const directions: readonly Direction[] = ['left', 'down', 'up', 'right'];

export const directionNames: Record<Direction, string> = { left: 'Left', right: 'Right', up: 'Up', down: 'Down' };
export const directionArrows: Record<Direction, string> = { left: '←', right: '→', up: '↑', down: '↓' };

export const keyDirections: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

export interface Action {
  id: string;
}
export interface Swipe<A extends Action = Action> {
  name: string;
  actions: A[];
}
export interface Pile<S extends Swipe = Swipe, F = unknown> {
  id: string;
  name: string;
  filters: F;
  swipes: Record<Direction, S>;
}

/** Swipe names need to fit on the action buttons. */
export const swipeNameLimit = 30;
