/** Pure player state machine. Time is passed in; no timers here (testable). */
import type { Step } from './timeline';

export type PlayerState = {
  steps: Step[];
  index: number;
  /** ms left in the current step */
  remainingMs: number;
  playing: boolean;
  /** total ms elapsed in work/rest (for stats) */
  elapsedMs: number;
  finished: boolean;
};

export type PlayerEvent = { type: 'step'; index: number } | { type: 'countdown'; seconds: number } | { type: 'go' } | { type: 'finished' };

export function createPlayer(steps: Step[]): PlayerState {
  return { steps, index: 0, remainingMs: (steps[0]?.seconds ?? 0) * 1000, playing: false, elapsedMs: 0, finished: steps.length === 0 || steps[0]?.kind === 'done' };
}

function enter(state: PlayerState, index: number, events: PlayerEvent[]): PlayerState {
  const i = Math.max(0, Math.min(state.steps.length - 1, index));
  const step = state.steps[i];
  const finished = step.kind === 'done';
  events.push({ type: 'step', index: i });
  if (finished) events.push({ type: 'finished' });
  else if (step.kind === 'work') events.push({ type: 'go' });
  return { ...state, index: i, remainingMs: step.seconds * 1000, finished, playing: finished ? false : state.playing };
}

/** Advance by dt ms. Returns the new state and the events that happened. */
export function tick(state: PlayerState, dtMs: number): { state: PlayerState; events: PlayerEvent[] } {
  const events: PlayerEvent[] = [];
  if (!state.playing || state.finished) return { state, events };
  let s = { ...state, elapsedMs: state.elapsedMs + dtMs };
  let left = s.remainingMs - dtMs;
  // countdown beeps at 3, 2, 1 (crossing whole seconds)
  const before = Math.ceil(s.remainingMs / 1000);
  const after = Math.ceil(Math.max(0, left) / 1000);
  if (after < before && after >= 1 && after <= 3) events.push({ type: 'countdown', seconds: after });
  if (left <= 0) {
    const carry = -left;
    s = enter(s, s.index + 1, events);
    if (!s.finished && carry > 0 && carry < s.remainingMs) s.remainingMs -= carry;
    return { state: s, events };
  }
  return { state: { ...s, remainingMs: left }, events };
}

export const play = (s: PlayerState): PlayerState => (s.finished ? s : { ...s, playing: true });
export const pause = (s: PlayerState): PlayerState => ({ ...s, playing: false });
export function skip(s: PlayerState): { state: PlayerState; events: PlayerEvent[] } {
  const events: PlayerEvent[] = [];
  return { state: enter(s, s.index + 1, events), events };
}
export function back(s: PlayerState): { state: PlayerState; events: PlayerEvent[] } {
  const events: PlayerEvent[] = [];
  // within the first 2 s of a step, go to the previous one; otherwise restart this step
  const target = s.remainingMs < s.steps[s.index].seconds * 1000 - 2000 ? s.index : s.index - 1;
  return { state: enter(s, Math.max(0, target), events), events };
}
/** Add (or, with a negative number, take away) seconds on the current step. Never below one second: cutting a
 *  step short is what skip is for, and a step must still end on its own beep. */
export const plus = (s: PlayerState, seconds = 15): PlayerState => (s.finished ? s : { ...s, remainingMs: Math.max(1000, s.remainingMs + seconds * 1000) });

/** Index of the current work step among all work steps (for "4 / 18"). */
export function workProgress(s: PlayerState): { done: number; total: number } {
  const work = s.steps.map((st, i) => ({ st, i })).filter((x) => x.st.kind === 'work');
  const done = work.filter((x) => x.i < s.index).length + (s.steps[s.index]?.kind === 'work' ? 0 : 0);
  return { done, total: work.length };
}

/** Jump to the start of the current section; if already at its first step (or a "ready" step), to the start of the previous section. */
export function backBlock(s: PlayerState): { state: PlayerState; events: PlayerEvent[] } {
  const events: PlayerEvent[] = [];
  const blockAt = (i: number) => { const st = s.steps[i]; return st.kind === 'done' ? null : st.blockId; };
  const startOf = (i: number) => { let j = i; while (j > 0 && blockAt(j - 1) === blockAt(i)) j--; return j; };
  const cur = startOf(s.index);
  const target = cur < s.index && blockAt(s.index) !== null ? cur : startOf(Math.max(0, cur - 1));
  return { state: enter(s, target, events), events };
}
/** Jump to the first step of the next section (block); no-op when there is none. */
export function skipBlock(s: PlayerState): { state: PlayerState; events: PlayerEvent[] } {
  const events: PlayerEvent[] = [];
  const cur = s.steps[s.index];
  const curBlock = cur.kind === 'done' ? null : cur.blockId;
  // only a real next section counts: with none left this is a no-op — a "next section" tap must never end the
  // workout (owner 2026-12-18: "a click on next ends the workout")
  for (let i = s.index + 1; i < s.steps.length; i++) {
    const st = s.steps[i];
    if (st.kind === 'done') break;
    if (st.blockId !== curBlock) return { state: enter(s, i, events), events };
  }
  return { state: s, events };
}

/** First step of the round that step i belongs to (the rest / get-ready before its first drill). */
function roundStart(s: PlayerState, i: number): number {
  const st = s.steps[i];
  if (st.kind === 'done') return i;
  let j = i;
  while (j > 0) { const p = s.steps[j - 1]; if (p.kind === 'done' || p.blockId !== st.blockId || p.round !== st.round) break; j--; }
  return j;
}
/** Jump to the next round of this section; on the last round, to the next section (no-op when nothing is left). */
export function skipRound(s: PlayerState): { state: PlayerState; events: PlayerEvent[] } {
  const events: PlayerEvent[] = [];
  const cur = s.steps[s.index];
  if (cur.kind === 'done') return { state: s, events };
  for (let i = s.index + 1; i < s.steps.length; i++) {
    const st = s.steps[i];
    if (st.kind === 'done') break;
    if (st.blockId !== cur.blockId) break;
    if (st.round > cur.round) return { state: enter(s, i, events), events };
  }
  return skipBlock(s);
}
/** Back to the start of this round; already there → the previous round; on round 1 → the previous section. */
export function backRound(s: PlayerState): { state: PlayerState; events: PlayerEvent[] } {
  const events: PlayerEvent[] = [];
  const cur = s.steps[s.index];
  if (cur.kind === 'done') return { state: s, events };
  const start = roundStart(s, s.index);
  if (start < s.index) return { state: enter(s, start, events), events };
  const prev = start - 1;
  if (prev >= 0) { const p = s.steps[prev]; if (p.kind !== 'done' && p.blockId === cur.blockId) return { state: enter(s, roundStart(s, prev), events), events }; }
  return backBlock(s);
}
