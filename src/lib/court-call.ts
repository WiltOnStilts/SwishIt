import type { CourtPos, LineupPlayer } from "@/lib/season";
import { canPlaySlot } from "@/lib/season";

export type CourtDifficulty = "easy" | "normal" | "hard";

export type CourtFormat = 1 | 2 | 3 | 4 | 5;

/** Which lineup slots are active for each blacktop format. */
export const FORMAT_SLOTS: Record<CourtFormat, CourtPos[]> = {
  1: ["PG"],
  2: ["PG", "SG"],
  3: ["PG", "SF", "C"],
  4: ["PG", "SG", "SF", "PF"],
  5: ["PG", "SG", "SF", "PF", "C"],
};

export const FORMAT_LABELS: Record<CourtFormat, string> = {
  1: "1v1",
  2: "2v2",
  3: "3v3",
  4: "4v4",
  5: "5v5",
};

export const COURT_FORMATS: CourtFormat[] = [1, 2, 3, 4, 5];

export const COURT_DIFFICULTY_LABELS: Record<CourtDifficulty, string> = {
  easy: "Easy",
  normal: "Normal",
  hard: "Hard",
};

export type DifficultyTuning = {
  meterSpeed: number;
  greenWidth: number;
  aiSpeed: number;
  stealBonus: number;
  contestPenalty: number;
  makeBonus: number;
};

export function difficultyTuning(level: CourtDifficulty): DifficultyTuning {
  if (level === "easy") {
    return {
      meterSpeed: 2.2,
      greenWidth: 0.22,
      aiSpeed: 0.75,
      stealBonus: 0.12,
      contestPenalty: 0.08,
      makeBonus: 0.1,
    };
  }
  if (level === "hard") {
    return {
      meterSpeed: 4.4,
      greenWidth: 0.08,
      aiSpeed: 1.25,
      stealBonus: -0.06,
      contestPenalty: 0.22,
      makeBonus: -0.06,
    };
  }
  return {
    meterSpeed: 3.2,
    greenWidth: 0.14,
    aiSpeed: 1,
    stealBonus: 0,
    contestPenalty: 0.15,
    makeBonus: 0,
  };
}

export const COURT_CALL_STEPS = [
  "Choose a blacktop format: 1v1, 2v2, 3v3, 4v4, or 5v5.",
  "Pick your team and the opponent with search or the year/team arrows — or tip off a random matchup.",
  "Lock one player before tip-off — you control that player the whole game (no mid-game switches).",
  "Move with the left joystick on phone, or WASD / arrow keys on desktop — directions follow the screen (up = up the court, right = toward your hoop).",
  "Desktop: Space shoot (also inbound / receive on baseline), K pass, F block, G steal, H rebound. Mobile pad: Shoot, Pass, Block, Steal, Board. You dribble automatically — rebounds only grab on H / Board when you're next to a loose ball.",
  "Shooting uses a timing meter — green is money, yellow is okay, red is off. It speeds up when you're guarded or far from the rim, and freezes briefly after you release.",
  "Every player has shooting, finishing, speed, and defense ratings from their real stats — jumpers favor shooters, paint finishes favor bigs, and faster guards outrun slow centers.",
  "Difficulty (Easy / Normal / Hard) sits under the court with the mobile controls.",
  "Four 1-minute quarters. A 24-second shot clock runs each possession — highest score at the end wins.",
];

/** Green center + yellow pads on both sides; everything else is red. */
export function meterZones(greenWidth: number) {
  const greenStart = 0.5 - greenWidth / 2;
  const greenEnd = 0.5 + greenWidth / 2;
  const yellowPad = Math.max(0.07, greenWidth * 0.95);
  return {
    greenStart,
    greenEnd,
    yellowStart: Math.max(0, greenStart - yellowPad),
    yellowEnd: Math.min(1, greenEnd + yellowPad),
  };
}

export function meterGrade(
  t: number,
  greenWidth: number,
): "green" | "yellow" | "red" {
  const z = meterZones(greenWidth);
  if (t >= z.greenStart && t <= z.greenEnd) return "green";
  if (t >= z.yellowStart && t <= z.yellowEnd) return "yellow";
  return "red";
}

export type TeamMeta = {
  id: string;
  name: string;
  abbreviation: string;
  city: string;
  strength: number;
  champion: boolean;
};

export type RosterOption = {
  year: number;
  team: TeamMeta;
};

export type CourtCallMeta = {
  years: number[];
  teamsByYear: Record<number, TeamMeta[]>;
  rosterPool: RosterOption[];
};

export type CourtSquad = {
  year: number;
  team: TeamMeta;
  lineup: Record<CourtPos, LineupPlayer>;
  /** Active slots for this blacktop format (subset of the full five). */
  slots: CourtPos[];
};

const ALL_SLOTS: CourtPos[] = ["PG", "SG", "SF", "PF", "C"];

function playerPower(p: LineupPlayer): number {
  return (
    p.ppg * 1.2 +
    p.rpg * 0.7 +
    p.apg * 1.0 +
    p.spg * 2 +
    p.bpg * 2 +
    (p.mvp ? 20 : 0) +
    (p.allStar ? 6 : 0) +
    (p.dpoy ? 8 : 0)
  );
}

/** Best available starter at each spot from a roster (full five). */
export function buildLineup(
  players: LineupPlayer[],
): Record<CourtPos, LineupPlayer> | null {
  return buildLineupForSlots(players, ALL_SLOTS);
}

/** Best available starters for the slots used by a blacktop format. */
export function buildLineupForSlots(
  players: LineupPlayer[],
  slots: CourtPos[],
): Record<CourtPos, LineupPlayer> | null {
  if (players.length < slots.length) return null;
  const used = new Set<string>();
  const lineup = {} as Record<CourtPos, LineupPlayer>;

  for (const slot of slots) {
    const candidates = players
      .filter((p) => !used.has(p.id) && canPlaySlot(p, slot))
      .sort((a, b) => playerPower(b) - playerPower(a));
    const pick =
      candidates[0] ??
      players
        .filter((p) => !used.has(p.id))
        .sort((a, b) => playerPower(b) - playerPower(a))[0];
    if (!pick) return null;
    used.add(pick.id);
    lineup[slot] = pick;
  }

  // Fill unused slots with leftovers so Record<CourtPos, …> stays complete for typing.
  for (const slot of ALL_SLOTS) {
    if (lineup[slot]) continue;
    const leftover = players
      .filter((p) => !used.has(p.id))
      .sort((a, b) => playerPower(b) - playerPower(a))[0];
    if (!leftover) {
      // Duplicate the strongest already-picked player as a stub fill.
      const any = Object.values(lineup)[0];
      if (!any) return null;
      lineup[slot] = any;
      continue;
    }
    used.add(leftover.id);
    lineup[slot] = leftover;
  }

  return lineup;
}

export function buildSquad(
  year: number,
  team: TeamMeta,
  players: LineupPlayer[],
  format: CourtFormat,
): CourtSquad | null {
  const slots = FORMAT_SLOTS[format];
  const lineup = buildLineupForSlots(players, slots);
  if (!lineup) return null;
  return { year, team, lineup, slots };
}

export function rosterLabel(option: RosterOption): string {
  const t = option.team;
  return `${option.year} ${t.city} ${t.name} (${t.abbreviation})`;
}

export function filterRosters(pool: RosterOption[], query: string): RosterOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return pool;
  return pool.filter((r) => {
    const hay = [
      String(r.year),
      r.team.city,
      r.team.name,
      r.team.abbreviation,
      `${r.team.city} ${r.team.name}`,
      `${r.year} ${r.team.abbreviation}`,
    ]
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every((part) => hay.includes(part));
  });
}

function clampRating(n: number): number {
  return Math.max(40, Math.min(99, Math.round(n)));
}

function isGuard(p: LineupPlayer): boolean {
  return p.positions.includes("PG") || p.positions.includes("SG");
}

function isWing(p: LineupPlayer): boolean {
  return p.positions.includes("SF") || p.positions.includes("SG");
}

function isBig(p: LineupPlayer): boolean {
  return p.positions.includes("PF") || p.positions.includes("C");
}

/** Perimeter / jump-shot skill — guards high, paint beasts lower. */
export function shootingRating(p: LineupPlayer): number {
  const fg = p.fgPct != null && p.fgPct > 0 ? p.fgPct : 0.44;
  let raw =
    42 +
    p.ppg * 1.55 +
    p.apg * 0.9 +
    fg * 28 +
    (p.mvp ? 5 : 0) +
    (p.allStar ? 2 : 0);

  if (isGuard(p)) {
    raw += 8 + Math.min(10, p.ppg * 0.25);
    if (p.ppg >= 22 && fg >= 0.43) raw += 6;
    if (p.ppg >= 25) raw += 4;
  } else if (isWing(p) && !isBig(p)) {
    raw += 4;
  } else if (isBig(p)) {
    // High FG% bigs are finishers, not jump shooters.
    raw = raw * 0.52 + 28;
    if (p.positions.includes("C")) raw -= 6;
    if (p.ppg >= 20 && fg < 0.52) raw += 4; // skilled big scorers
  }

  return clampRating(raw);
}

/** At-rim / paint finishing — centers and slashers excel. */
export function finishingRating(p: LineupPlayer): number {
  const fg = p.fgPct != null && p.fgPct > 0 ? p.fgPct : 0.45;
  let raw =
    46 +
    p.ppg * 1.1 +
    p.rpg * 1.35 +
    fg * 38 +
    (p.mvp ? 4 : 0);

  if (isBig(p)) {
    raw += 10;
    if (p.positions.includes("C")) raw += 4;
    if (fg >= 0.55) raw += 8;
    if (fg >= 0.58) raw += 5;
    if (p.rpg >= 10) raw += 3;
  } else if (isGuard(p)) {
    raw += p.ppg >= 20 ? 6 : 2;
    if (fg >= 0.48) raw += 3;
  } else {
    raw += 5;
  }

  return clampRating(raw);
}

/** Lateral burst / sprint — Fox-type guards high, Shaq-type centers low. */
export function speedRating(p: LineupPlayer): number {
  let raw =
    50 +
    p.spg * 9 +
    p.apg * 1.8 +
    Math.min(12, p.ppg * 0.28) -
    p.rpg * 0.55 -
    p.bpg * 2.2;

  if (p.positions.includes("PG")) raw += 14;
  else if (p.positions.includes("SG")) raw += 10;
  else if (p.positions.includes("SF")) raw += 6;
  else if (p.positions.includes("PF")) raw -= 2;
  else if (p.positions.includes("C")) raw -= 10;

  if (p.spg >= 1.5) raw += 4;
  if (p.spg >= 2.0) raw += 5;
  if (p.apg >= 6 && isGuard(p)) raw += 3;
  if (p.bpg >= 2.5) raw -= 4;
  if (p.rpg >= 12) raw -= 3;

  return clampRating(raw);
}

export function defenseRating(p: LineupPlayer): number {
  return clampRating(
    44 + p.spg * 12 + p.bpg * 14 + p.rpg * 1.4 + (p.dpoy ? 10 : 0) + (p.allStar ? 1 : 0),
  );
}

export function passRating(p: LineupPlayer): number {
  return clampRating(48 + p.apg * 6.5 + p.spg * 2);
}

/** @deprecated Prefer shootingRating / finishingRating. */
export function offenseRating(p: LineupPlayer): number {
  return clampRating((shootingRating(p) + finishingRating(p)) / 2);
}
