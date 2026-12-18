import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Pile, Swipe } from './model.js';

export interface SwipeDisplay {
  label: string;
  tone: string;
  Icon: LucideIcon;
}
export interface PileCount {
  value: number;
  estimate: boolean;
}
export interface Write<Card, Step> {
  card: Card;
  steps: Step[];
}
export interface Feed<Card, Step, S extends Swipe, F> {
  id(card: Card): string;
  /** Changing the key invalidates in-flight batches. Defaults to the serialized filters. */
  key?(filters: F): string;
  load(filters: F, seen: ReadonlySet<string>): Promise<{ cards: Card[]; more: boolean }>;
  counts?(piles: Pile<S, F>[]): Map<string, Promise<PileCount>>;
  display(swipe: S): SwipeDisplay;
  plan(swipe: S, card: Card): { steps: Step[]; undo: Step[] };
  /** Return failed card IDs for partial success. Rejecting fails the whole batch. */
  apply(writes: Write<Card, Step>[]): Promise<{ failed: string[]; error?: unknown }>;
  done(swipe: S, card: Card): string;
  problem(error: unknown): string;
  onError?(error: unknown): boolean;
  beforeDecision?(swipe: S, card: Card, notify: (message: string) => void): void;
  group?(
    swipe: S,
    card: Card,
    filters: F,
  ): { find(): Promise<Card[]>; pending: string; failure: string; summary(count: number): string } | undefined;
  partialFailure?(count: number): string;
  detail?: {
    opens(swipe: S): boolean;
    update?(card: Card): { updated: Card; steps: Step[] } | undefined;
    render(card: Card, close: () => void, decide: (swipe: S) => void): ReactNode;
  };
}
