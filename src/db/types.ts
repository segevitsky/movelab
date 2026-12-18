import type { Dosage, Equipment, Slot } from './vocab';

/** Framework = template of blocks and slots; the generator (Phase 5) fills the slots from the library. */
export type FrameworkSlot = {
  id: string;
  /** any of these slot tags qualifies */
  tags: Slot[];
  /** overrides the exercise's default dosage when set */
  dosage?: Dosage;
  optional?: boolean;
  /** goals take this slot first (skill slot) */
  isSkill?: boolean;
};

export type FrameworkBlock = {
  id: string;
  name: string;
  /** 'sequence' = slots back-to-back once; 'rounds' = repeat the slot list */
  kind: 'sequence' | 'rounds';
  rounds?: number;
  /** total block time budget in seconds (warm-up / cool-down) */
  seconds?: number;
  restBetweenExercisesSec?: number;
  restBetweenRoundsSec?: number;
  slots: FrameworkSlot[];
};

export type FrameworkBlocks = { blocks: FrameworkBlock[]; equipmentAssumed?: Equipment[] };

export type GoalStage = {
  name: string;
  /** library exercise linked by the user; null until linked */
  exerciseId: string | null;
  /** pass criterion, free text ("3 × 30 s clean") */
  criterion: string;
  slot?: Slot;
};

export type WorkoutItem = {
  blockId: string;
  slotId: string;
  round: number;
  exerciseId: string;
  dosage: Dosage;
  locked?: boolean;
};

export type WorkoutInputs = { timeAvailableMin?: number; energy?: 'low' | 'medium' | 'high'; equipment?: Equipment[]; focus?: Slot | null; surprise?: number; /** overrides the framework's rest between rounds for this workout */ restBetweenRoundsSec?: number; restBetweenExercisesSec?: number; /** break when a new section starts */ restBetweenSectionsSec?: number; /** per-section tweaks for this workout */ blockOverrides?: Record<string, { skipped?: boolean; rounds?: number }> };

export type SessionFeedback = 'easy' | 'right' | 'hard';

/** What actually happened in a session (owner 2026-12-18: "save it in the app's memory, discuss later"). */
export type SessionStats = {
  /** seconds actually spent in the player (work + rest) */
  elapsedSec: number;
  /** seconds the timeline planned */
  plannedSec: number;
  workTotal: number;
  /** work steps that ran to their end (not skipped early) */
  workDone: number;
  /** exercise ids skipped before half their time */
  skipped: string[];
  /** seconds added (+) or taken away (−) per exercise with the ±15 s buttons */
  adjustSec: Record<string, number>;
  /** the user left before the end */
  left?: boolean;
};

/** One fixed drill of a saved section. */
export type SectionDrill = { exerciseId: string; dosage: Dosage };

/** Architecture §5a. Mat quad in source pixels (TL, TR, BR, BL); crop rect normalised to the recording. */
export type Scene = {
  matQuad?: [[number, number], [number, number], [number, number], [number, number]];
  cropRect?: { x: number; y: number; width: number; height: number };
  cameraStatic: boolean;
  /** Phase 2.5 fitted floor in figure pixel space: y = a·x + b */
  floor?: { a: number; b: number };
  /** walls and bars inferred from the body (figure pixel space); drawn as a slab / a rod behind the figure */
  wall?: { x: number; x2?: number; bodyLeft: boolean };
  bar?: { y: number; x0: number; x1: number };
  /** Phase 14: how frontal the camera is (≈ 1 facing the camera, ≈ 0 side view) */
  facing?: number;
  /** Phase 14: the owner's choice of view on the card; absent = automatic (3/4 view for frontal reels) */
  view?: 'flat' | '3d';
};
