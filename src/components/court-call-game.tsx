"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CourtPos } from "@/lib/season";
import {
  COURT_CALL_STEPS,
  COURT_DIFFICULTY_LABELS,
  defenseRating,
  difficultyTuning,
  finishingRating,
  handlingRating,
  meterGrade,
  meterZones,
  passRating,
  shootingRating,
  speedRating,
  type CourtDifficulty,
  type CourtSquad,
} from "@/lib/court-call";
import { faceDnaFromName, lastNameOf, type FaceDna } from "@/lib/player-face";
import {
  fillProjectedPoly,
  projectCourt,
  projectGroundPoly,
  strokeProjectedLine,
  strokeProjectedPoly,
  type Camera3D,
} from "@/lib/court-call-3d";
import {
  drawBasketball,
  drawCourtCallSprite,
  lerpFaceLive,
  restingFaceLive,
  type FaceLive,
  type SpritePose,
} from "@/lib/court-call-sprite";

type Side = "you" | "opp";

/** Committed half-court offense jobs — held for seconds, not frame-jitter. */
type OffenseRole =
  | "none"
  | "bring"
  | "drive"
  | "hold"
  | "cut"
  | "screen"
  | "roll"
  | "spot"
  | "clear"
  | "flare"
  | "post"
  | "crash";

type Actor = {
  id: string;
  side: Side;
  slot: CourtPos;
  name: string;
  lastName: string;
  dna: FaceDna;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Last facing for dribble — ball sits in front this way. */
  faceX: number;
  faceY: number;
  /** Jump / perimeter shooting (0–99). */
  shooting: number;
  /** Paint / at-rim finishing (0–99). */
  finishing: number;
  /** Sprint / burst (0–99). */
  speed: number;
  defense: number;
  pass: number;
  /** Ball security / dribble craft (0–99). */
  handling: number;
  /** Smooth live face morph — eased toward action targets each frame. */
  faceLive: FaceLive;
  /** Off-ball / on-ball offense commitment. */
  offenseRole: OffenseRole;
  /** When the current role expires (performance.now). */
  offenseUntil: number;
  /** Stable destination for the current role. */
  offenseTx: number;
  offenseTy: number;
};

/** Must be this close (centers) to steal from a handler. */
const STEAL_REACH = 4.05;
/** Must be this close to the loose ball to board on button press. */
const REBOUND_REACH = 2.35;
/** Contested block while the shot is up. */
const BLOCK_REACH = 3.45;
/** On-ball defender stops closing once inside this gap (stops shove/shuffle). */
const GUARD_HOLD_DIST = 3.35;
/** Off-ball man defense hold distance. */
const OFFBALL_HOLD_DIST = 3.05;
/** Sim-time for every shot to reach the rim — same length near or deep. */
const SHOT_FLIGHT_SEC = 0.85;
const SHOT_HIT_RADIUS = 2.15;
/** Visual rim height (matches hoop draw). */
const RIM_H = 11.2;
const SHOT_RELEASE_H = 2.55;

type BallState = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId: string | null;
  inAir: boolean;
  /** Missed shot / tip — free ball until someone grabs it. */
  loose: boolean;
  shooterId: string | null;
  targetBasket: "you" | "opp" | null;
  timing: number | null;
  /** Nearest defender distance at the moment of release (for fair make %). */
  releaseContest: number | null;
  /** Distance to the rim at release. */
  releaseDistance: number | null;
  /** Green window used to grade this shot's timing. */
  releaseGreenWidth: number | null;
  /** Which hand is dribbling (−1 left / +1 right), follows move direction. */
  dribbleHand: -1 | 1;
};

type MeterState = {
  /** Needle is moving — player is timing the release. */
  active: boolean;
  t: number;
  /** +1 toward 1, -1 toward 0 — lets speed change mid-swing without jumping. */
  dir: 1 | -1;
  startedAt: number;
  /** Keep the frozen meter on screen until this timestamp. */
  holdUntil: number;
  /** Green window width for this attempt (skill + distance). */
  greenWidth: number;
};

type FxParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  text?: string;
};

type InboundState = {
  fromId: string;
  toId: string;
  receiving: Side;
  /** True when inbounding from the top baseline (y ≈ 0). */
  atTop: boolean;
  /** OOB spot behind the baseline (outside the court). */
  baselineY: number;
  /** Rough spot the receiver should run to (in bounds). */
  floorY: number;
  /** Set once the inbounder is OOB and the pass is armed. */
  releaseAt: number | null;
  catchAt: number | null;
  /** Human pressed Space / Shoot to inbound or receive. */
  userConfirmed: boolean;
  /** When the inbound sequence began (for AFK auto-confirm). */
  startedAt: number;
};

type ScoreCallout = {
  text: string;
  startedAt: number;
  until: number;
  /** Main fill — white for makes/D, red for shot-clock violations. */
  color?: string;
};

/** Center-court tip-off mash + toss sequence. */
type TipOffState = {
  /** howto → mash → walk (ref) → toss → grab */
  phase: "howto" | "mash" | "walk" | "toss" | "grab";
  youId: string;
  oppId: string;
  /**
   * Tug balance 0–1. Starts at 0.5 (both colors meet in the middle).
   * Yellow owns [0, balance], white owns [balance, 1].
   */
  balance: number;
  cpuNextClickAt: number;
  howtoUntil: number;
  winnerId: string | null;
  tossStartedAt: number;
  grabAt: number;
};

/** Near sideline in lane-X — reads as the bottom edge of the horizontal court. */
const REF_SIDELINE_X = 3.2;

type RefState = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  faceX: number;
  faceY: number;
  dna: FaceDna;
  faceLive: FaceLive;
  /** Whistle pose until this timestamp. */
  whistleUntil: number;
  /** Tip toss arms-up until this timestamp. */
  tossUntil: number;
};

type GameState = {
  actors: Actor[];
  ball: BallState;
  youScore: number;
  oppScore: number;
  controlId: string;
  message: string;
  messageUntil: number;
  over: boolean;
  winner: Side | null;
  meter: MeterState;
  camX: number;
  camY: number;
  fx: FxParticle[];
  scorePulseUntil: number;
  lastScorer: Side | null;
  /** Seconds the human has held the ball while barely moving. */
  campTimer: number;
  /** After a make — other team passes it in from the baseline. */
  inbound: InboundState | null;
  /** Real-time deadline for post-shot slow motion. */
  slowMoUntil: number;
  /** 1–4 regular, 5 = OT. */
  quarter: number;
  /** Seconds left in the current quarter. */
  quarterClock: number;
  /** Seconds left on the shot clock. */
  shotClock: number;
  /** Brief pause between quarters. */
  quarterBreakUntil: number;
  /**
   * Earliest time the offense may heave / attack freely after a new possession
   * (inbound catch, steal, board). Stops instant full-court chucks.
   */
  possessionReadyAt: number;
  /** Huge on-screen make callout (threes, etc.). */
  callout: ScoreCallout | null;
  /** Active tip-off contest (null once live play starts). */
  tipOff: TipOffState | null;
  /** Sideline referee — follows the ball, tips, and whistles. */
  ref: RefState;
};

const W = 50;
const H = 94;
/** Legacy pan clamps (court units) for the 3D sideline camera. */
const VIEW_W = 50;
/**
 * Along-court follow window. Smaller = camera tracks deeper into either end.
 */
const VIEW_H = 52;
const PLAYER_R = 2.55;
const PLAYER_GAP = 0.85;
/** Court-unit radius — hand-sized next to chibi sprites. */
const BALL_R = 2.25;
/** Dribble cycle divisor — higher = longer time on each bounce (~1.0s). */
const DRIBBLE_PERIOD = 320;
const QUARTER_SEC = 60;
const SHOT_CLOCK_SEC = 24;
const REG_QUARTERS = 4;
const SLOTS: CourtPos[] = ["PG", "SG", "SF", "PF", "C"];
const MIN_SEPARATION = PLAYER_R * 2 + PLAYER_GAP;
/** Settle window after a fresh possession before CPU can shoot. */
const POSSESSION_SETTLE_MS = 1100;
/** Extra settle after the CPU catches an inbound — no instant rim runs. */
const OPP_INBOUND_SETTLE_MS = 2400;
/** Beyond this rim distance the CPU never shoots (logo heaves). */
const CPU_MAX_SHOT_DIST = 26;
/** Half-court line — used for bring-up / frontcourt gates. */
const HALF = H / 2;
/** Drawn / legal three-point arc radius from the rim. */
const THREE_POINT_R = 22;
/** Release distance at or beyond this counts as a three. */
const THREE_POINT_DIST = 21.2;

/** Multiline phrases (\n) so long calls stay on-screen. */
const THREE_CALLOUTS = [
  "MONEY!",
  "THREE\nBALL!",
  "FROM\nDOWNTOWN!",
  "SPLASH!",
  "BANG!",
  "DRAIN\nIT!",
  "IT'S\nGOOD!",
  "FROM\nDEEP!",
  "NOTHING\nBUT NET!",
  "BOMBS\nAWAY!",
];

/** Block-only — never use on steals. */
const BLOCK_CALLOUTS = [
  "REJECTED!",
  "SENT\nBACK!",
  "SWATTED!",
  "STUFFED!",
  "DENIED!",
  "DEFLECTED!",
  "NOPE!",
  "GOT\nEM!",
];

/** Steal-only — never use REJECTED / block swats. */
const STEAL_CALLOUTS = [
  "PICKED\nOFF!",
  "STRIPPED!",
  "TAKEAWAY!",
  "PICKED!",
  "DEFLECTED!",
  "GOT\nEM!",
  "NOPE!",
  "STOLEN!",
];

let threeCalloutCursor = 0;
let blockCalloutCursor = 0;
let stealCalloutCursor = 0;

function nextThreeCallout(): string {
  const text = THREE_CALLOUTS[threeCalloutCursor % THREE_CALLOUTS.length]!;
  threeCalloutCursor += 1 + Math.floor(Math.random() * 2);
  return text;
}

function nextBlockCallout(): string {
  const text = BLOCK_CALLOUTS[blockCalloutCursor % BLOCK_CALLOUTS.length]!;
  blockCalloutCursor += 1 + Math.floor(Math.random() * 2);
  return text;
}

function nextStealCallout(): string {
  const text = STEAL_CALLOUTS[stealCalloutCursor % STEAL_CALLOUTS.length]!;
  stealCalloutCursor += 1 + Math.floor(Math.random() * 2);
  return text;
}

function triggerCallout(
  state: GameState,
  text: string,
  now: number,
  ms = 1600,
  color = "#ffffff",
) {
  state.callout = { text, startedAt: now, until: now + ms, color };
}

function triggerDefenseCallout(
  state: GameState,
  now: number,
  kind: "steal" | "block",
) {
  const text = kind === "block" ? nextBlockCallout() : nextStealCallout();
  triggerCallout(state, text, now, 1400);
}

function markPossession(state: GameState, now: number, settleMs = POSSESSION_SETTLE_MS) {
  state.possessionReadyAt = now + settleMs;
  clearOffenseIntents(state);
}

function clearOffenseIntents(state: GameState) {
  for (const a of state.actors) {
    a.offenseRole = "none";
    a.offenseUntil = 0;
  }
}

function setOffenseIntent(
  a: Actor,
  role: OffenseRole,
  x: number,
  y: number,
  now: number,
  holdMs: number,
) {
  a.offenseRole = role;
  a.offenseTx = clamp(x, 4, W - 4);
  a.offenseTy = clamp(y, 4, H - 4);
  a.offenseUntil = now + holdMs;
}

function teamOffenseRoles(state: GameState, side: Side) {
  const mates = state.actors.filter((p) => p.side === side);
  return {
    mates,
    screener: mates.find((p) => p.offenseRole === "screen") ?? null,
    cutter: mates.find((p) => p.offenseRole === "cut") ?? null,
    roller: mates.find((p) => p.offenseRole === "roll") ?? null,
  };
}

function isThreePointer(distance: number): boolean {
  return distance >= THREE_POINT_DIST;
}

function formatClock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds - 1e-6));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function resetShotClock(state: GameState) {
  state.shotClock = SHOT_CLOCK_SEC;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function dist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by);
}

function formatOffsets(
  slots: CourtPos[],
  side: Side,
): Partial<Record<CourtPos, [number, number]>> {
  const n = slots.length;
  const baseY = side === "you" ? 68 : 26;
  const depthStep = side === "you" ? 5.5 : -5.5;
  const out: Partial<Record<CourtPos, [number, number]>> = {};
  if (n === 1) {
    out[slots[0]!] = [25, baseY];
    return out;
  }
  if (n === 2) {
    out[slots[0]!] = [18, baseY];
    out[slots[1]!] = [32, baseY + depthStep * 0.35];
    return out;
  }
  if (n === 3) {
    out[slots[0]!] = [25, baseY];
    out[slots[1]!] = [12, baseY + depthStep * 0.55];
    out[slots[2]!] = [38, baseY + depthStep * 0.55];
    return out;
  }
  if (n === 4) {
    out[slots[0]!] = [20, baseY];
    out[slots[1]!] = [30, baseY];
    out[slots[2]!] = [12, baseY + depthStep];
    out[slots[3]!] = [38, baseY + depthStep];
    return out;
  }
  // 5v5
  out.PG = [25, baseY];
  out.SG = [11, baseY + depthStep * 0.45];
  out.SF = [39, baseY + depthStep * 0.45];
  out.PF = [16, baseY + depthStep * 1.35];
  out.C = [34, baseY + depthStep * 1.45];
  return out;
}

function makeActors(you: CourtSquad, opp: CourtSquad): Actor[] {
  const slots = you.slots.length ? you.slots : SLOTS;
  const youOffsets = formatOffsets(slots, "you");
  const oppOffsets = formatOffsets(slots, "opp");

  const out: Actor[] = [];
  for (const slot of slots) {
    const yp = you.lineup[slot];
    const op = opp.lineup[slot];
    if (!yp || !op) continue;
    const [yx, yy] = youOffsets[slot] ?? [25, 66];
    const [ox, oy] = oppOffsets[slot] ?? [25, 28];
    const youDna = faceDnaFromName(yp.playerName);
    const oppDna = faceDnaFromName(op.playerName);
    out.push({
      id: `you-${slot}`,
      side: "you",
      slot,
      name: yp.playerName,
      lastName: lastNameOf(yp.playerName),
      dna: youDna,
      x: yx,
      y: yy,
      vx: 0,
      vy: 0,
      faceX: 0,
      faceY: -1,
      shooting: shootingRating(yp),
      finishing: finishingRating(yp),
      speed: speedRating(yp),
      defense: defenseRating(yp),
      pass: passRating(yp),
      handling: handlingRating(yp),
      faceLive: { ...restingFaceLive(youDna.expression) },
      offenseRole: "none",
      offenseUntil: 0,
      offenseTx: yx,
      offenseTy: yy,
    });
    out.push({
      id: `opp-${slot}`,
      side: "opp",
      slot,
      name: op.playerName,
      lastName: lastNameOf(op.playerName),
      dna: oppDna,
      x: ox,
      y: oy,
      vx: 0,
      vy: 0,
      faceX: 0,
      faceY: 1,
      shooting: shootingRating(op),
      finishing: finishingRating(op),
      speed: speedRating(op),
      defense: defenseRating(op),
      pass: passRating(op),
      handling: handlingRating(op),
      faceLive: { ...restingFaceLive(oppDna.expression) },
      offenseRole: "none",
      offenseUntil: 0,
      offenseTx: ox,
      offenseTy: oy,
    });
  }
  return out;
}

/** ~0.60 (slow big) → ~1.35 (elite guard). */
function speedFactor(a: Actor): number {
  return 0.6 + (a.speed / 99) * 0.75;
}

function maxSpeedFor(a: Actor): number {
  return 7.8 + (a.speed / 99) * 14.2;
}

function clampActorSpeed(a: Actor) {
  const max = maxSpeedFor(a);
  const m = Math.hypot(a.vx, a.vy);
  if (m > max) {
    a.vx = (a.vx / m) * max;
    a.vy = (a.vy / m) * max;
  }
}

/** Pick a face target from live play, then ease toward it (no hard snaps). */
function updateActorFaceLive(state: GameState, a: Actor, dt: number, now: number) {
  const rest = restingFaceLive(a.dna.expression);
  const target: FaceLive = { ...rest };
  const speed = Math.hypot(a.vx, a.vy);
  const attackY = a.side === "you" ? 4 : H - 4;
  const rimDist = dist(a.x, a.y, 25, attackY);
  // Positive when sprinting toward the hoop they attack.
  const towardRim = a.side === "you" ? -a.vy : a.vy;
  const cutting = speed > 5.5 && towardRim > 2.8 && rimDist < 42;
  const hasBall = state.ball.ownerId === a.id && !state.ball.loose && !state.ball.inAir;
  const shooting =
    (state.meter.active && state.ball.ownerId === a.id) ||
    (state.ball.inAir && state.ball.shooterId === a.id) ||
    (now < state.meter.holdUntil && state.ball.shooterId === a.id);
  const crashing =
    state.ball.loose ||
    (state.ball.inAir && dist(a.x, a.y, state.ball.x, state.ball.y) < 8);
  const onDefense =
    Boolean(state.ball.ownerId) &&
    !state.ball.ownerId!.startsWith(a.side) &&
    !state.ball.loose;
  const guardingClose =
    onDefense &&
    state.ball.ownerId != null &&
    dist(
      a.x,
      a.y,
      state.actors.find((o) => o.id === state.ball.ownerId)?.x ?? a.x,
      state.actors.find((o) => o.id === state.ball.ownerId)?.y ?? a.y,
    ) < 5;

  if (shooting) {
    target.open = 0.08;
    target.smile = 0.05;
    target.brow = -0.85;
    target.intense = 1;
  } else if (cutting) {
    // Effort yell — open enough to read, not a cartoon gape.
    target.open = 0.55;
    target.smile = 0.18;
    target.brow = 0.55;
    target.intense = 0.4;
  } else if (crashing) {
    target.open = 0.42;
    target.smile = 0.12;
    target.brow = 0.35;
    target.intense = 0.55;
  } else if (hasBall && speed > 4) {
    target.open = 0.18;
    target.smile = 0.1;
    target.brow = -0.45;
    target.intense = 0.75;
  } else if (hasBall) {
    target.open = 0.08;
    target.smile = 0.18;
    target.brow = -0.25;
    target.intense = 0.45;
  } else if (guardingClose) {
    target.open = 0.04;
    target.smile = 0.04;
    target.brow = -0.7;
    target.intense = 0.9;
  } else if (speed > 3.5) {
    target.open = 0.22;
    target.smile = 0.14;
    target.brow = 0.15;
    target.intense = 0.28;
  }
  // Slightly faster open/close so cuts read immediately; brows ease a touch slower.
  lerpFaceLive(a.faceLive, target, dt, shooting || cutting ? 11 : 7.5);
}

/** Keep facing from movement so the dribble stays out front. */
function updateFacing(a: Actor) {
  const mag = Math.hypot(a.vx, a.vy);
  if (mag > 1.2) {
    a.faceX = a.vx / mag;
    a.faceY = a.vy / mag;
  }
}

/** Ball sits in front of the handler along their facing (not in the chest). */
/** 0 at the floor, 1 at the top of the dribble. Dwells near the floor a beat. */
function dribbleLift(now: number) {
  const s = Math.abs(Math.sin(now / DRIBBLE_PERIOD));
  // Soft floor dwell, then a punchy rise (more time "on the ground").
  if (s < 0.22) return s * 0.35;
  return 0.077 + ((s - 0.22) / 0.78) * 0.923;
}

/** World height of a possessed ball (court units). */
function dribbleBallHeight(now: number) {
  const lift = dribbleLift(now);
  // Floor slap → hip/hand height (side dribble, not chest).
  return 0.1 + lift * 1.35;
}

/**
 * Dribble hand follows *screen* left/right (sprites stay upright).
 * Move mapping: screen +x → court −y, screen +y → court −x.
 */
function dribbleHandFor(owner: Actor, prev: -1 | 1): -1 | 1 {
  const screenRight = -owner.faceY;
  const screenUp = owner.faceX;
  if (Math.abs(screenRight) >= Math.abs(screenUp) * 0.85) {
    if (screenRight >= 0.1) return 1;
    if (screenRight <= -0.1) return -1;
  } else {
    if (screenUp >= 0.1) return 1;
    if (screenUp <= -0.1) return -1;
  }
  return prev;
}

function placeDribbleBall(state: GameState, owner: Actor, now: number) {
  updateFacing(owner);
  const lift = dribbleLift(now);
  const forward = 0.4 + lift * 0.3;
  const lateral = 1.7;
  const handSide = dribbleHandFor(owner, state.ball.dribbleHand);
  state.ball.dribbleHand = handSide;

  // Screen-right of an upright sprite ≈ −alongY; keep a touch of forward lean.
  state.ball.x = clamp(owner.x + owner.faceX * forward, 1.5, W - 1.5);
  state.ball.y = clamp(
    owner.y + owner.faceY * forward - handSide * lateral,
    1.5,
    H - 1.5,
  );
}

/** Parabolic shot height: release → peak → rim (not a flat skate across the floor). */
function shotBallHeight(state: BallState): number {
  const basketY = state.targetBasket === "opp" ? 4 : H - 4;
  const release = Math.max(6, state.releaseDistance ?? 20);
  const left = dist(state.x, state.y, 25, basketY);
  const u = clamp(1 - left / release, 0, 1);
  // Peak above the rim mid-flight so the arc reads clearly.
  const peak = RIM_H + 3.8 + Math.min(4, release * 0.08);
  // Quadratic Bezier: release → peak → rim.
  const h =
    (1 - u) * (1 - u) * SHOT_RELEASE_H +
    2 * (1 - u) * u * peak +
    u * u * RIM_H;
  return h;
}

/**
 * Start a baseline inbound for `receiving`.
 * `atTop` = inbound from behind the top baseline (opp hoop end).
 */
function startInbound(
  state: GameState,
  receiving: Side,
  atTop: boolean,
  now: number,
  message: string,
  opts?: { slowMoMs?: number; scorePulse?: boolean; lastScorer?: Side | null },
) {
  // Stand behind the line — outside the court — like a real inbound.
  const baselineY = atTop ? -1.6 : H + 1.6;
  const floorY = atTop ? 16 : H - 16;

  for (const a of state.actors) {
    a.vx *= 0.35;
    a.vy *= 0.35;
  }

  const team = state.actors.filter((a) => a.side === receiving);
  const human =
    receiving === "you"
      ? (state.actors.find((a) => a.id === state.controlId) ?? null)
      : null;

  // Prefer human as the in-bounds receiver so they control after the catch.
  let inbounder = [...team].sort(
    (a, b) =>
      dist(a.x, a.y, 25, baselineY) - dist(b.x, b.y, 25, baselineY),
  )[0]!;
  let to: Actor;
  if (human && team.length > 1) {
    to = human;
    const others = team.filter((a) => a.id !== human.id);
    inbounder = [...others].sort(
      (a, b) =>
        dist(a.x, a.y, 25, baselineY) - dist(b.x, b.y, 25, baselineY),
    )[0]!;
  } else if (receiving === "opp") {
    to =
      team.find((a) => a.slot === "PG" && a.id !== inbounder.id) ??
      team.find((a) => a.id !== inbounder.id) ??
      inbounder;
    if (to.id === inbounder.id && team.length > 1) {
      to = team.find((a) => a.id !== inbounder.id)!;
    }
  } else {
    to = human ?? inbounder;
    if (to.id === inbounder.id && team.length > 1) {
      to = team.find((a) => a.id !== inbounder.id)!;
    }
  }

  state.ball = {
    x: inbounder.x,
    y: inbounder.y,
    vx: 0,
    vy: 0,
    ownerId: inbounder.id,
    inAir: false,
    loose: false,
    shooterId: null,
    targetBasket: null,
    timing: null,
    releaseContest: null,
    releaseDistance: null,
    releaseGreenWidth: null,
    dribbleHand: 1,
  };
  state.meter = {
    active: false,
    t: 0,
    dir: 1,
    startedAt: 0,
    holdUntil: 0,
    greenWidth: 0.14,
  };
  state.campTimer = 0;
  resetShotClock(state);
  if (opts?.slowMoMs) beginSlowMo(state, now, opts.slowMoMs);
  // 1v1: nobody to pass to — step in-bounds with the ball after a short hold.
  const solo = to.id === inbounder.id;
  state.inbound = {
    fromId: inbounder.id,
    toId: to.id,
    receiving,
    atTop,
    baselineY: solo ? (atTop ? 6 : H - 6) : baselineY,
    floorY: solo ? (atTop ? 10 : H - 10) : floorY,
    releaseAt: null,
    catchAt: null,
    userConfirmed: receiving !== "you" || solo,
    startedAt: now,
  };
  // Prompt overwrites after the score callout once inbound starts moving.
  state.message = message;
  state.messageUntil = now + 2000;
  if (opts?.scorePulse) state.scorePulseUntil = now + 900;
  if (opts?.lastScorer !== undefined) state.lastScorer = opts.lastScorer;
}

function resetAfterScore(
  state: GameState,
  scorer: Side,
  opts?: { points?: number; three?: boolean },
) {
  const points = opts?.points ?? 2;
  const three = opts?.three ?? false;
  const receiving: Side = scorer === "you" ? "opp" : "you";
  const now = performance.now();
  // Inbound from the baseline of the hoop that was just scored on.
  startInbound(
    state,
    receiving,
    scorer === "you",
    now,
    three
      ? scorer === "you"
        ? "THREE!"
        : "THEY HIT A THREE! · Your ball"
      : scorer === "you"
        ? "Swish!"
        : "THEY SCORE! · Your ball",
    { slowMoMs: three ? 1100 : 850, scorePulse: true, lastScorer: scorer },
  );
  if (three) {
    state.scorePulseUntil = now + 1400;
    triggerCallout(state, nextThreeCallout(), now, 1700);
  }
  const hoopY = scorer === "you" ? 4 : H - 4;
  burstFx(state, 25, hoopY, scorer === "you" ? "#fb923c" : "#60a5fa", three ? 28 : 18);
  burstText(
    state,
    25,
    hoopY + (scorer === "you" ? 6 : -6),
    `+${points}`,
    scorer === "you" ? "#fb923c" : "#93c5fd",
  );
}

/** Shot-clock violation — other team inbounds from the offensive baseline. */
function shotClockViolation(state: GameState, violator: Side, now: number) {
  const receiving: Side = violator === "you" ? "opp" : "you";
  // Violator was attacking this end — inbound there for the defense.
  startInbound(
    state,
    receiving,
    violator === "you",
    now,
    "Shot clock violation!",
    { slowMoMs: 500 },
  );
  const hoopY = violator === "you" ? 4 : H - 4;
  burstFx(state, 25, hoopY, "#9ca3af", 12);
  blowWhistle(state, now, 1100);
  // Same huge arcade callout as steals/blocks — red, not a paint sticker.
  triggerCallout(state, "SHOT CLOCK\nVIOLATION!", now, 1600, "#f87171");
}

/** Spots players run toward during the post-score inbound (no teleports). */
function inboundRunTarget(
  a: Actor,
  ib: InboundState,
): { x: number; y: number } {
  const lane = slotLaneX(a.slot);
  if (a.id === ib.fromId) {
    // Out of bounds, centered on the baseline behind the line.
    return { x: clamp(25 + (lane - 25) * 0.12, 14, W - 14), y: ib.baselineY };
  }
  if (a.id === ib.toId) {
    return {
      x: clamp(lane * 0.55 + 25 * 0.45, 10, W - 10),
      y: ib.floorY,
    };
  }
  if (a.side === ib.receiving) {
    return {
      x: clamp(lane, 8, W - 8),
      y: clamp(
        ib.floorY +
          (a.slot === "C" || a.slot === "PF" ? (ib.atTop ? 4 : -4) : 2),
        6,
        H - 6,
      ),
    };
  }
  // Scoring team sprints back into a half-court set on their rim.
  const deep =
    a.slot === "C" || a.slot === "PF"
      ? 0
      : a.slot === "SF"
        ? 1
        : 2;
  const retreatY =
    a.side === "you"
      ? 76 - deep * 5
      : 18 + deep * 5;
  const shadeX = clamp(lane * 0.75 + 25 * 0.25, 7, W - 7);
  return { x: shadeX, y: clamp(retreatY, 6, H - 6) };
}

/** Half-court drop spots while the ball is still being brought up. */
function halfCourtDropSpot(a: Actor, assignment: Actor): { x: number; y: number } {
  const deep =
    a.slot === "C" || a.slot === "PF" ? 10 : a.slot === "SF" ? 6 : 3;
  const dropY =
    a.side === "you"
      ? HALF + 4 + deep
      : HALF - 4 - deep;
  const lane = slotLaneX(a.slot);
  // Stay in your lane; soft shade toward your man without chasing into the backcourt.
  const x = clamp(lane * 0.7 + assignment.x * 0.3, 6, W - 6);
  return { x, y: clamp(dropY, 8, H - 8) };
}

function ballInDefensiveHalf(defenderSide: Side, ballOwner: Actor): boolean {
  return defenderSide === "you"
    ? ballOwner.y > HALF - 1
    : ballOwner.y < HALF + 1;
}

function manInDefensiveHalf(defenderSide: Side, man: Actor): boolean {
  return defenderSide === "you" ? man.y > HALF - 5 : man.y < HALF + 5;
}

function burstFx(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const speed = 8 + Math.random() * 14;
    state.fx.push({
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
      color,
      size: 0.35 + Math.random() * 0.45,
    });
  }
}

function burstText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
) {
  state.fx.push({
    x,
    y,
    vx: 0,
    vy: -6,
    life: 1.1,
    maxLife: 1.1,
    color,
    size: 1.2,
    text,
  });
}

function makeReferee(): RefState {
  const dna = faceDnaFromName("Court Referee");
  return {
    x: REF_SIDELINE_X,
    y: HALF,
    vx: 0,
    vy: 0,
    faceX: 0,
    faceY: -1,
    dna,
    faceLive: { ...restingFaceLive(dna.expression) },
    whistleUntil: 0,
    tossUntil: 0,
  };
}

function createState(
  you: CourtSquad,
  opp: CourtSquad,
  lockSlot: CourtPos,
): GameState {
  const actors = makeActors(you, opp);
  const locked =
    actors.find((a) => a.side === "you" && a.slot === lockSlot) ??
    actors.find((a) => a.side === "you" && a.slot === "PG")!;
  return {
    actors,
    ball: {
      x: locked.x,
      y: locked.y,
      vx: 0,
      vy: 0,
      ownerId: locked.id,
      inAir: false,
      loose: false,
      shooterId: null,
      targetBasket: null,
      timing: null,
      releaseContest: null,
      releaseDistance: null,
      releaseGreenWidth: null,
      dribbleHand: 1,
    },
    youScore: 0,
    oppScore: 0,
    controlId: locked.id,
    message: "",
    messageUntil: 0,
    over: false,
    winner: null,
    meter: {
      active: false,
      t: 0,
      dir: 1,
      startedAt: 0,
      holdUntil: 0,
      greenWidth: 0.14,
    },
    camX: 25,
    camY: H / 2,
    fx: [],
    scorePulseUntil: 0,
    lastScorer: null,
    campTimer: 0,
    inbound: null,
    slowMoUntil: 0,
    quarter: 1,
    quarterClock: QUARTER_SEC,
    shotClock: SHOT_CLOCK_SEC,
    quarterBreakUntil: 0,
    possessionReadyAt: performance.now() + POSSESSION_SETTLE_MS,
    callout: null,
    tipOff: null,
    ref: makeReferee(),
  };
}

function blowWhistle(state: GameState, now: number, ms = 900) {
  state.ref.whistleUntil = Math.max(state.ref.whistleUntil, now + ms);
}

/**
 * Place jumpers left/right on the horizontal court.
 * Screen left/right maps to along-Y (higher Y = screen left), lane-X is up/down.
 */
function startTipOffContest(state: GameState, now: number) {
  const youJumper =
    state.actors.find((a) => a.id === state.controlId) ??
    state.actors.find((a) => a.side === "you")!;
  const oppJumper =
    state.actors.find(
      (a) => a.side === "opp" && a.slot === youJumper.slot,
    ) ?? state.actors.find((a) => a.side === "opp")!;

  for (const a of state.actors) {
    a.vx = 0;
    a.vy = 0;
    const lane = slotLaneX(a.slot);
    if (a.id === youJumper.id) {
      // User on the LEFT of the horizontal court.
      a.x = 25;
      a.y = HALF + 3.6;
      a.faceX = 0;
      a.faceY = -1;
    } else if (a.id === oppJumper.id) {
      // CPU on the RIGHT.
      a.x = 25;
      a.y = HALF - 3.6;
      a.faceX = 0;
      a.faceY = 1;
    } else if (a.side === "you") {
      a.x = clamp(8 + (lane / W) * 12, 8, 18);
      a.y = HALF + 12 + (a.slot === "C" || a.slot === "PF" ? 2 : 0);
      a.faceX = 0;
      a.faceY = -1;
    } else {
      a.x = clamp(8 + (lane / W) * 12, 8, 18);
      a.y = HALF - 12 - (a.slot === "C" || a.slot === "PF" ? 2 : 0);
      a.faceX = 0;
      a.faceY = 1;
    }
  }

  // Ref waits on the near sideline (bottom of screen), not in the tip circle.
  state.ref.x = REF_SIDELINE_X;
  state.ref.y = HALF;
  state.ref.vx = 0;
  state.ref.vy = 0;
  state.ref.faceX = 1;
  state.ref.faceY = 0;
  state.ref.tossUntil = 0;
  state.ref.whistleUntil = 0;

  state.ball = {
    x: 25,
    y: HALF,
    vx: 0,
    vy: 0,
    ownerId: null,
    inAir: false,
    loose: false,
    shooterId: null,
    targetBasket: null,
    timing: null,
    releaseContest: null,
    releaseDistance: null,
    releaseGreenWidth: null,
    dribbleHand: 1,
  };

  state.tipOff = {
    phase: "howto",
    youId: youJumper.id,
    oppId: oppJumper.id,
    balance: 0.5,
    cpuNextClickAt: now + 2800,
    howtoUntil: now + 2400,
    winnerId: null,
    tossStartedAt: 0,
    grabAt: 0,
  };
  state.message = "";
  state.messageUntil = 0;
  state.camX = 25;
  state.camY = HALF;
}

function registerTipOffClick(state: GameState, now: number, who: "you" | "cpu") {
  const tip = state.tipOff;
  if (!tip || tip.phase !== "mash") return;
  const step = who === "you" ? 0.055 : 0.045;
  if (who === "you") tip.balance = Math.min(1, tip.balance + step);
  else tip.balance = Math.max(0, tip.balance - step);

  if (tip.balance >= 0.98 || tip.balance <= 0.02) {
    tip.winnerId = tip.balance >= 0.5 ? tip.youId : tip.oppId;
    tip.phase = "walk";
    tip.tossStartedAt = now;
    // Ref starts the walk from the bottom sideline toward the circle.
    state.ref.x = REF_SIDELINE_X;
    state.ref.y = HALF;
    state.ref.faceX = 1;
    state.ref.faceY = 0;
    state.ball.ownerId = null;
    state.ball.inAir = false;
    state.ball.x = state.ref.x + 1.2;
    state.ball.y = state.ref.y;
    const winnerName =
      state.actors.find((a) => a.id === tip.winnerId)?.lastName ?? "Jump";
    state.message = `${winnerName} wins the tip!`;
    state.messageUntil = now + 1600;
    burstFx(state, 25, HALF, "#fbbf24", 14);
  }
}

function stepTipOff(
  state: GameState,
  dt: number,
  now: number,
  mashClicks: number,
) {
  const tip = state.tipOff;
  if (!tip) return;

  state.camX += (25 - state.camX) * Math.min(1, 5 * dt);
  state.camY += (HALF - state.camY) * Math.min(1, 5 * dt);

  if (tip.phase === "howto") {
    // Ball stays with the ref on the sideline during the howto beat.
    state.ball.x = state.ref.x + 1.1;
    state.ball.y = state.ref.y;
    state.ball.inAir = false;
    state.ball.ownerId = null;
    if (now >= tip.howtoUntil) {
      tip.phase = "mash";
      tip.cpuNextClickAt = now + 300;
      state.message = "MASH IT!";
      state.messageUntil = now + 1200;
    }
    return;
  }

  // Apply queued human mashes (one per Space / tap edge).
  if (tip.phase === "mash") {
    for (let i = 0; i < mashClicks; i++) registerTipOffClick(state, now, "you");
  }

  if (tip.phase === "mash") {
    while (now >= tip.cpuNextClickAt) {
      registerTipOffClick(state, now, "cpu");
      tip.cpuNextClickAt += 300;
      if (tip.phase !== "mash") break;
    }
    // Jumpers ready at left/right — light bob on lane (up/down on screen).
    const youA = state.actors.find((p) => p.id === tip.youId);
    const oppA = state.actors.find((p) => p.id === tip.oppId);
    if (youA) {
      youA.x = 25 + Math.sin(now / 110) * 0.2;
      youA.y = HALF + 3.6;
      youA.faceX = 0;
      youA.faceY = -1;
      youA.vx = 0;
      youA.vy = 0;
    }
    if (oppA) {
      oppA.x = 25 + Math.sin(now / 110 + 1.2) * 0.2;
      oppA.y = HALF - 3.6;
      oppA.faceX = 0;
      oppA.faceY = 1;
      oppA.vx = 0;
      oppA.vy = 0;
    }
    // Ref holds on the bottom sideline; ball tucked with him.
    state.ref.x = REF_SIDELINE_X;
    state.ref.y = HALF;
    state.ball.x = state.ref.x + 1.1;
    state.ball.y = state.ref.y;
    state.ball.inAir = false;
    return;
  }

  if (tip.phase === "walk") {
    // Walk from near sideline up to the tip circle (increasing lane X).
    const targetX = 25;
    const targetY = HALF;
    const dx = targetX - state.ref.x;
    const dy = targetY - state.ref.y;
    const distR = Math.hypot(dx, dy) || 1;
    const walkSpd = 14;
    state.ref.vx = (dx / distR) * walkSpd;
    state.ref.vy = (dy / distR) * walkSpd;
    state.ref.x += state.ref.vx * dt;
    state.ref.y += state.ref.vy * dt;
    state.ref.faceX = dx / distR;
    state.ref.faceY = dy / distR;
    state.ball.x = state.ref.x + 0.8;
    state.ball.y = state.ref.y;
    state.ball.inAir = false;
    if (distR < 1.4) {
      tip.phase = "toss";
      tip.tossStartedAt = now;
      tip.grabAt = now + 1050;
      state.ref.x = 25;
      state.ref.y = HALF;
      state.ref.vx = 0;
      state.ref.vy = 0;
      state.ref.tossUntil = now + 950;
      state.ball.x = 25;
      state.ball.y = HALF;
      state.ball.inAir = true;
      burstFx(state, 25, HALF, "#f8fafc", 10);
    }
    return;
  }

  if (tip.phase === "toss" || tip.phase === "grab") {
    const u = clamp((now - tip.tossStartedAt) / 1050, 0, 1);
    const height = Math.sin(u * Math.PI) * 9.5;
    state.ball.x = 25;
    state.ball.y = HALF;
    state.ball.inAir = true;
    state.ball.vx = 0;
    state.ball.vy = height; // height side-channel for draw

    const winner = state.actors.find((a) => a.id === tip.winnerId);
    if (winner) {
      // Jump toward the ball (lane bob).
      const leap = Math.sin(clamp((u - 0.4) / 0.55, 0, 1) * Math.PI) * 2.4;
      winner.x = 25 + leap * 0.15;
      // Keep left/right station, ease slightly toward center.
      const homeY = winner.id === tip.youId ? HALF + 3.6 : HALF - 3.6;
      winner.y = homeY + (HALF - homeY) * clamp((u - 0.35) * 1.4, 0, 0.55);
      winner.faceX = 0;
      winner.faceY = winner.id === tip.youId ? -1 : 1;
    }

    if (now >= tip.grabAt && tip.phase === "toss") {
      tip.phase = "grab";
    }
    if (now >= tip.grabAt + 220) {
      finishTipOff(state, now);
    }
  }
}

function finishTipOff(state: GameState, now: number) {
  const tip = state.tipOff;
  if (!tip?.winnerId) {
    state.tipOff = null;
    return;
  }
  const winner = state.actors.find((a) => a.id === tip.winnerId);
  if (!winner) {
    state.tipOff = null;
    return;
  }
  state.ball.ownerId = winner.id;
  state.ball.inAir = false;
  state.ball.loose = false;
  state.ball.x = winner.x;
  state.ball.y = winner.y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.tipOff = null;
  resetShotClock(state);
  markPossession(state, now, 1600);
  state.message =
    winner.id === state.controlId ? "You won the tip!" : "They won the tip!";
  state.messageUntil = now + 1400;
  burstFx(state, winner.x, winner.y, winner.side === "you" ? "#fb923c" : "#60a5fa", 16);
}

/**
 * Ref runs side-to-side along the near sideline (bottom of the horizontal view).
 * Lane-X stays fixed; along-Y tracks the ball.
 */
function stepReferee(state: GameState, dt: number, now: number) {
  const r = state.ref;
  if (state.tipOff) {
    // Walk / toss motion is driven in stepTipOff.
    if (state.tipOff.phase === "howto" || state.tipOff.phase === "mash") {
      r.x += (REF_SIDELINE_X - r.x) * Math.min(1, 5 * dt);
      r.y += (HALF - r.y) * Math.min(1, 5 * dt);
      r.vx = 0;
      r.vy = 0;
      r.faceX = 1;
      r.faceY = 0;
    }
    const rest = restingFaceLive(r.dna.expression);
    if (now < r.tossUntil) {
      r.faceLive.open = Math.max(r.faceLive.open, 0.45);
      r.faceLive.intense = 0.5;
    } else {
      lerpFaceLive(r.faceLive, rest, dt, 6);
    }
    return;
  }
  // Bottom sideline: fixed near-lane X, chase ball along the court (Y).
  const targetX = REF_SIDELINE_X;
  const targetY = clamp(state.ball.y, 8, H - 8);
  const dx = targetX - r.x;
  const dy = targetY - r.y;
  r.vx += dx * 10 * dt;
  r.vy += dy * 11 * dt;
  r.vx *= 0.84;
  r.vy *= 0.84;
  const spd = Math.hypot(r.vx, r.vy);
  if (spd > 13) {
    r.vx = (r.vx / spd) * 13;
    r.vy = (r.vy / spd) * 13;
  }
  r.x = clamp(r.x + r.vx * dt, 2.2, 6.5);
  r.y = clamp(r.y + r.vy * dt, 6, H - 6);
  if (Math.abs(r.vy) > 1.2) {
    r.faceX = 0;
    r.faceY = Math.sign(r.vy) || -1;
  } else {
    r.faceX = 1;
    r.faceY = 0;
  }
  const rest = restingFaceLive(r.dna.expression);
  if (now < r.whistleUntil) {
    r.faceLive.open = Math.max(r.faceLive.open, 0.75);
    r.faceLive.intense = Math.max(r.faceLive.intense, 0.95);
    r.faceLive.brow = -0.6;
  } else if (now < r.tossUntil) {
    r.faceLive.open = Math.max(r.faceLive.open, 0.45);
    r.faceLive.intense = 0.5;
  } else {
    lerpFaceLive(r.faceLive, rest, dt, 6);
  }
}

function beginSlowMo(state: GameState, now: number, ms: number) {
  state.slowMoUntil = Math.max(state.slowMoUntil, now + ms);
}

function endGame(state: GameState, now: number) {
  state.over = true;
  state.meter.active = false;
  if (state.youScore === state.oppScore) {
    state.winner = null;
    state.message = "Tie game!";
  } else {
    state.winner = state.youScore > state.oppScore ? "you" : "opp";
    state.message = state.winner === "you" ? "You win!" : "They win!";
  }
  state.messageUntil = now + 999999;
}

function possessionSide(state: GameState): Side | null {
  if (state.ball.ownerId?.startsWith("you")) return "you";
  if (state.ball.ownerId?.startsWith("opp")) return "opp";
  if (state.inbound) {
    const from = state.actors.find((a) => a.id === state.inbound!.fromId);
    return from?.side ?? null;
  }
  return null;
}

function tickClocks(state: GameState, clockDt: number, now: number) {
  if (state.over) return;
  if (now < state.quarterBreakUntil) return;

  state.quarterClock = Math.max(0, state.quarterClock - clockDt);

  // Shot clock only while a team has the ball or is inbound (freeze on loose / flight).
  const shotTicking = Boolean(state.ball.ownerId) || Boolean(state.inbound);
  if (shotTicking) {
    state.shotClock = Math.max(0, state.shotClock - clockDt);
  }

  if (state.shotClock <= 0 && shotTicking) {
    const side = possessionSide(state);
    if (side) {
      shotClockViolation(state, side, now);
    }
  }

  if (state.quarterClock <= 0) {
    if (state.quarter < REG_QUARTERS) {
      state.quarter += 1;
      state.quarterClock = QUARTER_SEC;
      state.quarterBreakUntil = now + 1800;
      resetShotClock(state);
      state.meter.active = false;
      state.message = `End of Q${state.quarter - 1} · Q${state.quarter}`;
      state.messageUntil = now + 1800;
    } else if (state.quarter === REG_QUARTERS) {
      if (state.youScore === state.oppScore) {
        state.quarter = 5;
        state.quarterClock = QUARTER_SEC;
        state.quarterBreakUntil = now + 1800;
        resetShotClock(state);
        state.message = "Overtime!";
        state.messageUntil = now + 1800;
      } else {
        endGame(state, now);
      }
    } else {
      endGame(state, now);
    }
  }
}

export function CourtCallGame({
  you,
  opp,
  lockSlot,
  onExit,
}: {
  you: CourtSquad;
  opp: CourtSquad;
  lockSlot: CourtPos;
  onExit: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<GameState | null>(null);
  const moveRef = useRef({ x: 0, y: 0 });
  const stickRef = useRef({ active: false, nx: 0, ny: 0 });
  const keysRef = useRef(new Set<string>());
  const actionQueue = useRef<
    Array<"shoot" | "pass" | "steal" | "block" | "rebound" | "contest">
  >([]);
  const difficultyRef = useRef<CourtDifficulty>("normal");
  const [difficulty, setDifficulty] = useState<CourtDifficulty>("normal");
  const [hud, setHud] = useState({
    you: 0,
    opp: 0,
    msg: "",
    over: false,
    meter: null as null | { t: number; green: number; frozen: boolean },
    slowMo: false,
    quarter: 1,
    quarterClock: QUARTER_SEC,
    shotClock: SHOT_CLOCK_SEC,
    /** Human inbound confirm prompt while offense owns the baseline. */
    inboundPrompt: null as null | "inbound" | "receive",
  });
  const [isTouch, setIsTouch] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [intro, setIntro] = useState(true);
  const introRef = useRef(true);
  const [tipOffHud, setTipOffHud] = useState<null | {
    balance: number;
    phase: TipOffState["phase"];
  }>(null);
  const tipMashQueue = useRef(0);
  const infoTitleId = useId();

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  useEffect(() => {
    // Joystick pad only for real touch / stylus — desktop always keeps key hints.
    const coarseMq = window.matchMedia("(pointer: coarse)");
    const sync = () => setIsTouch(coarseMq.matches);
    sync();
    coarseMq.addEventListener("change", sync);
    return () => coarseMq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setIntro(true);
    introRef.current = true;
    setTipOffHud(null);
    tipMashQueue.current = 0;
    const state = createState(you, opp, lockSlot);
    stateRef.current = state;
    setHud({
      you: 0,
      opp: 0,
      msg: "",
      over: false,
      meter: null,
      slowMo: false,
      quarter: 1,
      quarterClock: QUARTER_SEC,
      shotClock: SHOT_CLOCK_SEC,
      inboundPrompt: null,
    });
  }, [you, opp, lockSlot]);

  function beginTipOff() {
    introRef.current = false;
    setIntro(false);
    const state = stateRef.current;
    if (!state) return;
    const now = performance.now();
    tipMashQueue.current = 0;
    startTipOffContest(state, now);
    setTipOffHud({
      balance: 0.5,
      phase: "howto",
    });
  }

  function queueTipMash() {
    const state = stateRef.current;
    if (!state?.tipOff || state.tipOff.phase !== "mash") return;
    tipMashQueue.current += 1;
  }

  function queueAction(
    a: "shoot" | "pass" | "steal" | "block" | "rebound" | "contest",
  ) {
    actionQueue.current.push(a);
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (
        ["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "w", "a", "s", "d"].includes(
          k,
        ) ||
        e.code === "Space"
      ) {
        e.preventDefault();
      }
      keysRef.current.add(k);
      if (e.code === "Space") keysRef.current.add(" ");
      if (k === " " || e.code === "Space") {
        if (stateRef.current?.tipOff?.phase === "mash") queueTipMash();
        else queueAction("shoot");
      }
      if (k === "k" || k === "e") queueAction("pass");
      // F / G both do context steal-or-block.
      if (k === "g" || k === "f") queueAction("contest");
      if (k === "h") queueAction("rebound");
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
      if (e.code === "Space") keysRef.current.delete(" ");
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useEffect(() => {
    if (!infoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInfoOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [infoOpen]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const rawDt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const state = stateRef.current;
      const canvas = canvasRef.current;
      if (!state || !canvas) {
        raf = requestAnimationFrame(tick);
        return;
      }

      const slowMo = now < state.slowMoUntil;
      // Mild slow-mo — enough to read the result, not a crawl.
      const dt = rawDt * (slowMo ? 0.58 : 1);

      // Screen-space stick: +x = right on screen, +y = down on screen.
      let sx = 0;
      let sy = 0;
      const keys = keysRef.current;
      if (keys.has("arrowleft") || keys.has("a")) sx -= 1;
      if (keys.has("arrowright") || keys.has("d")) sx += 1;
      if (keys.has("arrowup") || keys.has("w")) sy -= 1;
      if (keys.has("arrowdown") || keys.has("s")) sy += 1;
      if (stickRef.current.active) {
        sx = stickRef.current.nx;
        sy = stickRef.current.ny;
      }
      const mag = Math.hypot(sx, sy);
      if (mag > 1) {
        sx /= mag;
        sy /= mag;
      }
      // Sideline 3D camera: right on screen ≈ toward your hoop (−alongY),
      // up on screen ≈ toward the far sideline (+laneX).
      moveRef.current = { x: -sy, y: -sx };

      const tuning = difficultyTuning(difficultyRef.current);
      if (!introRef.current && !state.over && state.tipOff) {
        const mash = tipMashQueue.current;
        tipMashQueue.current = 0;
        stepTipOff(state, dt, now, mash);
        actionQueue.current = [];
      } else if (!introRef.current && !state.over) {
        tickClocks(state, rawDt, now);
        if (now >= state.quarterBreakUntil) {
          stepGame(state, dt, now, moveRef.current, actionQueue.current, tuning);
        }
        stepReferee(state, dt, now);
        actionQueue.current = [];
      } else {
        actionQueue.current = [];
        tipMashQueue.current = 0;
      }

      if (introRef.current) {
        // Keep the court alive during jumbotron: idle sway + sparkles.
        for (const a of state.actors) {
          a.x += Math.sin(now / 420 + a.x) * 0.004;
          a.y += Math.cos(now / 500 + a.y) * 0.004;
        }
        separateActors(state.actors);
        if (Math.random() < rawDt * 2.5) {
          burstFx(
            state,
            8 + Math.random() * 34,
            10 + Math.random() * 70,
            Math.random() > 0.5 ? "#fb923c" : "#60a5fa",
            3,
          );
        }
        state.camX += (25 - state.camX) * Math.min(1, 4 * rawDt);
        state.camY += (H / 2 - state.camY) * Math.min(1, 4 * rawDt);
        stepReferee(state, dt * 0.35, now);
      } else if (state.tipOff) {
        // Camera locked in stepTipOff.
      } else if (!state.meter.active) {
        updateCamera(state, dt);
      }
      if (!state.meter.active) stepFx(state, dt);
      drawCourt(canvas, state, now, you, opp, introRef.current);
      if (state.tipOff) {
        setTipOffHud({
          balance: state.tipOff.balance,
          phase: state.tipOff.phase,
        });
      } else {
        setTipOffHud(null);
      }
      setHud((prev) => {
        const meterVisible =
          state.meter.active || now < state.meter.holdUntil;
        const ib = state.inbound;
        let inboundPrompt: null | "inbound" | "receive" = null;
        if (ib && ib.receiving === "you" && !ib.userConfirmed) {
          if (ib.fromId === state.controlId) inboundPrompt = "inbound";
          else if (ib.toId === state.controlId) inboundPrompt = "receive";
        }
        const next = {
          you: state.youScore,
          opp: state.oppScore,
          msg: now < state.messageUntil ? state.message : state.over ? state.message : "",
          over: state.over,
          meter: meterVisible
            ? {
                t: state.meter.t,
                green: state.meter.greenWidth || tuning.greenWidth,
                frozen: !state.meter.active && now < state.meter.holdUntil,
              }
            : null,
          slowMo,
          quarter: state.quarter,
          quarterClock: state.quarterClock,
          shotClock: state.shotClock,
          inboundPrompt,
        };
        if (
          prev.you === next.you &&
          prev.opp === next.opp &&
          prev.msg === next.msg &&
          prev.over === next.over &&
          prev.meter?.t === next.meter?.t &&
          prev.meter?.green === next.meter?.green &&
          prev.meter?.frozen === next.meter?.frozen &&
          Boolean(prev.meter) === Boolean(next.meter) &&
          prev.slowMo === next.slowMo &&
          prev.quarter === next.quarter &&
          prev.quarterClock === next.quarterClock &&
          prev.shotClock === next.shotClock &&
          prev.inboundPrompt === next.inboundPrompt
        ) {
          return prev;
        }
        return next;
      });

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[var(--bg,#0c0a09)]">
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 px-3 pt-[max(0.35rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onExit}
          className="pointer-events-auto text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--muted)] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
        >
          ← Exit
        </button>
        <div className="pointer-events-none flex min-w-0 flex-col items-center leading-none">
          <div className="font-[family-name:var(--font-display)] text-base tracking-wide text-[var(--ink)] drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] sm:text-xl">
            <span className="text-[var(--orange-hot)]">{hud.you}</span>
            <span className="mx-1.5 text-[var(--muted)]">–</span>
            <span>{hud.opp}</span>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[var(--muted)] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
            <span className="text-[var(--orange-hot)]">
              {you.year} {you.team.abbreviation}
            </span>
            <span className="text-sky-300">
              {opp.year} {opp.team.abbreviation}
            </span>
            {!intro ? (
              <span
                className={`rounded-full border px-1.5 py-0.5 tabular-nums tracking-[0.12em] ${
                  hud.shotClock <= 6
                    ? "border-red-400/50 text-red-300"
                    : "border-[var(--line)] text-[var(--muted)]"
                }`}
              >
                {Math.ceil(Math.max(0, hud.shotClock))}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex min-w-12 flex-col items-end leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
          <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
            {hud.quarter > REG_QUARTERS ? "OT" : `Q${hud.quarter}`}
          </span>
          <span className="font-[family-name:var(--font-display)] text-xs text-[var(--ink)]">
            {formatClock(hud.quarterClock)}
          </span>
        </div>
      </header>

      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full touch-none bg-[#0c1220]"
        />

        {intro ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-end overflow-hidden px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:justify-center sm:pb-8">
            <div className="animate-tipoff-fly jumbotron-panel pointer-events-none relative mb-4 w-full max-w-lg overflow-hidden rounded-sm border-[3px] border-[#3f3f46] bg-[#0a0a0c] shadow-[0_0_0_2px_#1a1a1a,0_12px_40px_rgba(0,0,0,0.65)] sm:mb-6">
              {/* 1980s jumbotron bezel */}
              <div className="border-b border-[#27272a] bg-gradient-to-b from-[#27272a] to-[#18181b] px-2 py-1.5">
                <p className="text-center font-[family-name:var(--font-jumbotron)] text-[8px] leading-none tracking-[0.2em] text-[#a1a1aa] sm:text-[9px]">
                  SWISHIT STADIUM · TIP-OFF
                </p>
              </div>
              <div className="relative bg-[#020617] px-3 py-3 sm:px-4 sm:py-4">
                <div
                  className="pointer-events-none absolute inset-0 opacity-[0.12]"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.45) 2px, rgba(0,0,0,0.45) 3px)",
                  }}
                />
                <p className="relative text-center font-[family-name:var(--font-jumbotron)] text-[10px] leading-relaxed text-[#4ade80] sm:text-xs">
                  <span className="text-[#fbbf24]">
                    {you.year} {you.team.abbreviation}
                  </span>
                  <span className="mx-2 text-[#86efac]">VS</span>
                  <span className="text-[#93c5fd]">
                    {opp.year} {opp.team.abbreviation}
                  </span>
                </p>
                <div className="relative mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:gap-4">
                  <ul className="space-y-1 border-r border-[#14532d]/60 pr-2 text-left">
                    {you.slots.map((slot) => {
                      const p = you.lineup[slot];
                      if (!p) return null;
                      const locked = slot === lockSlot;
                      return (
                        <li
                          key={slot}
                          className={`font-[family-name:var(--font-jumbotron)] text-[7px] leading-tight tracking-wide sm:text-[8px] ${
                            locked ? "text-[#fde047]" : "text-[#86efac]"
                          }`}
                        >
                          <span className="text-[#4ade80]/70">{slot}</span>{" "}
                          {lastNameOf(p.playerName).toUpperCase()}
                          {locked ? " ★" : ""}
                        </li>
                      );
                    })}
                  </ul>
                  <ul className="space-y-1 pl-1 text-left">
                    {opp.slots.map((slot) => {
                      const p = opp.lineup[slot];
                      if (!p) return null;
                      return (
                        <li
                          key={slot}
                          className="font-[family-name:var(--font-jumbotron)] text-[7px] leading-tight tracking-wide text-[#93c5fd] sm:text-[8px]"
                        >
                          <span className="text-[#60a5fa]/70">{slot}</span>{" "}
                          {lastNameOf(p.playerName).toUpperCase()}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <p className="relative mt-3 text-center font-[family-name:var(--font-jumbotron)] text-[7px] text-[#4ade80]/80 sm:text-[8px]">
                  YOU ATTACK ↑ UP COURT
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={beginTipOff}
              className="pointer-events-auto z-30 animate-tipoff-fade rounded-2xl border-2 border-[#fb923c] bg-[#ea580c]/85 px-8 py-3 font-[family-name:var(--font-display)] text-2xl tracking-wide text-[#fff7ed] shadow-[0_0_28px_rgba(249,115,22,0.55)]"
            >
              Let&apos;s ball
            </button>
          </div>
        ) : null}

        {tipOffHud?.phase === "howto" ? (
          <div className="pointer-events-none absolute inset-x-0 top-[22%] z-30 flex flex-col items-center px-5">
            <div className="max-w-md rounded-2xl border-2 border-[#fafafa]/30 bg-black/75 px-5 py-4 text-center shadow-[0_0_28px_rgba(0,0,0,0.55)] backdrop-blur-sm">
              <p className="font-[family-name:var(--font-display)] text-2xl tracking-wide text-[#fde047]">
                Tip-off
              </p>
              <p className="mt-2 text-sm leading-snug text-[#ffedd5]">
                Press the screen or space key as fast as possible to outlast the
                CPU!🏀
              </p>
            </div>
          </div>
        ) : null}

        {tipOffHud?.phase === "mash" ? (
          <div className="pointer-events-none absolute inset-x-0 top-[18%] z-30 flex flex-col items-center px-4">
            <p className="mb-2 font-[family-name:var(--font-display)] text-xl tracking-wide text-[#fde047] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] sm:text-2xl">
              TIP OFF — MASH!
            </p>
            {/* Tug bar: both meet in the middle; faster clicks expand your color. */}
            <div className="relative h-5 w-full max-w-md overflow-hidden rounded-sm border-2 border-[#fafafa] bg-[#18181b] shadow-[0_0_20px_rgba(0,0,0,0.55)] sm:h-6">
              <div
                className="absolute inset-y-0 left-0 bg-[#facc15] transition-[width] duration-75"
                style={{ width: `${tipOffHud.balance * 100}%` }}
              />
              <div
                className="absolute inset-y-0 right-0 bg-[#f8fafc] transition-[width] duration-75"
                style={{ width: `${(1 - tipOffHud.balance) * 100}%` }}
              />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-black/35" />
            </div>
            <p className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#fdba74]">
              You (yellow) · CPU (white)
            </p>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                queueTipMash();
              }}
              className="pointer-events-auto mt-4 flex min-h-14 w-[min(78%,16rem)] flex-col items-center justify-center rounded-2xl border-2 border-[#facc15] bg-black/80 px-5 py-3 shadow-[0_0_28px_rgba(250,204,21,0.4)] backdrop-blur-sm active:scale-[0.98] active:bg-[#facc15]/25"
            >
              <span className="font-[family-name:var(--font-display)] text-2xl tracking-wide text-[#fde047]">
                Jump!
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
                {isTouch ? "Tap fast" : "Mash Space"}
              </span>
            </button>
          </div>
        ) : null}

        {hud.meter ? (
          <div className="pointer-events-none absolute left-1/2 top-12 z-10 w-[70%] -translate-x-1/2 sm:top-10">
            <ShotMeter
              t={hud.meter.t}
              greenWidth={hud.meter.green}
              frozen={hud.meter.frozen}
            />
          </div>
        ) : null}

        {hud.slowMo && !intro ? (
          <p className="pointer-events-none absolute left-1/2 bottom-24 z-10 -translate-x-1/2 rounded-full border border-white/20 bg-black/55 px-3 py-1 text-[9px] font-bold uppercase tracking-[0.22em] text-[#fdba74] sm:bottom-3">
            Slow-mo
          </p>
        ) : null}

        {hud.msg && !intro && !hud.inboundPrompt ? (
          <p className="pointer-events-none absolute left-1/2 top-14 z-10 -translate-x-1/2 rounded-full border border-[var(--orange)]/40 bg-black/75 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.14em] text-[var(--orange-hot)] shadow-[0_0_20px_rgba(249,115,22,0.35)]">
            {hud.msg}
          </p>
        ) : null}

        {/* Mobile inbound / receive — large tap target over mid-court. */}
        {hud.inboundPrompt && !intro && !hud.over ? (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              queueAction("shoot");
            }}
            className="absolute left-1/2 top-[42%] z-30 flex min-h-14 w-[min(78%,18rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 border-[var(--orange)] bg-black/80 px-5 py-3 shadow-[0_0_28px_rgba(249,115,22,0.45)] backdrop-blur-sm active:scale-[0.98] active:bg-[var(--orange)]/30"
          >
            <span className="font-[family-name:var(--font-display)] text-2xl tracking-wide text-[var(--orange-hot)]">
              {hud.inboundPrompt === "inbound" ? "Inbound" : "Receive"}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
              {isTouch ? "Tap to continue" : "Tap or press Space"}
            </span>
          </button>
        ) : null}

        {hud.over ? (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/75 px-4">
            <p className="font-[family-name:var(--font-display)] text-4xl tracking-wide text-[var(--orange-hot)]">
              {hud.you === hud.opp
                ? "Tie game"
                : hud.you > hud.opp
                  ? "You win"
                  : "You lose"}
            </p>
            <p className="text-sm text-[var(--muted)]">
              Final {hud.you}–{hud.opp}
            </p>
            <button
              type="button"
              onClick={onExit}
              className="rounded-full border border-[var(--orange)] bg-[var(--orange)]/20 px-5 py-2 text-xs font-bold uppercase tracking-[0.2em] text-[var(--ink)]"
            >
              Back to teams
            </button>
          </div>
        ) : null}

        {/* HUD chips + pads float over the court so the canvas keeps full height. */}
        {!hud.over && !intro && !tipOffHud ? (
          <>
            <div className="pointer-events-none absolute left-3 top-[max(2.6rem,calc(env(safe-area-inset-top)+2.2rem))] z-20 flex items-center gap-1 sm:left-4">
              {(["easy", "normal", "hard"] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficulty(level)}
                  className={`pointer-events-auto rounded-full border px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.1em] backdrop-blur-sm ${
                    difficulty === level
                      ? "border-[var(--orange)] bg-[var(--orange)]/35 text-[var(--ink)]"
                      : "border-[var(--line)] bg-black/45 text-[var(--muted)]"
                  }`}
                >
                  {COURT_DIFFICULTY_LABELS[level]}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label="Court Call info"
              aria-expanded={infoOpen}
              onClick={() => setInfoOpen(true)}
              className="info-glow absolute right-3 top-[max(2.6rem,calc(env(safe-area-inset-top)+2.2rem))] z-20 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--orange)] bg-black/50 text-sm font-semibold italic leading-none text-[var(--orange-hot)] backdrop-blur-sm sm:right-4"
            >
              i
            </button>

            {isTouch ? (
              <div className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 px-[max(0.85rem,env(safe-area-inset-left)+0.55rem)] pb-[max(0.75rem,env(safe-area-inset-bottom))] pr-[max(0.85rem,env(safe-area-inset-right)+0.55rem)] pt-2">
                <Joystick
                  visible
                  onChange={(nx, ny, active) => {
                    stickRef.current = { active, nx, ny };
                  }}
                />
                <div className="grid grid-cols-2 gap-3 pb-0.5">
                  <ActionBtn
                    label={"Steal\n/Block"}
                    onPress={() => queueAction("contest")}
                  />
                  <ActionBtn
                    label="Board"
                    onPress={() => queueAction("rebound")}
                  />
                  <ActionBtn
                    label="Shoot"
                    emphasize
                    onPress={() => queueAction("shoot")}
                  />
                  <ActionBtn
                    label="Pass"
                    onPress={() => queueAction("pass")}
                  />
                </div>
              </div>
            ) : (
              <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                <div className="flex items-end justify-center gap-3">
                  <ActionBtn
                    label={"Steal\n/Block"}
                    hotkey="F / G"
                    onPress={() => queueAction("contest")}
                  />
                  <ActionBtn
                    label="Board"
                    hotkey="H"
                    onPress={() => queueAction("rebound")}
                  />
                  <ActionBtn
                    label="Shoot"
                    hotkey="Space"
                    emphasize
                    onPress={() => queueAction("shoot")}
                  />
                  <ActionBtn
                    label="Pass"
                    hotkey="K"
                    onPress={() => queueAction("pass")}
                  />
                </div>
                <p className="pointer-events-none rounded-full border border-white/15 bg-black/65 px-3 py-1 text-center text-[11px] font-semibold text-[#fdba74] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Move: WASD / arrows · Inbound also uses Space ·{" "}
                  {COURT_DIFFICULTY_LABELS[difficulty]}
                </p>
              </div>
            )}
          </>
        ) : !intro ? (
          <button
            type="button"
            aria-label="Court Call info"
            aria-expanded={infoOpen}
            onClick={() => setInfoOpen(true)}
            className="info-glow absolute bottom-3 left-1/2 z-20 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--orange)] bg-black/50 text-base font-semibold italic leading-none text-[var(--orange-hot)]"
          >
            i
          </button>
        ) : null}
      </div>

      {infoOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 px-4 pb-6 sm:items-center sm:pb-0"
          onClick={() => setInfoOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={infoTitleId}
            className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[#1a100c] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id={infoTitleId}
              className="font-[family-name:var(--font-display)] text-3xl tracking-wide text-[var(--orange-hot)]"
            >
              Court Call
            </h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--muted)]">
              {COURT_CALL_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className="mt-5 w-full rounded-full border border-[var(--orange)] bg-[var(--orange)]/20 py-2.5 text-xs font-bold uppercase tracking-[0.2em] text-[var(--ink)]"
            >
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ShotMeter({
  t,
  greenWidth,
  frozen,
}: {
  t: number;
  greenWidth: number;
  frozen: boolean;
}) {
  const z = meterZones(greenWidth);
  const grade = meterGrade(t, greenWidth);
  const gradeLabel =
    grade === "green" ? "Money" : grade === "yellow" ? "Okay" : "Off";
  const gradeColor =
    grade === "green"
      ? "text-emerald-400"
      : grade === "yellow"
        ? "text-amber-300"
        : "text-red-400";
  return (
    <div className="rounded-full border border-[var(--line)] bg-black/70 p-1.5 shadow-lg">
      <div className="relative h-3.5 w-full overflow-hidden rounded-full">
        {/* Red base (full bar) */}
        <div className="absolute inset-0 bg-red-600/75" />
        {/* Yellow surround */}
        <div
          className="absolute inset-y-0 bg-amber-400/85"
          style={{
            left: `${z.yellowStart * 100}%`,
            width: `${(z.yellowEnd - z.yellowStart) * 100}%`,
          }}
        />
        {/* Green sweet spot */}
        <div
          className="absolute inset-y-0 bg-emerald-500"
          style={{
            left: `${z.greenStart * 100}%`,
            width: `${greenWidth * 100}%`,
          }}
        />
        <div
          className={`absolute top-0 h-full w-1.5 -translate-x-1/2 rounded-full ${
            frozen ? "bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" : "bg-[var(--ink)]"
          }`}
          style={{ left: `${t * 100}%` }}
        />
      </div>
      <p
        className={`mt-1 text-center text-[9px] font-bold uppercase tracking-[0.16em] ${
          frozen ? gradeColor : "text-[var(--muted)]"
        }`}
      >
        {frozen
          ? `Release · ${gradeLabel}`
          : "Tap shoot again — green / yellow / red"}
      </p>
    </div>
  );
}

function ActionBtn({
  label,
  hotkey,
  emphasize,
  onPress,
}: {
  label: string;
  /** Desktop key hint shown under the button. */
  hotkey?: string;
  emphasize?: boolean;
  onPress: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          onPress();
        }}
        className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-full border text-[10px] font-bold uppercase leading-[1.05] tracking-wide text-[var(--ink)] active:scale-95 ${
          emphasize
            ? "border-[var(--orange)] bg-[var(--orange)]/35 active:bg-[var(--orange)]/55"
            : "border-[var(--orange)]/75 bg-black/60 active:bg-[var(--orange)]/40"
        }`}
      >
        <span className="whitespace-pre-line px-1 text-center">{label}</span>
      </button>
      {hotkey ? (
        <span className="rounded border border-[var(--orange)]/50 bg-black/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--orange-hot)]">
          {hotkey}
        </span>
      ) : null}
    </div>
  );
}

function Joystick({
  visible,
  onChange,
}: {
  visible: boolean;
  onChange: (nx: number, ny: number, active: boolean) => void;
}) {
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  if (!visible) return null;

  const update = (clientX: number, clientY: number, active: boolean) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    // Keep the knob clearly inside the ring so the dead-center rest reads cleanly.
    const max = rect.width * 0.32;
    const m = Math.hypot(dx, dy);
    if (m > max) {
      dx = (dx / m) * max;
      dy = (dy / m) * max;
    }
    setKnob({ x: dx, y: dy });
    onChange(dx / max, dy / max, active);
  };

  const end = () => {
    setKnob({ x: 0, y: 0 });
    onChange(0, 0, false);
  };

  return (
    <div
      ref={baseRef}
      className="relative z-10 flex h-[5.75rem] w-[5.75rem] shrink-0 touch-none items-center justify-center rounded-full border-2 border-[var(--line)] bg-black/55 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] sm:h-24 sm:w-24"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY, true);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        update(e.clientX, e.clientY, true);
      }}
      onPointerUp={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        end();
      }}
      onPointerCancel={end}
    >
      {/* Dead-center nest so the rest position is unambiguous */}
      <div className="pointer-events-none absolute h-12 w-12 rounded-full border border-white/20 bg-white/5" />
      {/* Knob translates from true center — no competing absolute/translate math */}
      <div
        className="pointer-events-none relative z-10 h-12 w-12 rounded-full bg-[var(--orange)]/75 shadow-[0_0_14px_rgba(249,115,22,0.5)]"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}

function stepInbound(state: GameState, now: number) {
  const ib = state.inbound;
  if (!ib) return;

  const from = state.actors.find((a) => a.id === ib.fromId);
  const to = state.actors.find((a) => a.id === ib.toId);
  if (!from || !to) {
    state.inbound = null;
    return;
  }

  const humanOffense = ib.receiving === "you";
  const humanIsFrom = from.id === state.controlId;
  const humanIsTo = to.id === state.controlId;
  const needsConfirm = humanOffense && (humanIsFrom || humanIsTo);

  // Still running behind the baseline — ball stays with the inbounder.
  if (ib.releaseAt == null) {
    state.ball.ownerId = from.id;
    state.ball.inAir = false;
    state.ball.loose = false;
    placeDribbleBall(state, from, now);
    const spot = inboundRunTarget(from, ib);
    const atOob = dist(from.x, from.y, spot.x, spot.y) < 2.2;

    // Don't soft-lock the game if the player never confirms.
    if (needsConfirm && !ib.userConfirmed && now - ib.startedAt > 5000) {
      ib.userConfirmed = true;
    }

    if (needsConfirm && !ib.userConfirmed) {
      state.message = humanIsFrom
        ? "Tap Inbound or press Space"
        : "Tap Receive or press Space";
      state.messageUntil = Math.max(state.messageUntil, now + 600);
      // Stay ready OOB; don't arm the pass until confirm.
      return;
    }

    if (atOob) {
      // Solo inbound: no pass — just put the ball in play on the floor.
      if (from.id === to.id) {
        // Opp 1v1 still needs a beat before they can attack.
        if (!humanOffense && now - ib.startedAt < 1600) {
          state.message = "Inbound coming";
          state.messageUntil = Math.max(state.messageUntil, now + 400);
          return;
        }
        state.ball.ownerId = to.id;
        state.ball.inAir = false;
        state.ball.loose = false;
        state.ball.x = to.x;
        state.ball.y = clamp(ib.floorY, PLAYER_R + 0.4, H - PLAYER_R - 0.4);
        to.y = state.ball.y;
        state.inbound = null;
        markPossession(
          state,
          now,
          humanOffense ? POSSESSION_SETTLE_MS : OPP_INBOUND_SETTLE_MS,
        );
        state.message = to.side === "you" ? "Your ball — bring it up" : "Opp ball";
        state.messageUntil = now + 1100;
        return;
      }
      // CPU waits to set the floor before the outlet — no instant outlet dunks.
      if (!humanOffense && now - ib.startedAt < 1500) {
        state.message = "Inbound coming";
        state.messageUntil = Math.max(state.messageUntil, now + 400);
        return;
      }
      const windup = humanIsFrom ? 180 : humanOffense ? 420 : 1500;
      ib.releaseAt = now + windup;
      ib.catchAt = ib.releaseAt + (humanOffense ? 520 : 820);
      state.message = humanOffense ? "Inbound!" : "Inbound";
      state.messageUntil = now + (humanOffense ? 900 : 1600);
    } else if (ib.userConfirmed && humanIsFrom) {
      state.message = "Stepping out…";
      state.messageUntil = Math.max(state.messageUntil, now + 400);
    } else if (ib.userConfirmed && humanIsTo) {
      state.message = "Get open for the inbound";
      state.messageUntil = Math.max(state.messageUntil, now + 400);
    } else if (state.lastScorer === "you" && now < state.scorePulseUntil) {
      state.message = "Swish!";
      state.messageUntil = Math.max(state.messageUntil, now + 400);
    } else if (!humanOffense) {
      state.message = "Inbound coming";
      state.messageUntil = Math.max(state.messageUntil, now + 400);
    }
    return;
  }

  if (now < ib.releaseAt) {
    state.ball.ownerId = from.id;
    state.ball.inAir = false;
    state.ball.loose = false;
    // Hold OOB — plant on the spot.
    const spot = inboundRunTarget(from, ib);
    from.x = from.x * 0.85 + spot.x * 0.15;
    from.y = from.y * 0.85 + spot.y * 0.15;
    placeDribbleBall(state, from, now);
    state.message = humanIsFrom ? "Passing in…" : "Inbound";
    state.messageUntil = Math.max(state.messageUntil, ib.catchAt ?? now + 800);
    return;
  }

  if (ib.catchAt != null && now < ib.catchAt) {
    const u = (now - ib.releaseAt) / Math.max(1, ib.catchAt - ib.releaseAt);
    state.ball.ownerId = null;
    state.ball.inAir = true;
    state.ball.loose = false;
    state.ball.targetBasket = null;
    state.ball.x = from.x + (to.x - from.x) * u;
    state.ball.y = from.y + (to.y - from.y) * u;
    state.ball.vx = 0;
    state.ball.vy = 0;
    // Inbounder steps back onto the court after the pass leaves their hands.
    const inY = ib.atTop ? PLAYER_R + 0.8 : H - PLAYER_R - 0.8;
    from.y += (inY - from.y) * Math.min(1, u * 1.4);
    return;
  }

  // Catch — receiving team has possession, play on.
  state.ball.ownerId = to.id;
  state.ball.inAir = false;
  state.ball.loose = false;
  state.ball.x = to.x;
  state.ball.y = to.y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  // Snap inbounder fully in bounds.
  from.y = clamp(from.y, PLAYER_R + 0.4, H - PLAYER_R - 0.4);
  state.inbound = null;
  markPossession(
    state,
    now,
    ib.receiving === "opp" ? OPP_INBOUND_SETTLE_MS : POSSESSION_SETTLE_MS,
  );
  for (const a of state.actors) {
    a.vx *= 0.2;
    a.vy *= 0.2;
    clampActorSpeed(a);
  }
  state.message =
    to.id === state.controlId
      ? "Your ball — bring it up"
      : to.side === "you"
        ? "Your ball"
        : "Opp ball";
  state.messageUntil = now + 1100;
  burstFx(state, to.x, to.y, to.side === "you" ? "#fb923c" : "#60a5fa", 10);
}

function stepGame(
  state: GameState,
  dt: number,
  now: number,
  move: { x: number; y: number },
  actions: Array<"shoot" | "pass" | "steal" | "block" | "rebound" | "contest">,
  tuning: ReturnType<typeof difficultyTuning>,
) {
  // After a make: everyone runs to inbound spots — no teleports.
  if (state.inbound) {
    const ib = state.inbound;
    // Space / Shoot / Pass confirm inbound or receive while you're on offense.
    if (ib.receiving === "you") {
      for (const action of actions) {
        if (action === "shoot" || action === "pass") {
          ib.userConfirmed = true;
        }
      }
    }
    stepInbound(state, now);
    // Catch / solo put-in-play clears inbound — end the frame so Space
    // doesn't also start a shot meter on the same press.
    const live = state.inbound;
    if (!live) return;

    for (const a of state.actors) {
      const sf = speedFactor(a);
      const spot = inboundRunTarget(a, live);
      const isFrom = a.id === live.fromId;
      const isHuman = a.id === state.controlId && a.side === "you";

      if (isHuman && isFrom && live.userConfirmed) {
        // Auto walk behind the line, then the pass fires from stepInbound.
        steerTo(a, spot.x, spot.y, dt, 16 * sf * 5.5);
      } else if (isHuman && !isFrom) {
        const jog = 11 * sf;
        a.vx = move.x * jog;
        a.vy = move.y * jog;
        if (Math.hypot(move.x, move.y) < 0.2) {
          steerTo(a, spot.x, spot.y, dt, jog * 4.5);
        }
      } else if (isHuman && isFrom && !live.userConfirmed) {
        // Wait for Space — light manual jog allowed.
        const jog = 10 * sf;
        a.vx = move.x * jog;
        a.vy = move.y * jog;
      } else {
        const defending = a.side !== live.receiving;
        // Opp inbounders / receivers jog into place — don't sprint the outlet.
        const rush = isFrom
          ? live.receiving === "opp"
            ? 7.5
            : 12
          : defending
            ? 15.5
            : live.receiving === "opp"
              ? 5.8
              : 8.5;
        steerTo(a, spot.x, spot.y, dt, rush * tuning.aiSpeed * sf * 4.2);
      }
      updateFacing(a);
      a.x = clamp(a.x + a.vx * dt, PLAYER_R + 0.4, W - PLAYER_R - 0.4);
      // Inbounder may stand out of bounds behind the baseline.
      const minY = isFrom ? -2.4 : PLAYER_R + 0.4;
      const maxY = isFrom ? H + 2.4 : H - PLAYER_R - 0.4;
      a.y = clamp(a.y + a.vy * dt, minY, maxY);
      a.vx *= 0.84;
      a.vy *= 0.84;
      clampActorSpeed(a);
    }
    separateActors(state.actors.filter((a) => a.id !== live.fromId));
    if (live.releaseAt == null || now < live.releaseAt) {
      const from = state.actors.find((a) => a.id === live.fromId);
      if (from) placeDribbleBall(state, from, now);
    }
    return;
  }

  // Shot meter up — freeze the court; only the needle moves until release.
  if (state.meter.active) {
    for (const a of state.actors) {
      a.vx = 0;
      a.vy = 0;
    }
    const owner = state.ball.ownerId
      ? state.actors.find((a) => a.id === state.ball.ownerId)
      : null;
    if (owner) placeDribbleBall(state, owner, now);
    const meterSpd = liveMeterSpeed(state, tuning);
    state.meter.t += state.meter.dir * meterSpd * dt;
    if (state.meter.t >= 1) {
      state.meter.t = 1;
      state.meter.dir = -1;
    } else if (state.meter.t <= 0) {
      state.meter.t = 0;
      state.meter.dir = 1;
    }
    for (const action of actions) {
      if (action === "shoot") handleAction(state, action, now, tuning);
    }
    for (const a of state.actors) {
      updateActorFaceLive(state, a, dt, now);
    }
    return;
  }

  const controlled = state.actors.find((a) => a.id === state.controlId);
  if (controlled && controlled.side === "you") {
    const speed = 14.5 * speedFactor(controlled);
    controlled.vx = move.x * speed;
    controlled.vy = move.y * speed;
  }

  // Corner-camping clock — defenders get hungrier the longer you stand still.
  const youOwner =
    state.ball.ownerId?.startsWith("you-") && !state.ball.inAir && !state.ball.loose
      ? state.actors.find((a) => a.id === state.ball.ownerId)
      : null;
  if (youOwner) {
    const speedNow = Math.hypot(youOwner.vx, youOwner.vy);
    state.campTimer = speedNow < 3.5 ? state.campTimer + dt : Math.max(0, state.campTimer - dt * 1.5);
  } else {
    state.campTimer = 0;
  }

  for (const a of state.actors) {
    if (a.id === state.controlId && a.side === "you") continue;
    aiThink(state, a, dt, tuning, now);
  }

  for (const a of state.actors) {
    updateFacing(a);
    clampActorSpeed(a);
    a.x = clamp(a.x + a.vx * dt, PLAYER_R + 0.4, W - PLAYER_R - 0.4);
    a.y = clamp(a.y + a.vy * dt, PLAYER_R + 0.4, H - PLAYER_R - 0.4);
    a.vx *= 0.86;
    a.vy *= 0.86;
    clampActorSpeed(a);
    updateActorFaceLive(state, a, dt, now);
  }
  separateActors(state.actors, state.ball.ownerId);

  // Kill collision jitter so idle / planted feet don't moonwalk.
  // Don't freeze players mid-cut / drive / bring-up.
  for (const a of state.actors) {
    const isHumanDrive =
      a.id === state.controlId &&
      a.side === "you" &&
      Math.hypot(move.x, move.y) > 0.15;
    if (isHumanDrive) continue;
    if (
      a.offenseRole === "cut" ||
      a.offenseRole === "roll" ||
      a.offenseRole === "drive" ||
      a.offenseRole === "crash" ||
      a.offenseRole === "bring"
    ) {
      continue;
    }
    const spd = Math.hypot(a.vx, a.vy);
    if (spd > 0 && spd < 2.35) {
      a.vx = 0;
      a.vy = 0;
    }
  }

  const owner = state.ball.ownerId
    ? state.actors.find((a) => a.id === state.ball.ownerId)
    : null;
  if (owner && !state.ball.inAir && !state.ball.loose) {
    placeDribbleBall(state, owner, now);
  } else if (state.ball.loose) {
    // Slow floating rebound — hangs in the air so crashes feel live.
    state.ball.x += state.ball.vx * dt;
    state.ball.y += state.ball.vy * dt;
    state.ball.vx *= 0.988;
    state.ball.vy *= 0.988;
    // Soft floor bias so it eventually settles instead of skating forever.
    const speed = Math.hypot(state.ball.vx, state.ball.vy);
    if (speed > 14) {
      state.ball.vx *= 14 / speed;
      state.ball.vy *= 14 / speed;
    }
    if (state.ball.x < 2 || state.ball.x > W - 2) {
      state.ball.vx *= -0.55;
      state.ball.x = clamp(state.ball.x, 2, W - 2);
    }
    if (state.ball.y < 2 || state.ball.y > H - 2) {
      state.ball.vy *= -0.55;
      state.ball.y = clamp(state.ball.y, 2, H - 2);
    }
    tryGrabLooseBall(state, now);
  } else if (state.ball.inAir) {
    state.ball.x += state.ball.vx * dt;
    state.ball.y += state.ball.vy * dt;
    // Keep shot velocity steady so flight time matches the launch math.
    if (!state.ball.targetBasket) {
      state.ball.vx *= 0.997;
      state.ball.vy *= 0.997;
    }
    const basketY = state.ball.targetBasket === "opp" ? 4 : H - 4;
    if (dist(state.ball.x, state.ball.y, 25, basketY) < SHOT_HIT_RADIUS) {
      resolveShot(state, now, tuning);
    } else if (
      state.ball.x < 0 ||
      state.ball.x > W ||
      state.ball.y < 0 ||
      state.ball.y > H
    ) {
      // Kick it back in as a live loose ball near the sideline — no teleport.
      state.ball.x = clamp(state.ball.x, 3, W - 3);
      state.ball.y = clamp(state.ball.y, 3, H - 3);
      state.ball.vx = (25 - state.ball.x) * 0.22;
      state.ball.vy = (H / 2 - state.ball.y) * 0.14;
      state.ball.inAir = false;
      state.ball.loose = true;
      state.ball.ownerId = null;
      state.ball.shooterId = null;
      state.ball.targetBasket = null;
      state.ball.timing = null;
      state.message = "Loose ball!";
      state.messageUntil = now + 900;
    } else {
      // AI / player can tip or block while the shot is up.
      tryAerialContest(state, now, tuning);
    }
  }

  for (const action of actions) {
    handleAction(state, action, now, tuning);
  }

}

function applySpacingSteer(state: GameState, a: Actor, dt: number) {
  // Ball handler shouldn't get shoved sideways by sticky defenders.
  if (state.ball.ownerId === a.id) return;
  // Cutters / rollers keep their lane — light bump only.
  const cuttingHard =
    a.offenseRole === "cut" ||
    a.offenseRole === "roll" ||
    a.offenseRole === "drive";
  for (const other of state.actors) {
    if (other.id === a.id) continue;
    const dx = a.x - other.x;
    const dy = a.y - other.y;
    const d = Math.hypot(dx, dy) || 0.01;
    if (d < MIN_SEPARATION * 1.15) {
      // Mild ease-off vs the handler — still allow bodying up on drives.
      const againstHandler = state.ball.ownerId === other.id ? 0.78 : 1;
      const cutScale = cuttingHard ? 0.35 : 1;
      const force =
        ((MIN_SEPARATION * 1.15 - d) / MIN_SEPARATION) *
        36 *
        dt *
        againstHandler *
        cutScale;
      a.vx += (dx / d) * force;
      a.vy += (dy / d) * force;
    }
  }
}

function slotLaneX(slot: CourtPos): number {
  if (slot === "PG") return 25;
  if (slot === "SG" || slot === "PF") return 13;
  return 37;
}

function actorPhase(a: Actor, now: number): number {
  let h = 0;
  for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) >>> 0;
  return (now / 1000) * (0.7 + (h % 7) * 0.12) + (h % 100) * 0.07;
}

function attackRimY(side: Side): number {
  return side === "you" ? 4 : H - 4;
}

function wingSpotY(side: Side): number {
  return side === "you" ? 24 : H - 24;
}

function elbowSpotY(side: Side): number {
  return side === "you" ? 34 : H - 34;
}

function towardRimSign(side: Side): number {
  return side === "you" ? -1 : 1;
}

function wingLaneX(slot: CourtPos, preferLeft?: boolean): number {
  if (slot === "PG") return preferLeft ? 16 : 34;
  if (slot === "SG" || slot === "PF") return 10;
  if (slot === "SF") return 40;
  return slot === "C" ? 28 : 22;
}

function defenderOf(state: GameState, man: Actor): Actor | null {
  return (
    state.actors.find((d) => d.side !== man.side && d.slot === man.slot) ?? null
  );
}

function screenSpotFor(ballOwner: Actor, stopper: Actor): { x: number; y: number } {
  const dx = ballOwner.x - stopper.x;
  const dy = ballOwner.y - stopper.y;
  const m = Math.hypot(dx, dy) || 1;
  // Angle the screen between ball and defender, slightly toward the rim.
  const rimY = attackRimY(ballOwner.side);
  const toRimX = 25 - stopper.x;
  const toRimY = rimY - stopper.y;
  const rm = Math.hypot(toRimX, toRimY) || 1;
  return {
    x: clamp(
      stopper.x + (dx / m) * 1.55 + (-dy / m) * 1.05 + (toRimX / rm) * 0.35,
      6,
      W - 6,
    ),
    y: clamp(
      stopper.y + (dy / m) * 1.55 + (dx / m) * 1.05 + (toRimY / rm) * 0.45,
      6,
      H - 6,
    ),
  };
}

function backdoorOpen(a: Actor, defender: Actor | null): boolean {
  if (!defender) return true;
  const rimY = attackRimY(a.side);
  const manToRim = dist(a.x, a.y, 25, rimY);
  const defToRim = dist(defender.x, defender.y, 25, rimY);
  // Defender overplays high / toward the ball — backdoor is live.
  const overplay =
    a.side === "you"
      ? defender.y > a.y + 1.2
      : defender.y < a.y - 1.2;
  return overplay || defToRim > manToRim + 1.4;
}

/**
 * Pick a committed off-ball job. Roles last seconds so players cut/screen
 * with purpose instead of phase-wobbling in place.
 */
function pickOffBallRole(
  a: Actor,
  ballOwner: Actor,
  now: number,
  state: GameState,
): void {
  const rimY = attackRimY(a.side);
  const wingY = wingSpotY(a.side);
  const elbowY = elbowSpotY(a.side);
  const toward = towardRimSign(a.side);
  const lane = wingLaneX(a.slot);
  const roles = teamOffenseRoles(state, a.side);
  const stopper = onBallDefender(state, ballOwner);
  const myDef = defenderOf(state, a);
  const ballInFront =
    a.side === "you" ? ballOwner.y < HALF + 4 : ballOwner.y > HALF - 4;
  const seed =
    (Math.floor(now / 100) + a.id.charCodeAt(a.id.length - 1) * 17) % 100;

  // Still bringing it up — clear out ahead of the ball, don't clog.
  if (!ballInFront) {
    setOffenseIntent(
      a,
      "clear",
      lane,
      a.side === "you"
        ? clamp(HALF - 8 - (a.slot === "C" || a.slot === "PF" ? 4 : 0), 10, HALF - 4)
        : clamp(HALF + 8 + (a.slot === "C" || a.slot === "PF" ? 4 : 0), HALF + 4, H - 10),
      now,
      1600 + (seed % 800),
    );
    return;
  }

  const isBig = a.slot === "C" || a.slot === "PF";
  const isWing = a.slot === "SG" || a.slot === "SF";

  // Your defender left to help — space out and be ready for the kick.
  const helpNow = helpDefenseContext(state, ballOwner);
  if (helpNow.needed && helpNow.openMan?.id === a.id) {
    const weakX =
      ballOwner.x < 25
        ? clamp(lane < 25 ? 12 : 40, 6, W - 6)
        : clamp(lane > 25 ? 38 : 10, 6, W - 6);
    setOffenseIntent(
      a,
      a.shooting >= 76 ? "flare" : "spot",
      weakX,
      clamp(isBig ? elbowY : wingY, 8, H - 8),
      now,
      1400 + (seed % 500),
    );
    return;
  }

  // Short roll after a finished screen window.
  if (a.offenseRole === "screen") {
    setOffenseIntent(
      a,
      "roll",
      clamp(25 + (lane - 25) * 0.25, 12, 38),
      clamp(rimY + toward * -8, 6, H - 6),
      now,
      1600 + (seed % 600),
    );
    return;
  }

  const wantScreen =
    isBig &&
    !roles.screener &&
    stopper != null &&
    dist(a.x, a.y, ballOwner.x, ballOwner.y) < 22 &&
    seed < (a.slot === "C" ? 72 : 55);
  if (wantScreen && stopper) {
    const spot = screenSpotFor(ballOwner, stopper);
    setOffenseIntent(a, "screen", spot.x, spot.y, now, 2200 + (seed % 900));
    return;
  }

  const canCut =
    !roles.cutter &&
    (isWing || a.slot === "PG" || (isBig && seed > 70)) &&
    (backdoorOpen(a, myDef) ||
      seed < 38 ||
      (roles.screener != null && seed < 58));
  if (canCut) {
    const cutX = clamp(
      25 + (lane - 25) * 0.2 + (seed % 2 === 0 ? -2.5 : 2.5),
      8,
      W - 8,
    );
    setOffenseIntent(
      a,
      "cut",
      cutX,
      clamp(rimY + toward * -3.5, 5, H - 5),
      now,
      1400 + (seed % 700),
    );
    return;
  }

  if (isBig && seed < 48) {
    // Duck-in / seal on the block.
    setOffenseIntent(
      a,
      "post",
      clamp(lane < 25 ? 16 : 34, 10, 40),
      clamp(rimY + toward * -10, 8, H - 8),
      now,
      2400 + (seed % 1000),
    );
    return;
  }

  if (isWing && seed < 42) {
    // Flare to the corner / weak-side wing for a kick-out.
    const weak = ballOwner.x < 25 ? 40 : 10;
    setOffenseIntent(
      a,
      "flare",
      weak,
      clamp(wingY + toward * 2, 8, H - 8),
      now,
      2000 + (seed % 900),
    );
    return;
  }

  if (a.slot === "PG" || seed > 80) {
    // Clear the paint / opposite elbow for the driver.
    const clearX = ballOwner.x < 25 ? 38 : 12;
    setOffenseIntent(
      a,
      "clear",
      clearX,
      clamp(elbowY + toward * 2, 10, H - 10),
      now,
      1800 + (seed % 800),
    );
    return;
  }

  // Default: spaced wing / elbow spot-up — stable, no wobble.
  const spotX = clamp(lane + (lane < 25 ? -2 : 2), 6, W - 6);
  const spotY = isBig
    ? clamp(elbowY + toward * -2, 10, H - 10)
    : clamp(wingY, 8, H - 8);
  setOffenseIntent(a, "spot", spotX, spotY, now, 2600 + (seed % 1200));
}

/**
 * Refresh dynamic targets (screens track the on-ball defender) and
 * return the committed destination. Plants when arrived.
 */
function refreshOffenseTarget(
  a: Actor,
  ballOwner: Actor | null,
  now: number,
  state: GameState,
): { x: number; y: number; plant: boolean; sprint: boolean } {
  if (!ballOwner || ballOwner.side !== a.side) {
    return { x: a.x, y: a.y, plant: true, sprint: false };
  }

  if (a.offenseRole === "none" || now >= a.offenseUntil) {
    pickOffBallRole(a, ballOwner, now, state);
  }

  // Live-update screen angle while committed.
  if (a.offenseRole === "screen") {
    const stopper = onBallDefender(state, ballOwner);
    if (stopper) {
      const spot = screenSpotFor(ballOwner, stopper);
      a.offenseTx = spot.x;
      a.offenseTy = spot.y;
    }
  }

  // After a cut finishes near the rim, briefly hold then re-space.
  if (
    a.offenseRole === "cut" &&
    dist(a.x, a.y, a.offenseTx, a.offenseTy) < 2.2 &&
    now > a.offenseUntil - 400
  ) {
    // Let the hold expire into a new role next tick.
  }

  const gap = dist(a.x, a.y, a.offenseTx, a.offenseTy);
  const plantRoles: OffenseRole[] = ["spot", "screen", "post", "clear", "flare", "hold"];
  const sprintRoles: OffenseRole[] = ["cut", "roll", "drive", "crash"];
  // Arrive at a cut/roll finish → plant so feet don't shuffle on the block.
  const arrivedSprint = sprintRoles.includes(a.offenseRole) && gap < 1.55;
  const plant =
    arrivedSprint ||
    (plantRoles.includes(a.offenseRole) && gap < 1.35) ||
    (!sprintRoles.includes(a.offenseRole) &&
      !plantRoles.includes(a.offenseRole) &&
      gap < 1.1);
  return {
    x: a.offenseTx,
    y: a.offenseTy,
    plant,
    sprint: sprintRoles.includes(a.offenseRole) && !arrivedSprint,
  };
}

/** Best teammate to feed right now (cutter / roller / open shooter / help kick). */
function bestPassTarget(
  state: GameState,
  handler: Actor,
): Actor | null {
  const rimY = attackRimY(handler.side);
  const mates = state.actors.filter(
    (t) => t.side === handler.side && t.id !== handler.id,
  );
  if (mates.length === 0) return null;

  const help = helpDefenseContext(state, handler);
  const helpOpenId = help.openMan?.id ?? null;
  // Who is currently digging on the ball (left their man)?
  const helpersAway = new Set<string>();
  if (help.needed && help.helper) helpersAway.add(help.helper.id);

  let best: Actor | null = null;
  let bestScore = -999;
  for (const m of mates) {
    const foe = nearestFoeDist(state, m);
    const rim = dist(m.x, m.y, 25, rimY);
    const passDist = dist(handler.x, handler.y, m.x, m.y);
    if (passDist > 28) continue;
    const myDef = defenderOf(state, m);
    const defHelping =
      myDef != null &&
      (helpersAway.has(myDef.id) ||
        (help.helper != null && myDef.id === help.helper.id));
    // Effective openness — if their man left to help, treat them as wide open.
    const openGap = defHelping ? Math.max(foe, 5.5) : foe;

    let score = openGap * 1.45 - rim * 0.32 - passDist * 0.08;
    if (helpOpenId === m.id) score += 8.5;
    else if (defHelping) score += 6.2;
    if (m.offenseRole === "cut" && rim < 14) score += 6.5;
    if (m.offenseRole === "roll" && rim < 16) score += 5.5;
    if (m.offenseRole === "post" && openGap > 2.6) score += 3.2;
    if (
      (m.offenseRole === "spot" || m.offenseRole === "flare" || m.offenseRole === "clear") &&
      openGap > 3.2 &&
      m.shooting >= 74
    ) {
      score += 4.2;
    }
    if (openGap < 2.1 && !defHelping) score -= 4;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  // Lower bar when help D created a kick-out.
  const minScore = help.needed && helpOpenId ? 0.4 : 1.2;
  return bestScore > minScore ? best : null;
}

/** Matching-slot man assignment on the other team. */
function manAssignment(a: Actor, state: GameState): Actor | null {
  return (
    state.actors.find((o) => o.side !== a.side && o.slot === a.slot) ?? null
  );
}

function onBallDefender(state: GameState, ballOwner: Actor): Actor | null {
  return (
    state.actors.find(
      (d) => d.side !== ballOwner.side && manAssignment(d, state)?.id === ballOwner.id,
    ) ?? null
  );
}

/** True when the offensive man has beaten this defender toward the rim. */
function defenderBeatenBy(
  defender: Actor,
  man: Actor,
  basketY: number,
): boolean {
  const manToRim = dist(man.x, man.y, 25, basketY);
  const meToRim = dist(defender.x, defender.y, 25, basketY);
  const manSpeed = Math.hypot(man.vx, man.vy);
  const towardRim =
    defender.side === "you" ? man.vy > 2.2 : man.vy < -2.2;
  // Past the defender toward the cup, or clearly driving downhill with a step.
  return (
    manToRim < meToRim - 0.75 ||
    (towardRim && manSpeed > 5.5 && manToRim < meToRim + 0.6 && manToRim < 22)
  );
}

/**
 * On-ball defender got cooked and the ball is attacking — weak side should help.
 */
function helpDefenseContext(state: GameState, ballOwner: Actor) {
  const defSide: Side = ballOwner.side === "you" ? "opp" : "you";
  const basketY = defSide === "you" ? H - 4 : 4;
  const ballToRim = dist(ballOwner.x, ballOwner.y, 25, basketY);
  const primary = onBallDefender(state, ballOwner);
  if (!primary) {
    return {
      needed: ballToRim < 18,
      primary: null as Actor | null,
      helper: null as Actor | null,
      openMan: null as Actor | null,
      ballToRim,
      basketY,
    };
  }
  const beaten = defenderBeatenBy(primary, ballOwner, basketY);
  const attacking =
    ballToRim < 24 &&
    (ballOwner.side === "you"
      ? ballOwner.y < HALF + 6
      : ballOwner.y > HALF - 6);
  const needed = beaten && attacking;

  // Best helper: nearest off-ball defender who isn't already the primary,
  // prefers someone whose man is farther from the rim (safe to leave).
  let helper: Actor | null = null;
  let bestScore = -999;
  if (needed) {
    for (const d of state.actors) {
      if (d.side !== defSide || d.id === primary.id) continue;
      if (d.id === state.controlId && d.side === "you") continue; // human steers self
      const man = manAssignment(d, state);
      if (!man) continue;
      const manToRim = dist(man.x, man.y, 25, basketY);
      // Don't abandon a cutter already at the rim.
      if (manToRim < 11) continue;
      const toBall = dist(d.x, d.y, ballOwner.x, ballOwner.y);
      const toHelpGap = dist(
        d.x,
        d.y,
        ballOwner.x * 0.55 + 25 * 0.45,
        ballOwner.y * 0.45 + basketY * 0.55,
      );
      const score =
        manToRim * 0.55 -
        toHelpGap * 0.9 -
        toBall * 0.25 +
        (d.slot === "C" || d.slot === "PF" ? 1.5 : 0) +
        (d.defense - 70) * 0.04;
      if (score > bestScore) {
        bestScore = score;
        helper = d;
      }
    }
  }

  const openMan = helper ? manAssignment(helper, state) : null;
  return { needed, primary, helper, openMan, ballToRim, basketY };
}

/** Spot between the ball and the rim — classic help dig. */
function helpDigSpot(ballOwner: Actor, basketY: number): { x: number; y: number } {
  const toBx = 25 - ballOwner.x;
  const toBy = basketY - ballOwner.y;
  const toB = Math.hypot(toBx, toBy) || 1;
  // Cut off the drive a step ahead of the ball toward the paint.
  return {
    x: clamp(ballOwner.x + (toBx / toB) * 3.4, 6, W - 6),
    y: clamp(ballOwner.y + (toBy / toB) * 3.4, 6, H - 6),
  };
}

/**
 * Half-court man-to-man: stay between your man and the rim.
 * Rotates into a help dig when the on-ball defender is beaten.
 */
function defenseSpot(
  a: Actor,
  assignment: Actor,
  ballOwner: Actor | null,
  now: number,
  help?: ReturnType<typeof helpDefenseContext> | null,
): { x: number; y: number } {
  const phase = actorPhase(a, now);
  const basketY = a.side === "you" ? H - 4 : 4;
  const onBall = ballOwner?.id === assignment.id;
  const manSpeed = Math.hypot(assignment.vx, assignment.vy);
  const manToRim = dist(assignment.x, assignment.y, 25, basketY);
  const driving =
    onBall &&
    manToRim < 26 &&
    (a.side === "you"
      ? assignment.vy > 2.5 || manSpeed > 6
      : assignment.vy < -2.5 || manSpeed > 6);

  // Designated helper sprints to the dig — leave your man.
  if (help?.needed && help.helper?.id === a.id && ballOwner) {
    const dig = helpDigSpot(ballOwner, basketY);
    return { x: dig.x, y: dig.y };
  }

  const lag = onBall ? (driving ? 0.05 : 0.1 + Math.min(0.1, manSpeed * 0.01)) : 0.05;
  const predX = assignment.x + assignment.vx * lag;
  const predY = assignment.y + assignment.vy * lag;

  const toBx = 25 - predX;
  const toBy = basketY - predY;
  const toB = Math.hypot(toBx, toBy) || 1;
  // Idle / slow handlers get a bigger gap so AI doesn't walk into their chest.
  const cushion = onBall
    ? driving
      ? 2.35
      : manSpeed < 2.2
        ? GUARD_HOLD_DIST
        : manSpeed < 5
          ? 3.15
          : 3.35
    : OFFBALL_HOLD_DIST;
  const wobbleX = Math.sin(phase * 2.2) * (onBall ? (manSpeed < 2.2 ? 0.08 : 0.22) : 0.75);
  const wobbleY = Math.cos(phase * 1.7) * (onBall ? (manSpeed < 2.2 ? 0.06 : 0.16) : 0.65);

  let x = predX + (toBx / toB) * cushion + wobbleX;
  let y = predY + (toBy / toB) * cushion + wobbleY;

  const meToRim = dist(a.x, a.y, 25, basketY);
  if (manToRim < meToRim - 0.8) {
    // Recover between your man and the rim — still your man, not the ball.
    x = assignment.x * 0.4 + 25 * 0.6;
    y = assignment.y * 0.45 + basketY * 0.55;
  } else if (!onBall && ballOwner && help?.needed) {
    // Soft stunt toward the ball even if you're not the primary helper.
    const ballToRim = dist(ballOwner.x, ballOwner.y, 25, basketY);
    if (ballToRim < 18 && manToRim > 14) {
      x = x * 0.55 + ballOwner.x * 0.2 + 25 * 0.25;
      y = y * 0.5 + ballOwner.y * 0.2 + basketY * 0.3;
    }
  } else if (!onBall && ballOwner) {
    const ballToRim = dist(ballOwner.x, ballOwner.y, 25, basketY);
    // Weak-side help ONLY if the ball is in the paint and your man isn't a cutter.
    if (ballToRim < 12 && manToRim > 16) {
      x = x * 0.7 + 25 * 0.2 + ballOwner.x * 0.1;
      y = y * 0.65 + basketY * 0.25 + ballOwner.y * 0.1;
    }
  }

  return { x: clamp(x, 3.5, W - 3.5), y: clamp(y, 3.5, H - 3.5) };
}

/** How many defenders are glued to the ball handler (for meter + steals). */
function defensePressure(state: GameState, handler: Actor) {
  const foes = state.actors.filter((a) => a.side !== handler.side);
  let close = 0;
  let veryClose = 0;
  let nearest = 99;
  for (const d of foes) {
    const dDist = dist(d.x, d.y, handler.x, handler.y);
    nearest = Math.min(nearest, dDist);
    if (dDist < 4.2) close += 1;
    if (dDist < 2.85) veryClose += 1;
  }
  return { close, veryClose, nearest };
}

/** Faster meter when contested / deep; slower when open near the rim. */
function liveMeterSpeed(
  state: GameState,
  tuning: ReturnType<typeof difficultyTuning>,
) {
  const shooter =
    state.actors.find((a) => a.id === state.controlId) ??
    state.actors.find((a) => a.id === state.ball.ownerId);
  if (!shooter) return tuning.meterSpeed;

  const basketY = shooter.side === "you" ? 4 : H - 4;
  const distance = dist(shooter.x, shooter.y, 25, basketY);
  // 0 near rim (~6ft), 1 at deep three / beyond (~28+)
  const distFactor = clamp((distance - 6) / 22, 0, 1.15);
  const { close, veryClose, nearest } = defensePressure(state, shooter);
  const contestFactor =
    veryClose * 0.38 + close * 0.16 + clamp((3.6 - nearest) / 3.6, 0, 1) * 0.45;
  // Elite shooters only — slight ease on the timing bar (Curry-tier feels calmer).
  const shootEase =
    shooter.shooting >= 90
      ? 0.12
      : shooter.shooting >= 84
        ? 0.07
        : shooter.shooting >= 78
          ? 0.03
          : 0;

  return (
    tuning.meterSpeed *
    (0.55 + distFactor * 0.75 + contestFactor * 0.95) *
    (1 - shootEase)
  );
}

function steerTo(
  a: Actor,
  targetX: number,
  targetY: number,
  dt: number,
  accel: number,
) {
  const dx = targetX - a.x;
  const dy = targetY - a.y;
  const m = Math.hypot(dx, dy) || 1;
  a.vx += (dx / m) * accel * dt;
  a.vy += (dy / m) * accel * dt;
}

function tryGrabLooseBall(state: GameState, now: number) {
  // Human must press Block/Steal next to the ball — no auto-board for the locked player.
  const grabbers = state.actors
    .filter((a) => a.id !== state.controlId)
    .map((a) => ({ a, d: dist(a.x, a.y, state.ball.x, state.ball.y) }))
    .filter((g) => g.d < REBOUND_REACH)
    .sort((p, q) => p.d - q.d - (p.a.defense - q.a.defense) * 0.01);
  const best = grabbers[0];
  if (!best) return;
  // AI boards are deliberate — wait until they're truly under it.
  if (best.d > 1.55 && Math.random() > 0.28) return;
  if (best.d > 1.1 && Math.random() > 0.5) return;
  state.ball.loose = false;
  state.ball.inAir = false;
  state.ball.ownerId = best.a.id;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.x = best.a.x;
  state.ball.y = best.a.y;
  resetShotClock(state);
  markPossession(state, now, 700);
  state.message = `${best.a.lastName} boards!`;
  state.messageUntil = now + 900;
  burstFx(state, best.a.x, best.a.y, best.a.side === "you" ? "#fb923c" : "#60a5fa", 10);
}

function tryAerialContest(
  state: GameState,
  now: number,
  tuning: ReturnType<typeof difficultyTuning>,
) {
  if (!state.ball.inAir || state.ball.loose || !state.ball.shooterId) return;
  const shooter = state.actors.find((a) => a.id === state.ball.shooterId);
  // Your green is money — don't tip it in flight. CPU greens can still get swatted.
  if (
    shooter?.id === state.controlId &&
    state.ball.timing != null &&
    state.ball.releaseGreenWidth != null &&
    meterGrade(state.ball.timing, state.ball.releaseGreenWidth) === "green"
  ) {
    return;
  }
  for (const a of state.actors) {
    if (a.id === state.controlId) continue;
    if (shooter && a.side === shooter.side) continue;
    const d = dist(a.x, a.y, state.ball.x, state.ball.y);
    if (d > 2.8) continue;
    const shootSkill =
      shooter != null
        ? (shooter.shooting + shooter.finishing) * 0.5
        : 70;
    const rate =
      0.038 *
      tuning.aiSpeed *
      clamp((a.defense - shootSkill + 40) / 100, 0.55, 1.75);
    if (Math.random() < rate) {
      // Tip into a live loose ball — no teleport.
      state.ball.loose = true;
      state.ball.inAir = false;
      state.ball.ownerId = null;
      state.ball.shooterId = null;
      state.ball.targetBasket = null;
      state.ball.timing = null;
      state.ball.vx = (Math.random() - 0.5) * 8 + a.vx * 0.2;
      state.ball.vy = (Math.random() - 0.5) * 8 + a.vy * 0.2;
      state.ball.x = a.x + (Math.random() - 0.5) * 2;
      state.ball.y = a.y + (Math.random() - 0.5) * 2;
      state.message = `${a.lastName} rejects!`;
      state.messageUntil = now + 1800;
      burstFx(state, a.x, a.y, "#93c5fd", 14);
      burstText(state, a.x, a.y - 3, "BLOCK", "#93c5fd");
      triggerDefenseCallout(state, now, "block");
      if (shooter?.id === state.controlId) beginSlowMo(state, now, 900);
      return;
    }
  }
}

function nearestFoeDist(state: GameState, a: Actor): number {
  let best = 99;
  for (const o of state.actors) {
    if (o.side === a.side) continue;
    best = Math.min(best, dist(a.x, a.y, o.x, o.y));
  }
  return best;
}

function aiThink(
  state: GameState,
  a: Actor,
  dt: number,
  tuning: ReturnType<typeof difficultyTuning>,
  now: number,
) {
  const hasBall = state.ball.ownerId === a.id && !state.ball.loose;
  const attackBasketY = a.side === "you" ? 4 : H - 4;
  const defendBasketY = a.side === "you" ? H - 4 : 4;
  const sf = speedFactor(a);
  const spd = 12.5 * tuning.aiSpeed * sf;
  const ballOwner =
    state.ball.ownerId && !state.ball.loose
      ? state.actors.find((x) => x.id === state.ball.ownerId) ?? null
      : null;
  const teamHasBall = Boolean(
    state.ball.ownerId?.startsWith(a.side) && !state.ball.loose,
  );

  if (state.ball.loose) {
    steerTo(a, state.ball.x, state.ball.y, dt, 14 * tuning.aiSpeed * sf * 6);
    applySpacingSteer(state, a, dt);
    return;
  }

  if (hasBall && !state.ball.inAir) {
    const gap = nearestFoeDist(state, a);
    const rimApproachY = attackBasketY + (a.side === "you" ? 9 : -9);
    const rimDist = dist(a.x, a.y, 25, attackBasketY);
    const inFrontcourt = a.side === "you" ? a.y < HALF - 2 : a.y > HALF + 2;
    const settled = now >= state.possessionReadyAt;
    const shotClockPanic = state.shotClock <= 5;
    const pressure = defensePressure(state, a);
    const roles = teamOffenseRoles(state, a.side);
    const helpCtx = helpDefenseContext(state, a);
    const passTarget = bestPassTarget(state, a);
    const screenerNear =
      roles.screener != null &&
      dist(a.x, a.y, roles.screener.x, roles.screener.y) < 5.5;
    const helperOnBall =
      helpCtx.helper != null &&
      dist(a.x, a.y, helpCtx.helper.x, helpCtx.helper.y) < 5.2;

    // Commit on-ball roles for a beat so they don't sine-wobble.
    if (
      a.offenseRole !== "bring" &&
      a.offenseRole !== "drive" &&
      a.offenseRole !== "hold" &&
      now >= a.offenseUntil
    ) {
      a.offenseRole = "none";
    }

    if (!inFrontcourt || !settled) {
      const advanceY =
        a.side === "you"
          ? clamp(a.y - 16, 16, HALF - 3)
          : clamp(a.y + 16, HALF + 3, H - 16);
      const bringX = clamp(
        25 + (a.x < 25 ? -3 : 3) * 0.4,
        12,
        W - 12,
      );
      setOffenseIntent(a, "bring", bringX, advanceY, now, 900);
      const bringAccel =
        !settled && a.side === "opp" ? spd * 4.6 : spd * 7.4;
      steerTo(a, a.offenseTx, a.offenseTy, dt, bringAccel);
    } else {
      // Help drew — kick to the open man immediately.
      const helpKick =
        passTarget &&
        helpCtx.needed &&
        (helpCtx.openMan?.id === passTarget.id || helperOnBall) &&
        nearestFoeDist(state, passTarget) > 2.6;
      // Prefer feeding a live cut / roll before forcing a contested heat-check.
      const feedCut =
        passTarget &&
        (passTarget.offenseRole === "cut" ||
          passTarget.offenseRole === "roll") &&
        nearestFoeDist(state, passTarget) > 2.4;
      const kickOut =
        passTarget &&
        (passTarget.offenseRole === "spot" ||
          passTarget.offenseRole === "flare" ||
          passTarget.offenseRole === "clear") &&
        nearestFoeDist(state, passTarget) > 3.5 &&
        (pressure.veryClose > 0 || helperOnBall);

      if (
        (helpKick || feedCut || kickOut) &&
        passTarget &&
        Math.random() <
          dt *
            (helpKick ? 3.6 : feedCut ? 2.4 : 1.35) *
            tuning.aiSpeed
      ) {
        doPass(state, a, passTarget);
        applySpacingSteer(state, a, dt);
        return;
      }

      const laneOpen = gap > 3.2 && pressure.veryClose === 0;
      const shouldDrive =
        (laneOpen || screenerNear || a.offenseRole === "drive") &&
        rimDist > 10 &&
        (a.finishing >= 70 || gap > 3.8 || screenerNear);

      if (shouldDrive && a.offenseRole !== "hold") {
        // Drive off the screen or into the open lane — commit ~1.5s.
        if (a.offenseRole !== "drive" || now >= a.offenseUntil) {
          const driveX = screenerNear && roles.screener
            ? clamp(
                roles.screener.x + (25 - roles.screener.x) * 0.35,
                10,
                W - 10,
              )
            : clamp(25 + (a.x - 25) * 0.15, 12, W - 12);
          setOffenseIntent(a, "drive", driveX, rimApproachY, now, 1500);
        }
        steerTo(a, a.offenseTx, a.offenseTy, dt, spd * (screenerNear ? 8.6 : 7.6));
      } else if (pressure.veryClose > 0 && rimDist > 14) {
        // Body-up: create a bit of space toward the weak side, then kick.
        if (a.offenseRole !== "hold" || now >= a.offenseUntil) {
          const weakX = a.x < 25 ? a.x + 5 : a.x - 5;
          setOffenseIntent(
            a,
            "hold",
            clamp(weakX, 8, W - 8),
            clamp(a.y + towardRimSign(a.side) * -2, 8, H - 8),
            now,
            700,
          );
        }
        const holdGap = dist(a.x, a.y, a.offenseTx, a.offenseTy);
        if (holdGap > 1.2) {
          steerTo(a, a.offenseTx, a.offenseTy, dt, spd * 4.2);
        } else {
          a.vx *= 0.55;
          a.vy *= 0.55;
        }
        if (
          passTarget &&
          Math.random() < dt * 1.8 * tuning.aiSpeed
        ) {
          doPass(state, a, passTarget);
          applySpacingSteer(state, a, dt);
          return;
        }
      } else {
        // Patient attack — ease toward the nail / elbow, look for a play.
        if (a.offenseRole !== "hold" || now >= a.offenseUntil) {
          setOffenseIntent(
            a,
            "hold",
            clamp(25 + (a.x < 25 ? -4 : 4), 14, W - 14),
            clamp(elbowSpotY(a.side), 12, H - 12),
            now,
            1100,
          );
        }
        const holdGap = dist(a.x, a.y, a.offenseTx, a.offenseTy);
        if (holdGap > 1.4) {
          steerTo(a, a.offenseTx, a.offenseTy, dt, spd * 5.2);
        } else {
          a.vx *= 0.5;
          a.vy *= 0.5;
        }
      }
    }

    const finishBias = a.finishing / 99;
    const shootBias = a.shooting / 99;
    let shootRate = 0;
    if (settled && (inFrontcourt || shotClockPanic)) {
      if (rimDist < 11) {
        shootRate =
          pressure.veryClose > 0
            ? 0.55 + finishBias * 0.7
            : 1.45 + finishBias * 1.6;
      } else if (rimDist < 16) {
        shootRate =
          pressure.nearest < 2.8
            ? 0.22 + finishBias * 0.3
            : 0.7 + finishBias * 0.95;
      } else if (rimDist < 22) {
        shootRate =
          pressure.nearest < 3.2
            ? 0.06 + shootBias * 0.2
            : 0.24 + shootBias * 0.8;
      } else if (rimDist <= CPU_MAX_SHOT_DIST) {
        shootRate = shotClockPanic
          ? 0.55 + shootBias * 0.4
          : pressure.nearest >= 3.8
            ? 0.05 + shootBias * 0.32
            : 0;
      } else if (shotClockPanic && rimDist < 34) {
        shootRate = 0.35;
      }
    }

    if (shootRate > 0 && Math.random() < dt * shootRate * tuning.aiSpeed) {
      const skill = rimDist < 16 ? a.finishing : a.shooting;
      launchShot(state, a, cpuShotTiming(skill, tuning));
    } else if (
      passTarget &&
      Math.random() <
        dt *
          (pressure.veryClose > 0 ? 0.85 : 0.28) *
          tuning.aiSpeed
    ) {
      if (dist(a.x, a.y, passTarget.x, passTarget.y) < 26) {
        doPass(state, a, passTarget);
      }
    }
    applySpacingSteer(state, a, dt);
    return;
  }

  if (state.ball.inAir) {
    // Crash the glass with purpose — no idle shuffle under the rim.
    if (a.offenseRole !== "crash" || now >= a.offenseUntil) {
      setOffenseIntent(
        a,
        "crash",
        clamp(state.ball.x + (slotLaneX(a.slot) - 25) * 0.25, 6, W - 6),
        clamp(state.ball.y + towardRimSign(a.side) * -1.2, 5, H - 5),
        now,
        1200,
      );
    }
    steerTo(a, a.offenseTx, a.offenseTy, dt, 12 * tuning.aiSpeed * sf * 6.2);
    applySpacingSteer(state, a, dt);
    return;
  }

  if (teamHasBall) {
    const intent = refreshOffenseTarget(a, ballOwner, now, state);
    if (intent.plant) {
      a.vx *= 0.42;
      a.vy *= 0.42;
      if (Math.hypot(a.vx, a.vy) < 2.8) {
        a.vx = 0;
        a.vy = 0;
      }
    } else {
      const accel = intent.sprint ? spd * 8.4 : spd * 6.2;
      steerTo(a, intent.x, intent.y, dt, accel);
    }
  } else if (ballOwner) {
    const assignment = manAssignment(a, state);
    if (!assignment) {
      applySpacingSteer(state, a, dt);
      return;
    }

    const onBall = assignment.id === ballOwner.id;
    const ballFront = ballInDefensiveHalf(a.side, ballOwner);
    const manFront = manInDefensiveHalf(a.side, assignment);
    const meToRim = dist(a.x, a.y, 25, defendBasketY);
    const manToRim = dist(assignment.x, assignment.y, 25, defendBasketY);
    const ballToRim = dist(ballOwner.x, ballOwner.y, 25, defendBasketY);

    // Backcourt / bring-up: drop to a half-court set. Do NOT chase the ball.
    if (!ballFront) {
      const drop = halfCourtDropSpot(a, assignment);
      // If you're still stuck past half toward their rim, sprint back first.
      const stuckUpcourt =
        a.side === "you" ? a.y < HALF - 2 : a.y > HALF + 2;
      steerTo(
        a,
        drop.x,
        drop.y,
        dt,
        spd * (stuckUpcourt ? 10.5 : 7.5),
      );
      applySpacingSteer(state, a, dt);
      return;
    }

    // Ball is in the half court — pick up your man (or wait at the arc for him).
    if (!manFront && !onBall) {
      const gate = halfCourtDropSpot(a, assignment);
      steerTo(a, gate.x, gate.y, dt, spd * 7.2);
      applySpacingSteer(state, a, dt);
      return;
    }

    const camping =
      ballOwner.side === "you" &&
      state.campTimer > 1.2;
    const help = helpDefenseContext(state, ballOwner);
    const blownBy = defenderBeatenBy(a, assignment, defendBasketY);
    const iAmHelper = help.needed && help.helper?.id === a.id;
    const myManDist = dist(a.x, a.y, assignment.x, assignment.y);
    const holdDist = onBall ? GUARD_HOLD_DIST : OFFBALL_HOLD_DIST;
    const handlerSpeed = Math.hypot(ballOwner.vx, ballOwner.vy);
    const idleHandler = handlerSpeed < 2.4;
    const spot = defenseSpot(a, assignment, ballOwner, now, help);
    const gapToSpot = dist(a.x, a.y, spot.x, spot.y);

    // Help dig: sprint off your man and cut off the ball.
    if (iAmHelper) {
      steerTo(a, spot.x, spot.y, dt, spd * 10.2);
      // Light strip chance while helping in the paint.
      const helpDist = dist(a.x, a.y, state.ball.x, state.ball.y);
      if (helpDist < STEAL_REACH - 0.4 && !onBall) {
        const helpSteal =
          (0.32 + (a.defense - 70) / 160) * tuning.aiSpeed;
        if (Math.random() < dt * helpSteal && Math.random() < 0.28) {
          state.ball.ownerId = a.id;
          state.campTimer = 0;
          resetShotClock(state);
          markPossession(state, now);
          state.message = `${a.lastName} helps!`;
          state.messageUntil = now + 1000;
          burstFx(state, a.x, a.y, "#34d399", 14);
          burstText(state, a.x, a.y - 3, "STEAL", "#34d399");
          triggerDefenseCallout(state, now, "steal");
        }
      }
      applySpacingSteer(state, a, dt);
      return;
    }

    // Close enough: plant and shade. Don't keep charging into the handler.
    // (Beaten on-ball defenders still chase — skip the plant.)
    if (!blownBy && !onBall && myManDist <= holdDist + 0.35) {
      const closingOnMan =
        (assignment.x - a.x) * a.vx + (assignment.y - a.y) * a.vy;
      // Kill velocity aimed at the ball handler (stops shove + foot shuffle).
      if (closingOnMan > 0) {
        const mdx = assignment.x - a.x;
        const mdy = assignment.y - a.y;
        const md = Math.hypot(mdx, mdy) || 1;
        const into = closingOnMan / md;
        a.vx -= (mdx / md) * into * 0.85;
        a.vy -= (mdy / md) * into * 0.85;
      }
      // Soft lateral slide only — no full accel into the chest.
      if (gapToSpot > 0.55) {
        steerTo(a, spot.x, spot.y, dt, spd * (idleHandler ? 1.6 : 2.4));
      } else {
        a.vx *= 0.72;
        a.vy *= 0.72;
      }
      // Tiny outward nudge so separation doesn't pin-walk forever.
      if (myManDist < holdDist - 0.15) {
        const ox = a.x - assignment.x;
        const oy = a.y - assignment.y;
        const om = Math.hypot(ox, oy) || 1;
        a.vx += (ox / om) * 10 * dt;
        a.vy += (oy / om) * 10 * dt;
      }
    } else if (!blownBy && onBall && myManDist <= holdDist + 0.35) {
      if (gapToSpot > 0.55) {
        steerTo(a, spot.x, spot.y, dt, spd * (idleHandler ? 1.8 : 2.8));
      } else {
        a.vx *= 0.7;
        a.vy *= 0.7;
      }
    } else {
      const defAccel = blownBy
        ? spd * 10.2
        : onBall
          ? spd * (ballToRim < 20 ? 7.4 : 6.2)
          : help.needed
            ? spd * 7.2
            : spd * 6.4;
      steerTo(a, spot.x, spot.y, dt, defAccel);
    }

    // Steals in the half court — idle / camping handlers get stripped.
    const pressure = defensePressure(state, ballOwner);
    const myDist = dist(a.x, a.y, state.ball.x, state.ball.y);
    const camp = ballOwner.side === "you" ? state.campTimer : 0;
    const stealReach =
      (onBall ? STEAL_REACH : STEAL_REACH - 0.25) +
      (camp > 1.5 ? 0.25 : 0) +
      (idleHandler ? 0.2 : 0);
    const canStrip =
      myDist < stealReach &&
      !blownBy &&
      (onBall || (idleHandler && myDist < STEAL_REACH - 0.5));
    if (canStrip) {
      const idleBoost = idleHandler ? 0.85 + Math.min(1.1, camp * 0.45) : 0;
      const baseRate = onBall ? 0.55 : 0.22;
      const stealRate =
        (baseRate +
          Math.min(1.4, camp * 0.4) +
          (camping ? 0.55 : 0) +
          idleBoost +
          (a.defense - 70) / 140) *
        tuning.aiSpeed;
      if (Math.random() < dt * stealRate) {
        const chance = clamp(
          0.28 +
            (a.defense - ballOwner.handling) / 95 +
            pressure.veryClose * 0.08 +
            Math.min(0.45, camp * 0.14) +
            (idleHandler ? 0.18 : 0),
          idleHandler ? 0.22 : 0.16,
          camp > 2.2 || idleHandler ? 0.82 : 0.58,
        );
        if (Math.random() < chance) {
          state.ball.ownerId = a.id;
          state.campTimer = 0;
          resetShotClock(state);
          markPossession(state, now);
          state.message =
            camp > 1.8 || idleHandler
              ? `${a.lastName} takes it!`
              : `${a.lastName} steals!`;
          state.messageUntil = now + 1000;
          burstFx(state, a.x, a.y, "#34d399", 14);
          burstText(state, a.x, a.y - 3, "STEAL", "#34d399");
          triggerDefenseCallout(state, now, "steal");
        }
      }
    }
  } else {
    // No live ball owner — jog to a spaced slot and plant.
    const jamX = clamp(wingLaneX(a.slot), 8, W - 8);
    const jamY = clamp(a.side === "you" ? HALF + 8 : HALF - 8, 10, H - 10);
    if (dist(a.x, a.y, jamX, jamY) > 1.5) {
      steerTo(a, jamX, jamY, dt, spd * 4.2);
    } else {
      a.vx = 0;
      a.vy = 0;
    }
  }
  applySpacingSteer(state, a, dt);
}

function handleAction(
  state: GameState,
  action: "shoot" | "pass" | "steal" | "block" | "rebound" | "contest",
  now: number,
  tuning: ReturnType<typeof difficultyTuning>,
) {
  const me =
    state.actors.find((a) => a.id === state.controlId && a.side === "you") ??
    state.actors.find((a) => a.side === "you")!;

  // One control: block while the shot is up, otherwise try a steal.
  if (action === "contest") {
    if (state.ball.inAir) {
      handleAction(state, "block", now, tuning);
    } else {
      handleAction(state, "steal", now, tuning);
    }
    return;
  }

  if (action === "shoot") {
    if (
      state.meter.active &&
      state.ball.ownerId === me.id &&
      !state.ball.inAir &&
      !state.ball.loose
    ) {
      const timing = state.meter.t;
      const greenW = state.meter.greenWidth || tuning.greenWidth;
      state.meter.active = false;
      state.meter.holdUntil = now + 1100;
      launchShot(state, me, timing);
      const grade = meterGrade(timing, greenW);
      state.message =
        grade === "green"
          ? `${me.lastName} — money!`
          : grade === "yellow"
            ? "Release · okay"
            : "Release · off";
      state.messageUntil = now + 1600;
      const color =
        grade === "green" ? "#34d399" : grade === "yellow" ? "#fbbf24" : "#f87171";
      burstFx(state, me.x, me.y, color, grade === "green" ? 14 : 8);
      return;
    }
    if (
      state.ball.ownerId === me.id &&
      !state.ball.inAir &&
      !state.ball.loose &&
      !state.meter.active &&
      now >= state.meter.holdUntil
    ) {
      const attackY = me.side === "you" ? 4 : H - 4;
      const distToRim = dist(me.x, me.y, 25, attackY);
      const skill =
        distToRim <= 14
          ? me.finishing
          : distToRim <= 22
            ? me.shooting * 0.65 + me.finishing * 0.35
            : me.shooting;
      // Elite shooters get a wider green; brick specialists get a thin one.
      const elitePad = skill >= 90 ? 1.14 : skill >= 84 ? 1.08 : 1;
      const greenWidth = clamp(
        tuning.greenWidth *
          (0.72 + (skill - 55) / 90) *
          (distToRim > 22 ? 0.85 : distToRim > 14 ? 0.95 : 1.08) *
          elitePad,
        0.05,
        0.3,
      );
      state.meter = {
        active: true,
        t: 0,
        dir: 1,
        startedAt: now,
        holdUntil: 0,
        greenWidth,
      };
      for (const a of state.actors) {
        a.vx = 0;
        a.vy = 0;
      }
      state.message = "Time the meter";
      state.messageUntil = now + 600;
    }
    return;
  }

  if (action === "pass") {
    if (state.meter.active || now < state.meter.holdUntil) return;
    if (state.ball.ownerId === me.id && !state.ball.inAir && !state.ball.loose) {
      const mates = state.actors.filter((t) => t.side === "you" && t.id !== me.id);
      const facing = mates
        .map((t) => {
          const dx = t.x - me.x;
          const dy = t.y - me.y;
          const moveDot = dx * me.vx + dy * me.vy;
          return { t, score: dist(t.x, t.y, me.x, me.y) - (moveDot > 0 ? 4 : 0) };
        })
        .sort((a, b) => a.score - b.score);
      const target = facing[0]?.t ?? mates[0];
      if (target) {
        doPass(state, me, target);
        state.message = `Pass → ${target.lastName}`;
        state.messageUntil = now + 700;
        burstFx(state, target.x, target.y, "#fdba74", 10);
      }
    }
    return;
  }

  if (action === "steal") {
    if (state.meter.active) return;
    if (state.ball.ownerId?.startsWith("opp-") && !state.ball.inAir) {
      const handler = state.actors.find((a) => a.id === state.ball.ownerId)!;
      const d = dist(me.x, me.y, state.ball.x, state.ball.y);
      if (d < STEAL_REACH) {
        const handlerIdle = Math.hypot(handler.vx, handler.vy) < 2.5;
        const chance = clamp(
          0.32 +
            (me.defense - handler.handling) / 95 +
            tuning.stealBonus +
            (d < 2.5 ? 0.1 : 0) +
            (handlerIdle ? 0.16 : 0),
          0.18,
          0.84,
        );
        if (Math.random() < chance) {
          state.ball.ownerId = me.id;
          resetShotClock(state);
          markPossession(state, now);
          state.message = "STEAL!";
          state.messageUntil = now + 1000;
          burstFx(state, me.x, me.y, "#34d399", 16);
          burstText(state, me.x, me.y - 3, "STEAL", "#34d399");
          triggerDefenseCallout(state, now, "steal");
        } else {
          state.message = "Whiff";
          state.messageUntil = now + 500;
        }
      }
      // Out of reach — silent no-op (no "get closer" nag).
    }
    return;
  }

  if (action === "rebound") {
    if (state.meter.active) return;
    if (state.ball.loose) {
      tryPlayerRebound(state, me, now);
    } else {
      state.message = "Ball isn't loose";
      state.messageUntil = now + 500;
    }
    return;
  }

  if (action === "block") {
    if (state.meter.active) return;
    if (state.ball.inAir) {
      // Your green can't be blocked — CPU greens are fair game.
      if (
        state.ball.shooterId === state.controlId &&
        state.ball.timing != null &&
        state.ball.releaseGreenWidth != null &&
        meterGrade(state.ball.timing, state.ball.releaseGreenWidth) === "green"
      ) {
        return;
      }
      const d = dist(me.x, me.y, state.ball.x, state.ball.y);
      if (d < BLOCK_REACH) {
        const shooter = state.actors.find((a) => a.id === state.ball.shooterId);
        const shootSkill =
          shooter != null
            ? (shooter.shooting + shooter.finishing) * 0.5
            : 70;
        const chance = clamp(
          0.26 +
            (me.defense - shootSkill) / 110 +
            tuning.stealBonus * 0.5 +
            (d < 2.2 ? 0.1 : 0),
          0.18,
          0.78,
        );
        if (Math.random() < chance) {
          // Block tips to a live loose ball — camera stays put.
          state.ball.inAir = false;
          state.ball.loose = true;
          state.ball.ownerId = null;
          state.ball.shooterId = null;
          state.ball.targetBasket = null;
          state.ball.timing = null;
          state.ball.vx = (Math.random() - 0.5) * 7 + me.vx * 0.25;
          state.ball.vy = (Math.random() - 0.5) * 7 + me.vy * 0.25;
          state.ball.x = me.x + (Math.random() - 0.5);
          state.ball.y = me.y + (Math.random() - 0.5);
          state.message = "REJECTED!";
          state.messageUntil = now + 1100;
          burstFx(state, me.x, me.y, "#60a5fa", 18);
          burstText(state, me.x, me.y - 3, "BLOCK", "#93c5fd");
          triggerDefenseCallout(state, now, "block");
        } else if (d < 2.8 && Math.random() < 0.55) {
          state.ball.inAir = false;
          state.ball.loose = true;
          state.ball.ownerId = null;
          state.ball.timing = null;
          state.ball.vx = (Math.random() - 0.5) * 5;
          state.ball.vy = (Math.random() - 0.5) * 5;
          state.message = "Tip!";
          state.messageUntil = now + 700;
          burstFx(state, me.x, me.y, "#fdba74", 10);
          triggerCallout(state, "DEFLECTED!", now, 1200);
        } else {
          state.message = "Whiff";
          state.messageUntil = now + 450;
        }
      }
      // Too far — silent.
    }
  }
}

/** Player rebound — only on button press while next to the floating ball. */
function tryPlayerRebound(state: GameState, me: Actor, now: number) {
  const d = dist(me.x, me.y, state.ball.x, state.ball.y);
  if (d > REBOUND_REACH) {
    state.message = "Get next to the ball";
    state.messageUntil = now + 500;
    return;
  }
  state.ball.loose = false;
  state.ball.inAir = false;
  state.ball.ownerId = me.id;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.x = me.x;
  state.ball.y = me.y;
  resetShotClock(state);
  markPossession(state, now, 700);
  state.message = "BOARD!";
  state.messageUntil = now + 900;
  burstFx(state, me.x, me.y, "#fdba74", 14);
  burstText(state, me.x, me.y - 3, "BOARD", "#fdba74");
}

function nearestContest(state: GameState, shooter: Actor): number {
  return state.actors
    .filter((a) => a.side !== shooter.side)
    .reduce((best, a) => Math.min(best, dist(a.x, a.y, shooter.x, shooter.y)), 99);
}

/**
 * CPU release timing — mostly yellow/red. Elite skill earns more greens,
 * but nothing like the old center-aimed auto-greens.
 */
function cpuShotTiming(
  skill: number,
  tuning: ReturnType<typeof difficultyTuning>,
): number {
  const greenW = Math.min(tuning.greenWidth * 0.9, 0.12);
  const z = meterZones(greenW);
  const skillN = clamp((skill - 70) / 30, -1, 1);
  // ~6–18% green, ~40–55% yellow, rest red — skill nudges up.
  const greenChance = clamp(0.07 + skillN * 0.08 + tuning.makeBonus * 0.15, 0.04, 0.2);
  const yellowChance = clamp(0.48 + skillN * 0.1, 0.38, 0.58);
  const roll = Math.random();
  if (roll < greenChance) {
    return z.greenStart + Math.random() * (z.greenEnd - z.greenStart);
  }
  if (roll < greenChance + yellowChance) {
    // Bias toward the outer yellow (harder looks), not hugging green.
    const left = Math.random() < 0.5;
    if (left) {
      return z.yellowStart + Math.random() * Math.max(0.02, z.greenStart - z.yellowStart);
    }
    return z.greenEnd + Math.random() * Math.max(0.02, z.yellowEnd - z.greenEnd);
  }
  // Red — miss the window.
  if (Math.random() < 0.5) {
    return Math.random() * Math.max(0.02, z.yellowStart);
  }
  return z.yellowEnd + Math.random() * Math.max(0.02, 1 - z.yellowEnd);
}

/**
 * Make odds from release context — distance + timing matter a lot; skill helps.
 * Human green is always a make. CPU green is strong but not free.
 */
function shotMakeChance(
  shooter: Actor,
  distance: number,
  contest: number,
  grade: "green" | "yellow" | "red",
  tuning: ReturnType<typeof difficultyTuning>,
  humanShot: boolean,
): number {
  const wideOpen = contest >= 4.2;
  const open = contest >= 3.2;
  const tight = contest < 2.5;
  const atRim = distance <= 9;
  const paint = distance <= 14;
  const mid = !atRim && !paint && distance < THREE_POINT_DIST;
  const three = distance >= THREE_POINT_DIST;

  // Your green — money from anywhere. CPU green is good, not automatic.
  if (grade === "green" && humanShot) return 1;

  const skill = atRim
    ? shooter.finishing
    : paint
      ? shooter.finishing * 0.7 + shooter.shooting * 0.3
      : mid
        ? shooter.shooting * 0.75 + shooter.finishing * 0.25
        : shooter.shooting;
  const skillN = (skill - 70) / 30; // roughly −1…1
  // CPU finishes a notch colder so they don't outshoot a locked-in human.
  const cpuHaircut = humanShot ? 0 : three ? 0.08 : mid ? 0.06 : 0.05;

  let make =
    (atRim ? 0.7 : paint ? 0.56 : mid ? 0.4 : 0.32) +
    skillN * (three ? 0.13 : mid ? 0.11 : 0.09) +
    tuning.makeBonus -
    cpuHaircut;

  if (grade === "green") make += three ? 0.22 : mid ? 0.26 : 0.3;
  else if (grade === "yellow") make += three ? 0.02 : 0.05;
  else make -= three ? 0.3 : mid ? 0.24 : 0.16;

  if (atRim) make += 0.12 + (shooter.finishing - 70) / 240;
  else if (paint) make += 0.05;
  else if (mid) make -= (distance - 14) / 48;
  else make -= 0.06 + (distance - THREE_POINT_DIST) / 26;

  if (wideOpen) make += 0.1;
  else if (open) make += 0.04;
  else if (tight) make -= tuning.contestPenalty + clamp((2.5 - contest) / 4, 0, 0.18);
  else make -= tuning.contestPenalty * 0.5;

  if (grade === "green") {
    // CPU money looks — high%, still missable when contested / deep.
    if (three) return clamp(make, 0.48, 0.82);
    if (mid) return clamp(make, 0.55, 0.88);
    return clamp(make, 0.7, 0.94);
  }
  if (grade === "yellow") {
    if (three) return clamp(make, 0.1, humanShot ? 0.42 : 0.34);
    if (mid) return clamp(make, 0.16, humanShot ? 0.55 : 0.44);
    return clamp(make, 0.28, humanShot ? 0.72 : 0.58);
  }
  // Red: deep chucks rarely fall; elite shooters get a tiny bump, not a bailout.
  if (three) {
    const eliteBump = skill >= 88 ? 0.04 : skill >= 82 ? 0.02 : 0;
    return clamp(make, 0.02, (humanShot ? 0.11 : 0.08) + eliteBump);
  }
  if (mid) return clamp(make, 0.04, humanShot ? 0.18 : 0.14);
  return clamp(make, 0.08, humanShot ? 0.32 : 0.26);
}

function launchShot(state: GameState, shooter: Actor, timing: number) {
  const target: Side = shooter.side === "you" ? "opp" : "you";
  const basketY = target === "opp" ? 4 : H - 4;
  const dx = 25 - shooter.x;
  const dy = basketY - shooter.y;
  const m = Math.hypot(dx, dy) || 1;
  // Cover distance to the hit radius in a fixed sim-time so every shot feels equal.
  const travel = Math.max(1.2, m - SHOT_HIT_RADIUS * 0.85);
  const speed = travel / SHOT_FLIGHT_SEC;
  state.ball.inAir = true;
  state.ball.loose = false;
  state.ball.ownerId = null;
  state.ball.shooterId = shooter.id;
  state.ball.targetBasket = target;
  state.ball.timing = timing;
  state.ball.releaseContest = nearestContest(state, shooter);
  state.ball.releaseDistance = dist(shooter.x, shooter.y, 25, basketY);
  state.ball.vx = (dx / m) * speed;
  state.ball.vy = (dy / m) * speed;
  state.ball.x = shooter.x;
  state.ball.y = shooter.y;
  const human = shooter.id === state.controlId;
  // Human keeps the live meter window. CPU gets a tighter fixed window.
  state.ball.releaseGreenWidth = human
    ? state.meter.greenWidth > 0
      ? state.meter.greenWidth
      : 0.14
    : Math.min(0.11, 0.14 * 0.85); // graded in resolveShot via stored width
  state.meter.active = false;
  // Your shot — brief slow-mo sized for the fixed flight window.
  if (human) {
    beginSlowMo(state, performance.now(), 1200);
  }
}

function doPass(state: GameState, from: Actor, to: Actor) {
  state.ball.ownerId = to.id;
  state.ball.inAir = false;
  state.ball.loose = false;
  state.ball.x = to.x;
  state.ball.y = to.y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.shooterId = null;
  state.ball.targetBasket = null;
  state.ball.timing = null;
  state.ball.releaseContest = null;
  state.ball.releaseDistance = null;
  state.ball.releaseGreenWidth = null;
  void from;
}

function resolveShot(
  state: GameState,
  now: number,
  tuning: ReturnType<typeof difficultyTuning>,
) {
  const shooter = state.actors.find((a) => a.id === state.ball.shooterId);
  if (!shooter) {
    state.ball.inAir = false;
    state.ball.loose = true;
    state.ball.ownerId = null;
    return;
  }
  const basketY = state.ball.targetBasket === "opp" ? 4 : H - 4;
  const distance =
    state.ball.releaseDistance ?? dist(shooter.x, shooter.y, 25, basketY);
  const contest = state.ball.releaseContest ?? nearestContest(state, shooter);

  const timing = state.ball.timing ?? 0.5;
  const greenW =
    state.ball.releaseGreenWidth ?? state.meter.greenWidth ?? tuning.greenWidth;
  const grade = meterGrade(timing, greenW);
  const perfect = grade === "green";
  const wasYourShot = shooter.id === state.controlId;
  const make = shotMakeChance(
    shooter,
    distance,
    contest,
    grade,
    tuning,
    wasYourShot,
  );
  state.ball.inAir = false;
  state.ball.shooterId = null;
  state.ball.targetBasket = null;
  state.ball.timing = null;
  state.ball.releaseContest = null;
  state.ball.releaseDistance = null;
  state.ball.releaseGreenWidth = null;

  // Park the rock on the rim spot so the last frame reads as through-the-hoop / iron.
  state.ball.x = 25;
  state.ball.y = basketY;
  state.ball.vx = 0;
  state.ball.vy = 0;

  if (Math.random() < make) {
    const three = isThreePointer(distance);
    const points = three ? 3 : 2;
    if (shooter.side === "you") state.youScore += points;
    else state.oppScore += points;
    burstFx(state, 25, basketY, "#fb923c", three ? 28 : 20);
    burstText(
      state,
      25,
      basketY - 2,
      three ? "THREE" : "SWISH",
      "#fff7ed",
    );
    resetAfterScore(state, shooter.side, { points, three });
  } else {
    // Rim bounce — live loose ball for a contested rebound. Camera stays.
    // No score-pulse / banner flash on misses — that flash is make-only.
    state.scorePulseUntil = 0;
    state.callout = null;
    state.lastScorer = null;
    const rimSide = Math.random() < 0.5 ? -1 : 1;
    const scatterX = 25 + rimSide * (2.5 + Math.random() * 7);
    const scatterY =
      basketY +
      (basketY < H / 2 ? 1 : -1) * (3 + Math.random() * 8) +
      (Math.random() - 0.5) * 4;
    state.ball.loose = true;
    state.ball.ownerId = null;
    state.ball.x = clamp(scatterX, 3, W - 3);
    state.ball.y = clamp(scatterY, 3, H - 3);
    state.ball.vx = rimSide * (2.5 + Math.random() * 5) + (Math.random() - 0.5) * 1.5;
    state.ball.vy =
      (basketY < H / 2 ? 1 : -1) * (2 + Math.random() * 4.5) + (Math.random() - 0.5) * 2;
    state.message = perfect ? "Rimmed out!" : "Off the iron";
    state.messageUntil = now + (wasYourShot ? 2200 : 1100);
    if (wasYourShot) beginSlowMo(state, now, 1000);
  }
}

function updateCamera(state: GameState, dt: number) {
  const controlled = state.actors.find((a) => a.id === state.controlId);
  if (!controlled) return;
  // Sideline 3D camera: pan along the court length, ease across the lane.
  const halfAlong = VIEW_H / 2;
  const targetLane = clamp(controlled.x * 0.35 + 25 * 0.65, 16, W - 16);
  const targetAlong = clamp(controlled.y, halfAlong, H - halfAlong);
  const lerp = 1 - Math.exp(-4.2 * dt);
  state.camX += (targetLane - state.camX) * lerp;
  state.camY += (targetAlong - state.camY) * lerp;
}

function stepFx(state: GameState, dt: number) {
  for (const p of state.fx) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.text ? 2 : 18) * dt;
    p.life -= dt;
  }
  state.fx = state.fx.filter((p) => p.life > 0);
}

function separateActors(actors: Actor[], ballOwnerId: string | null = null) {
  const owner = ballOwnerId
    ? actors.find((p) => p.id === ballOwnerId) ?? null
    : null;
  const ownerIdle =
    owner != null && Math.hypot(owner.vx, owner.vy) < 2.6;

  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < actors.length; i++) {
      for (let j = i + 1; j < actors.length; j++) {
        const a = actors[i]!;
        const b = actors[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.0001) {
          dx = pass % 2 === 0 ? 0.25 : -0.25;
          dy = pass % 2 === 0 ? -0.2 : 0.2;
          d = Math.hypot(dx, dy);
        }
        if (d >= MIN_SEPARATION) continue;
        const nx = dx / d;
        const ny = dy / d;
        // Idle handler shouldn't get walked backward — shove the defender out.
        let pushA = 0.5;
        let pushB = 0.5;
        if (ballOwnerId === a.id) {
          pushA = ownerIdle ? 0.12 : 0.32;
          pushB = ownerIdle ? 0.88 : 0.68;
        } else if (ballOwnerId === b.id) {
          pushA = ownerIdle ? 0.88 : 0.68;
          pushB = ownerIdle ? 0.12 : 0.32;
        }
        const overlap = MIN_SEPARATION - d;
        a.x = clamp(a.x - nx * overlap * pushA, PLAYER_R + 0.4, W - PLAYER_R - 0.4);
        a.y = clamp(a.y - ny * overlap * pushA, PLAYER_R + 0.4, H - PLAYER_R - 0.4);
        b.x = clamp(b.x + nx * overlap * pushB, PLAYER_R + 0.4, W - PLAYER_R - 0.4);
        b.y = clamp(b.y + ny * overlap * pushB, PLAYER_R + 0.4, H - PLAYER_R - 0.4);
        const relVx = b.vx - a.vx;
        const relVy = b.vy - a.vy;
        const closing = relVx * nx + relVy * ny;
        if (closing < 0) {
          const dampA =
            ballOwnerId === a.id ? (ownerIdle ? 0.12 : 0.28) : ownerIdle ? 0.72 : 0.55;
          const dampB =
            ballOwnerId === b.id ? (ownerIdle ? 0.12 : 0.28) : ownerIdle ? 0.72 : 0.55;
          a.vx += nx * closing * dampA;
          a.vy += ny * closing * dampA;
          b.vx -= nx * closing * dampB;
          b.vy -= ny * closing * dampB;
        }
      }
    }
  }
}

/** Street-park hoop: padded pole, white board, bright rim, white net. */
const woodTile = typeof Image !== "undefined" ? new Image() : null;
const crowdStrip = typeof Image !== "undefined" ? new Image() : null;
let woodReady = false;
let crowdReady = false;
if (woodTile) {
  woodTile.onload = () => {
    woodReady = true;
  };
  woodTile.src = "/court-call/court-wood-tile.jpg";
}
if (crowdStrip) {
  crowdStrip.onload = () => {
    crowdReady = true;
  };
  crowdStrip.src = "/court-call/park-crowd-strip.jpg";
}

function drawHoop3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  screenW: number,
  screenH: number,
  alongY: number,
  netDir: 1 | -1,
  active: boolean,
  pulse: number,
) {
  const lane = 25;
  // Post just outside; short nearly-horizontal arm into a court-facing board.
  const rimAlong = alongY;
  const boardAlong = alongY - netDir * 1.15;
  const outsideAlong = alongY - netDir * 5.6;
  const rimH = RIM_H;
  const boardH = 13.0;
  // Arm leaves the post near board height so the post stays vertical, not diagonal.
  const poleH = boardH + 0.55;

  const rim = projectCourt(lane, rimAlong, cam, screenW, screenH, rimH);
  const poleBase = projectCourt(lane, outsideAlong, cam, screenW, screenH, 0);
  const poleTop = projectCourt(lane, outsideAlong, cam, screenW, screenH, poleH);
  const armEnd = projectCourt(lane, boardAlong, cam, screenW, screenH, boardH + 0.2);
  const armBend = projectCourt(
    lane,
    outsideAlong + netDir * (Math.abs(boardAlong - outsideAlong) * 0.55),
    cam,
    screenW,
    screenH,
    poleH - 0.15,
  );
  if (!rim || !poleBase || !poleTop || !armEnd || !armBend) return;

  // Court-facing backboard: plane of constant `along`, spanning lane × height.
  const boardHalfW = 3.15;
  const boardHalfH = 1.85;
  const boardCorners = [
    projectCourt(lane - boardHalfW, boardAlong, cam, screenW, screenH, boardH + boardHalfH),
    projectCourt(lane + boardHalfW, boardAlong, cam, screenW, screenH, boardH + boardHalfH),
    projectCourt(lane + boardHalfW, boardAlong, cam, screenW, screenH, boardH - boardHalfH),
    projectCourt(lane - boardHalfW, boardAlong, cam, screenW, screenH, boardH - boardHalfH),
  ];
  const targetHalfW = boardHalfW * 0.42;
  const targetHalfH = boardHalfH * 0.4;
  const targetCorners = [
    projectCourt(lane - targetHalfW, boardAlong, cam, screenW, screenH, boardH + targetHalfH * 0.15),
    projectCourt(lane + targetHalfW, boardAlong, cam, screenW, screenH, boardH + targetHalfH * 0.15),
    projectCourt(lane + targetHalfW, boardAlong, cam, screenW, screenH, boardH - targetHalfH * 1.05),
    projectCourt(lane - targetHalfW, boardAlong, cam, screenW, screenH, boardH - targetHalfH * 1.05),
  ];
  if (boardCorners.some((p) => !p) || targetCorners.some((p) => !p)) return;

  const s = rim.scale;
  const poleScale = poleBase.scale;

  // Ground pad outside the court
  ctx.fillStyle = "rgba(15,23,42,0.4)";
  ctx.beginPath();
  ctx.ellipse(
    poleBase.x,
    poleBase.y + poleScale * 0.15,
    poleScale * 1.35,
    poleScale * 0.45,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.ellipse(
    poleBase.x,
    poleBase.y,
    poleScale * 0.85,
    poleScale * 0.32,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Vertical post only (same alongY, height changes)
  ctx.strokeStyle = "#e8eef5";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(6, poleScale * 0.7);
  ctx.beginPath();
  ctx.moveTo(poleBase.x, poleBase.y);
  ctx.lineTo(poleTop.x, poleTop.y);
  ctx.stroke();

  // Padding wrap on the lower post
  const padTop = projectCourt(lane, outsideAlong, cam, screenW, screenH, 4.2);
  if (padTop) {
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = Math.max(9, poleScale * 1.05);
    ctx.beginPath();
    ctx.moveTo(poleBase.x, poleBase.y - poleScale * 0.2);
    ctx.lineTo(padTop.x, padTop.y);
    ctx.stroke();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = Math.max(5, poleScale * 0.55);
    ctx.beginPath();
    ctx.moveTo(poleBase.x, poleBase.y - poleScale * 0.2);
    ctx.lineTo(padTop.x, padTop.y);
    ctx.stroke();
  }

  // Short arm — mostly horizontal into the board with a slight bend
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = Math.max(5, s * 0.5);
  ctx.beginPath();
  ctx.moveTo(poleTop.x, poleTop.y);
  ctx.quadraticCurveTo(armBend.x, armBend.y, armEnd.x, armEnd.y);
  ctx.stroke();

  // Backboard facing the floor (projected quad)
  const boardPts = boardCorners as Array<{ x: number; y: number }>;
  ctx.fillStyle = active ? "#f8fafc" : "#e2e8f0";
  fillProjectedPoly(ctx, boardPts);
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = Math.max(2, s * 0.14);
  strokeProjectedPoly(ctx, boardPts);
  ctx.strokeStyle = active ? "#ef4444" : "#f87171";
  ctx.lineWidth = Math.max(2.4, s * 0.18);
  strokeProjectedPoly(ctx, targetCorners as Array<{ x: number; y: number }>);

  // Rim brace from lower board center to ring
  const brace = projectCourt(lane, boardAlong, cam, screenW, screenH, boardH - boardHalfH * 0.55);
  if (brace) {
    ctx.strokeStyle = "#ea580c";
    ctx.lineWidth = Math.max(2.5, s * 0.28);
    ctx.beginPath();
    ctx.moveTo(brace.x, brace.y);
    ctx.lineTo(rim.x, rim.y);
    ctx.stroke();
  }

  // Rim as a horizontal court-plane circle so it faces the same way as the board.
  const rimRadius = 1.85 * (active ? pulse : 1);
  const rimRing: Array<{ x: number; y: number; depth: number; scale: number }> = [];
  const rimSteps = 28;
  for (let i = 0; i < rimSteps; i++) {
    const a = (i / rimSteps) * Math.PI * 2;
    // Circle in the floor plane: lane × along at constant rim height.
    const p = projectCourt(
      lane + Math.cos(a) * rimRadius,
      rimAlong + Math.sin(a) * rimRadius,
      cam,
      screenW,
      screenH,
      rimH,
    );
    if (p) rimRing.push(p);
  }
  if (rimRing.length >= 8) {
    ctx.strokeStyle = active ? "#fb923c" : "#ea580c";
    ctx.lineWidth = Math.max(3.5, s * 0.38);
    ctx.lineJoin = "round";
    strokeProjectedPoly(
      ctx,
      rimRing.map((p) => ({ x: p.x, y: p.y })),
    );
  }

  // Net hangs down from projected rim points into the court
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = Math.max(1.2, s * 0.12);
  const netSamples = 10;
  for (let i = 0; i < netSamples; i++) {
    const a = (i / netSamples) * Math.PI * 2;
    const top = projectCourt(
      lane + Math.cos(a) * rimRadius * 0.92,
      rimAlong + Math.sin(a) * rimRadius * 0.92,
      cam,
      screenW,
      screenH,
      rimH,
    );
    const mid = projectCourt(
      lane + Math.cos(a) * rimRadius * 0.45,
      rimAlong + Math.sin(a) * rimRadius * 0.45 + netDir * 0.35,
      cam,
      screenW,
      screenH,
      rimH - 1.1,
    );
    const bot = projectCourt(
      lane + Math.cos(a) * rimRadius * 0.22,
      rimAlong + Math.sin(a) * rimRadius * 0.22 + netDir * 0.7,
      cam,
      screenW,
      screenH,
      rimH - 2.4,
    );
    if (!top || !mid || !bot) continue;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(mid.x, mid.y, bot.x, bot.y);
    ctx.stroke();
  }
}

function drawCourt(
  canvas: HTMLCanvasElement,
  state: GameState,
  now: number,
  you: CourtSquad,
  opp: CourtSquad,
  intro: boolean,
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW < 10 || cssH < 10) return;
  if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cam: Camera3D = { along: state.camY, lane: state.camX };

  // Landscape sky
  const sky = ctx.createLinearGradient(0, 0, 0, cssH);
  sky.addColorStop(0, "#7dd3fc");
  sky.addColorStop(0.45, "#bae6fd");
  sky.addColorStop(1, "#334155");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, cssW, cssH);

  // Far crowd billboard
  if (crowdReady && crowdStrip) {
    const far = projectCourt(48, state.camY, cam, cssW, cssH, 8);
    if (far) {
      const ch = Math.max(70, far.scale * 14);
      const cw = cssW * 1.15;
      ctx.globalAlpha = 0.88;
      ctx.drawImage(crowdStrip, far.x - cw / 2, far.y - ch * 0.85, cw, ch);
      ctx.globalAlpha = 1;
    }
  }

  // Ground apron
  const apron = projectGroundPoly(
    [
      [-8, -10],
      [W + 8, -10],
      [W + 8, H + 10],
      [-8, H + 10],
    ],
    cam,
    cssW,
    cssH,
  );
  if (apron) {
    ctx.fillStyle = "#3f3f46";
    fillProjectedPoly(ctx, apron);
  }

  // Court slab
  const slab = projectGroundPoly(
    [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ],
    cam,
    cssW,
    cssH,
  );
  if (slab) {
    if (woodReady && woodTile) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(slab[0]!.x, slab[0]!.y);
      for (let i = 1; i < slab.length; i++) ctx.lineTo(slab[i]!.x, slab[i]!.y);
      ctx.closePath();
      ctx.clip();
      const pattern = ctx.createPattern(woodTile, "repeat");
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, cssW, cssH);
      }
      ctx.fillStyle = "rgba(194, 92, 28, 0.35)";
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.restore();
    } else {
      ctx.fillStyle = "#c2410c";
      fillProjectedPoly(ctx, slab);
    }

    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = 2.5;
    strokeProjectedPoly(ctx, slab);
  }

  // Center line
  const midA = projectCourt(0, H / 2, cam, cssW, cssH);
  const midB = projectCourt(W, H / 2, cam, cssW, cssH);
  if (midA && midB) {
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    strokeProjectedLine(ctx, midA, midB);
  }

  // Center circle (approx as projected ellipse via samples)
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 40; i++) {
    const ang = (i / 40) * Math.PI * 2;
    const p = projectCourt(
      25 + Math.cos(ang) * 6,
      H / 2 + Math.sin(ang) * 6,
      cam,
      cssW,
      cssH,
    );
    if (!p) continue;
    if (!started) {
      ctx.moveTo(p.x, p.y);
      started = true;
    } else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();

  // Keys
  const keyPolys: Array<Array<[number, number]>> = [
    [
      [16, 0],
      [34, 0],
      [34, 19],
      [16, 19],
    ],
    [
      [16, H - 19],
      [34, H - 19],
      [34, H],
      [16, H],
    ],
  ];
  for (const corners of keyPolys) {
    const poly = projectGroundPoly(corners, cam, cssW, cssH);
    if (!poly) continue;
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    fillProjectedPoly(ctx, poly);
    ctx.strokeStyle = "rgba(255,255,255,0.88)";
    ctx.lineWidth = 2;
    strokeProjectedPoly(ctx, poly);
  }

  // 3pt arcs + short corner rails (sampled)
  for (const [cy, flip] of [
    [4, 1],
    [H - 4, -1],
  ] as const) {
    const r = THREE_POINT_R;
    // Corner rails where the arc would leave the sideline.
    const cornerX = Math.min(W / 2 - 0.8, Math.sqrt(Math.max(0.5, r * r - 3.2 * 3.2)));
    const railEndY = cy + flip * 3.2;
    const leftRail = projectGroundPoly(
      [
        [25 - cornerX, cy],
        [25 - cornerX, railEndY],
      ],
      cam,
      cssW,
      cssH,
    );
    const rightRail = projectGroundPoly(
      [
        [25 + cornerX, cy],
        [25 + cornerX, railEndY],
      ],
      cam,
      cssW,
      cssH,
    );
    ctx.strokeStyle = "rgba(255,255,255,0.82)";
    ctx.lineWidth = 2.2;
    if (leftRail && leftRail.length >= 2) {
      strokeProjectedLine(ctx, leftRail[0]!, leftRail[1]!);
    }
    if (rightRail && rightRail.length >= 2) {
      strokeProjectedLine(ctx, rightRail[0]!, rightRail[1]!);
    }

    ctx.beginPath();
    let on = false;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const ang =
        flip > 0
          ? Math.PI * 0.08 + t * (Math.PI - 0.16)
          : Math.PI + 0.08 + t * (Math.PI - 0.16);
      const px = 25 + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      // Keep the arc inside the sidelines; corners use the rails above.
      if (px < 25 - cornerX || px > 25 + cornerX) continue;
      const p = projectCourt(px, py, cam, cssW, cssH);
      if (!p) continue;
      if (!on) {
        ctx.moveTo(p.x, p.y);
        on = true;
      } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  // Shot clock on paint
  const offense = possessionSide(state);
  if (offense && !intro && !state.over) {
    const atTop = offense === "you";
    const clockPt = projectCourt(25, atTop ? 9 : H - 9, cam, cssW, cssH, 0.2);
    if (clockPt) {
      const sec = Math.ceil(Math.max(0, state.shotClock - 1e-6));
      const urgent = sec <= 6;
      ctx.save();
      ctx.globalAlpha = urgent ? 0.95 : 0.4;
      ctx.fillStyle = urgent ? "#ef4444" : "#f8fafc";
      ctx.font = `bold ${Math.max(22, Math.round(clockPt.scale * 3.2))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(sec), clockPt.x, clockPt.y);
      ctx.restore();
    }
  }

  const hoopPulse =
    state.ball.inAir && state.ball.targetBasket
      ? 1 + Math.sin(now / 80) * 0.12
      : 1;
  drawHoop3D(
    ctx,
    cam,
    cssW,
    cssH,
    4,
    1,
    state.ball.targetBasket === "opp" && state.ball.inAir,
    hoopPulse,
  );
  drawHoop3D(
    ctx,
    cam,
    cssW,
    cssH,
    H - 4,
    -1,
    state.ball.targetBasket === "you" && state.ball.inAir,
    hoopPulse,
  );

  if (intro) {
    for (let i = 0; i < 4; i++) {
      const ay = 48 - i * 8;
      const ap = projectCourt(25, ay, cam, cssW, cssH, 0.5);
      if (!ap) continue;
      ctx.globalAlpha = 0.35 + i * 0.14;
      ctx.fillStyle = i % 2 === 0 ? "#fb923c" : "#fdba74";
      ctx.beginPath();
      ctx.moveTo(ap.x, ap.y - 1.2 * ap.scale);
      ctx.lineTo(ap.x - 1.4 * ap.scale, ap.y + 0.8 * ap.scale);
      ctx.lineTo(ap.x + 1.4 * ap.scale, ap.y + 0.8 * ap.scale);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const youBadge = projectCourt(10, 70, cam, cssW, cssH, 0.4);
    const oppBadge = projectCourt(40, 24, cam, cssW, cssH, 0.4);
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    if (youBadge) {
      ctx.fillStyle = "#ffedd5";
      ctx.fillText(`${you.year} ${you.team.abbreviation}`, youBadge.x, youBadge.y);
    }
    if (oppBadge) {
      ctx.fillStyle = "#dbeafe";
      ctx.fillText(`${opp.year} ${opp.team.abbreviation}`, oppBadge.x, oppBadge.y);
    }
  }

  // Depth-sort players + ball + ref for true 3D occlusion
  type DrawItem =
    | { kind: "actor"; a: Actor; p: NonNullable<ReturnType<typeof projectCourt>> }
    | {
        kind: "ball";
        p: NonNullable<ReturnType<typeof projectCourt>>;
        r: number;
        spin: number;
        lift: number | null;
        gx: number;
        gy: number;
      }
    | { kind: "ref"; p: NonNullable<ReturnType<typeof projectCourt>> };

  const items: DrawItem[] = [];
  for (const a of state.actors) {
    const p = projectCourt(a.x, a.y, cam, cssW, cssH, 0);
    if (!p) continue;
    if (p.x < -80 || p.x > cssW + 80 || p.y < -80 || p.y > cssH + 120) continue;
    items.push({ kind: "actor", a, p });
  }
  {
    const rp = projectCourt(state.ref.x, state.ref.y, cam, cssW, cssH, 0);
    if (
      rp &&
      rp.x >= -80 &&
      rp.x <= cssW + 80 &&
      rp.y >= -80 &&
      rp.y <= cssH + 120
    ) {
      items.push({ kind: "ref", p: rp });
    }
  }
  {
    // Possessed ball is drawn inside the handler sprite (hand over ball).
    // Only loose / shot balls are separate depth-sorted props.
    const freeBall = state.ball.loose || state.ball.inAir || !state.ball.ownerId;
    if (freeBall) {
      let ballH = 0.9;
      if (state.tipOff) {
        if (state.tipOff.phase === "toss" || state.tipOff.phase === "grab") {
          ballH = Math.max(1.4, state.ball.vy || 1.4);
        } else {
          // Held by the ref on the sideline during howto / mash / walk.
          ballH = 1.6;
        }
      } else if (state.ball.inAir) {
        ballH = shotBallHeight(state.ball);
      }
      const p = projectCourt(state.ball.x, state.ball.y, cam, cssW, cssH, ballH);
      if (p) {
        // Slightly bigger at the apex so the arc pops.
        const arcBoost =
          state.ball.inAir && state.ball.releaseDistance
            ? 1 + Math.sin(clamp(1 - dist(state.ball.x, state.ball.y, 25, state.ball.targetBasket === "opp" ? 4 : H - 4) / Math.max(6, state.ball.releaseDistance), 0, 1) * Math.PI) * 0.12
            : 1;
        const ballScale = (state.ball.inAir ? 1.12 : 1.08) * arcBoost;
        items.push({
          kind: "ball",
          p,
          r: BALL_R * p.scale * 0.55 * ballScale,
          spin: now / 140,
          lift: null,
          gx: state.ball.x,
          gy: state.ball.y,
        });
      }
    }
  }
  items.sort((a, b) => b.p.depth - a.p.depth);

  for (const item of items) {
    if (item.kind === "ball") {
      drawBasketball(ctx, item.p.x, item.p.y, item.r, item.spin);
      continue;
    }
    if (item.kind === "ref") {
      const { p } = item;
      const r = state.ref;
      const speed = Math.hypot(r.vx, r.vy);
      let pose: SpritePose = "idle";
      if (now < r.whistleUntil) pose = "whistle";
      else if (now < r.tossUntil) pose = "toss";
      else if (speed > 2.8) pose = "run";
      drawCourtCallSprite(ctx, {
        x: p.x,
        y: p.y,
        scale: p.scale * 0.92,
        dna: r.dna,
        jersey: "#f8fafc",
        jerseyDark: "#d4d4d8",
        shorts: "#171717",
        faceX: r.faceX,
        faceY: r.faceY,
        vx: r.vx,
        vy: r.vy,
        now,
        controlled: false,
        lastName: "REF",
        labelColor: "#fafafa",
        phaseOffset: r.dna.seed * 0.0017,
        pose,
        faceLive: r.faceLive,
        outfit: "ref",
        volumetric: true,
      });
      continue;
    }
    const { a, p } = item;
    const youSide = a.side === "you";
    const speed = Math.hypot(a.vx, a.vy);
    const releasing =
      (state.meter.active && state.ball.ownerId === a.id) ||
      (state.ball.inAir && state.ball.shooterId === a.id) ||
      (now < state.meter.holdUntil && state.ball.shooterId === a.id);
    const tipJumper =
      state.tipOff &&
      (a.id === state.tipOff.youId || a.id === state.tipOff.oppId);
    const tipActive =
      tipJumper &&
      (state.tipOff!.phase === "howto" ||
        state.tipOff!.phase === "mash" ||
        state.tipOff!.phase === "walk");
    const tipJumping =
      tipJumper &&
      (state.tipOff!.phase === "toss" || state.tipOff!.phase === "grab");
    const pose: SpritePose =
      releasing || tipJumping
        ? "shoot"
        : tipActive
          ? "toss"
          : speed > 2.8
            ? "run"
            : "idle";
    // Locked player: slow yellow pulse like the Let's Ball button.
    const youPulse =
      a.id === state.controlId
        ? 0.55 + (Math.sin(now / 520) * 0.5 + 0.5) * 0.45
        : 1;
    const youLabel =
      a.id === state.controlId
        ? `rgba(250, 204, 21, ${youPulse.toFixed(3)})`
        : youSide
          ? "#ffedd5"
          : "#f8fafc";
    const handling =
      state.ball.ownerId === a.id && !state.ball.loose && !state.ball.inAir;
    let ballVisual: {
      x: number;
      y: number;
      r: number;
      spin: number;
      lift: number;
      groundX: number;
      groundY: number;
      handSide: -1 | 1;
    } | null = null;
    if (handling) {
      const lift = dribbleLift(now);
      const bp = projectCourt(
        state.ball.x,
        state.ball.y,
        cam,
        cssW,
        cssH,
        dribbleBallHeight(now),
      );
      const ground = projectCourt(state.ball.x, state.ball.y, cam, cssW, cssH, 0);
      if (bp) {
        const bounceSquash = 1 - (1 - lift) * 0.14;
        ballVisual = {
          x: bp.x - p.x,
          y: bp.y - p.y,
          r: BALL_R * bp.scale * 0.55 * bounceSquash,
          spin: now / 280,
          lift,
          groundX: ground ? ground.x - p.x : bp.x - p.x,
          groundY: ground ? ground.y - p.y : bp.y - p.y + 12,
          handSide: state.ball.dribbleHand,
        };
      }
    }
    drawCourtCallSprite(ctx, {
      x: p.x,
      y: p.y,
      scale: p.scale * 0.98,
      dna: a.dna,
      jersey: youSide ? "#f59e0b" : "#f8fafc",
      jerseyDark: youSide ? "#b45309" : "#cbd5e1",
      shorts: youSide ? "#1e3a8a" : "#e2e8f0",
      faceX: a.faceX,
      faceY: a.faceY,
      vx: a.vx,
      vy: a.vy,
      now,
      controlled: a.id === state.controlId,
      lastName: a.lastName,
      labelColor: youLabel,
      phaseOffset: a.dna.seed * 0.0017,
      pose,
      faceLive: a.faceLive,
      volumetric: true,
      ballVisual,
    });
  }

  for (const fx of state.fx) {
    const sp = projectCourt(fx.x, fx.y, cam, cssW, cssH, fx.text ? 2.5 : 1);
    if (!sp) continue;
    const alpha = clamp(fx.life / fx.maxLife, 0, 1);
    ctx.globalAlpha = alpha;
    if (fx.text) {
      ctx.font = `bold ${Math.max(14, Math.round(sp.scale * 2.2))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.text, sp.x, sp.y);
    } else {
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, fx.size * sp.scale * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (now < state.scorePulseUntil) {
    const pulseLen = state.callout ? 1400 : 900;
    const t = (state.scorePulseUntil - now) / pulseLen;
    ctx.globalAlpha = clamp(t, 0, 0.75);
    ctx.fillStyle =
      state.lastScorer === "you"
        ? "rgba(249,115,22,0.35)"
        : "rgba(59,130,246,0.35)";
    ctx.fillRect(0, cssH * 0.35, cssW, cssH * 0.2);
    ctx.globalAlpha = 1;
  }

  // Huge make / D callout — screen-space, ghosted like broadcast / arcade games.
  if (state.callout && now < state.callout.until) {
    const c = state.callout;
    const dur = Math.max(1, c.until - c.startedAt);
    const u = clamp((now - c.startedAt) / dur, 0, 1);
    // Pop in hard, settle, then fade out.
    let scale: number;
    let alpha: number;
    if (u < 0.12) {
      const k = u / 0.12;
      scale = 2.6 - k * 1.35;
      alpha = k;
    } else if (u < 0.28) {
      const k = (u - 0.12) / 0.16;
      scale = 1.25 - k * 0.18;
      alpha = 1;
    } else if (u < 0.72) {
      scale = 1.07 + Math.sin(now / 55) * 0.025;
      alpha = 1;
    } else {
      const k = (u - 0.72) / 0.28;
      scale = 1.05 + k * 0.35;
      alpha = 1 - k;
    }
    const shake =
      u < 0.35 ? Math.sin(now / 18) * (8 * (1 - u / 0.35)) : Math.sin(now / 40) * 1.5;
    const cx = cssW * 0.5 + shake;
    const cy = cssH * 0.42;
    const lines = c.text.split("\n");
    const lineCount = Math.max(1, lines.length);
    // Slightly smaller when stacked so long phrases stay in frame.
    const fontPx =
      Math.max(36, Math.min(cssW * (lineCount > 1 ? 0.11 : 0.14), cssH * 0.15)) *
      scale *
      (lineCount > 1 ? 0.92 : 1);
    const lineGap = fontPx * 0.92;
    const startY = cy - ((lineCount - 1) * lineGap) / 2;

    const paintLines = (
      draw: (line: string, x: number, y: number) => void,
      ox = 0,
      oy = 0,
    ) => {
      for (let i = 0; i < lineCount; i++) {
        draw(lines[i]!, cx + ox, startY + i * lineGap + oy);
      }
    };

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 italic ${fontPx}px "Arial Black", "Impact", system-ui, sans-serif`;

    const fill = c.color ?? "#ffffff";
    const isRed = fill.toLowerCase().includes("f87") || fill === "#f87171";

    // Motion-ghost trail (offset silhouettes behind the hit).
    const ghosts = [
      { dx: -fontPx * 0.14, dy: fontPx * 0.04, a: 0.18 },
      { dx: -fontPx * 0.08, dy: fontPx * 0.02, a: 0.28 },
      { dx: fontPx * 0.1, dy: -fontPx * 0.03, a: 0.16 },
    ];
    for (const g of ghosts) {
      ctx.globalAlpha = alpha * g.a;
      ctx.fillStyle = fill;
      paintLines((line, x, y) => ctx.fillText(line, x, y), g.dx, g.dy);
    }

    // Soft dark outline so it pops on bright wood.
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = Math.max(4, fontPx * 0.06);
    ctx.lineJoin = "round";
    paintLines((line, x, y) => ctx.strokeText(line, x, y));

    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    paintLines((line, x, y) => ctx.fillText(line, x, y));

    // Speck highlight — warm on makes/D, brighter red on violations.
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillStyle = isRed ? "#fecaca" : "#ffedd5";
    paintLines(
      (line, x, y) => ctx.fillText(line, x, y),
      -fontPx * 0.015,
      -fontPx * 0.02,
    );
    ctx.restore();
  } else if (state.callout && now >= state.callout.until) {
    state.callout = null;
  }
}
