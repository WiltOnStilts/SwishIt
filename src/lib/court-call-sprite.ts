/** MyCAREER / blacktop cartoon athletes for Court Call. */

import type { FaceDna, FaceExpression } from "@/lib/player-face";

export type SpritePose = "idle" | "run" | "shoot" | "whistle" | "toss";

/** Continuous face morph — lerp these live; never snap discrete expressions. */
export type FaceLive = {
  /** 0 closed lips → 1 wide-open yell. */
  open: number;
  /** 0 flat → 1 full grin width. */
  smile: number;
  /** -1 furrowed / angry → 0 neutral → 1 raised surprise. */
  brow: number;
  /** 0 soft → 1 intense squint. */
  intense: number;
};

export type SpriteDrawOpts = {
  x: number;
  y: number;
  /** Pixels per court unit (already perspective-scaled in 3D mode). */
  scale: number;
  dna: FaceDna;
  jersey: string;
  jerseyDark: string;
  shorts: string;
  faceX: number;
  faceY: number;
  vx: number;
  vy: number;
  now: number;
  controlled: boolean;
  lastName: string;
  labelColor: string;
  /** Seed offset so teammates don't walk in sync. */
  phaseOffset: number;
  /** idle = open hands, run = fists, shoot = release form. */
  pose: SpritePose;
  /** Live blended face — morphs smoothly between actions. */
  faceLive: FaceLive;
  /** Player kit or blacktop referee stripes. */
  outfit?: "player" | "ref";
  /** Stronger rim light / cylinder limbs for the 3D court camera. */
  volumetric?: boolean;
  /**
   * Possessed ball drawn inside the sprite (after torso, before dribble hand)
   * so the arm sits on top of the rock instead of being covered by it.
   */
  ballVisual?: {
    x: number;
    y: number;
    r: number;
    spin: number;
    lift: number;
    groundX: number;
    groundY: number;
    /** −1 left / +1 right — follows move direction from gameplay. */
    handSide: -1 | 1;
  } | null;
};

/** Shared orange rock — sphere light so it reads as 3D next to flat limbs. */
export function drawBasketball(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  spin: number,
) {
  // Soft ground contact shadow
  ctx.fillStyle = "rgba(18, 8, 2, 0.32)";
  ctx.beginPath();
  ctx.ellipse(x + r * 0.04, y + r * 0.78, r * 0.82, r * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Base sphere — warm leather orange with a bright key light
  const body = ctx.createRadialGradient(
    x - r * 0.42,
    y - r * 0.48,
    r * 0.04,
    x + r * 0.08,
    y + r * 0.1,
    r * 1.08,
  );
  body.addColorStop(0, "#ffedd5");
  body.addColorStop(0.18, "#fdba74");
  body.addColorStop(0.42, "#f97316");
  body.addColorStop(0.72, "#ea580c");
  body.addColorStop(0.9, "#9a3412");
  body.addColorStop(1, "#5c1a06");

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();

  // Cool rim light on the far edge for a rounder read
  const rim = ctx.createRadialGradient(
    x + r * 0.55,
    y - r * 0.15,
    r * 0.05,
    x,
    y,
    r,
  );
  rim.addColorStop(0, "rgba(255, 220, 180, 0.22)");
  rim.addColorStop(0.45, "rgba(255, 180, 100, 0)");
  rim.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Contact shadow in the lower-right quadrant
  const shade = ctx.createRadialGradient(
    x + r * 0.38,
    y + r * 0.42,
    r * 0.05,
    x,
    y,
    r,
  );
  shade.addColorStop(0, "rgba(40, 12, 2, 0.38)");
  shade.addColorStop(0.5, "rgba(40, 12, 2, 0.08)");
  shade.addColorStop(1, "rgba(40, 12, 2, 0)");
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();

  // Faint pebble grain so leather reads tactile at a glance
  ctx.fillStyle = "rgba(120, 40, 8, 0.07)";
  for (let i = 0; i < 28; i++) {
    const a = (i * 2.4 + spin * 0.3) % (Math.PI * 2);
    const d = r * (0.22 + ((i * 17) % 10) * 0.06);
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(a) * d,
      y + Math.sin(a) * d * 0.92,
      Math.max(0.6, r * 0.035),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Classic four-panel seams that roll with spin
  const seamW = Math.max(1.4, r * 0.12);
  const groove = Math.max(0.8, r * 0.055);
  const tilt = Math.sin(spin) * 0.22;
  const roll = spin * 0.55;

  const strokeSeam = (
    draw: () => void,
    color: string,
    width: number,
  ) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    draw();
    ctx.stroke();
  };

  // Grooved channel (lighter undercut) then dark seam on top
  const seams: Array<() => void> = [
    () => {
      ctx.moveTo(x + Math.sin(roll) * r * 0.08, y - r);
      ctx.lineTo(x - Math.sin(roll) * r * 0.08, y + r);
    },
    () => {
      ctx.moveTo(x - r, y + Math.cos(roll) * r * 0.06);
      ctx.lineTo(x + r, y - Math.cos(roll) * r * 0.06);
    },
    () => {
      ctx.ellipse(
        x - r * 0.1,
        y,
        r * 0.72,
        r * 0.94,
        tilt + roll * 0.12,
        -Math.PI * 0.58,
        Math.PI * 0.58,
      );
    },
    () => {
      ctx.ellipse(
        x + r * 0.1,
        y,
        r * 0.72,
        r * 0.94,
        -tilt - roll * 0.12,
        Math.PI * 0.42,
        Math.PI * 1.58,
      );
    },
  ];

  for (const seam of seams) {
    strokeSeam(seam, "rgba(255, 200, 150, 0.22)", seamW + groove);
    strokeSeam(seam, "rgba(24, 12, 6, 0.92)", seamW);
    strokeSeam(seam, "rgba(8, 4, 2, 0.55)", Math.max(0.7, seamW * 0.45));
  }

  ctx.restore();

  // Soft leather rim
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(67, 20, 7, 0.55)";
  ctx.lineWidth = Math.max(1, r * 0.065);
  ctx.stroke();

  // Specular hot spot + secondary glint
  ctx.fillStyle = "rgba(255, 250, 240, 0.55)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.36, y - r * 0.42, r * 0.22, r * 0.14, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.22, y - r * 0.28, r * 0.08, r * 0.055, -0.3, 0, Math.PI * 2);
  ctx.fill();
}

export function restingFaceLive(expression: FaceExpression): FaceLive {
  switch (expression) {
    case "grin":
      return { open: 0.16, smile: 0.92, brow: 0.12, intense: 0.18 };
    case "smile":
      return { open: 0.08, smile: 0.72, brow: 0.05, intense: 0.1 };
    case "open":
      return { open: 0.4, smile: 0.28, brow: 0.35, intense: 0.15 };
    case "focused":
      return { open: 0.04, smile: 0.08, brow: -0.55, intense: 0.72 };
    case "determined":
      return { open: 0.12, smile: 0.18, brow: -0.72, intense: 0.88 };
    case "smirk":
      return { open: 0.06, smile: 0.48, brow: -0.08, intense: 0.28 };
    case "cool":
      return { open: 0.14, smile: 0.58, brow: -0.12, intense: 0.22 };
    default:
      return { open: 0.05, smile: 0.12, brow: 0, intense: 0.08 };
  }
}

export function lerpFaceLive(cur: FaceLive, target: FaceLive, dt: number, rate = 8) {
  const t = 1 - Math.exp(-rate * dt);
  cur.open += (target.open - cur.open) * t;
  cur.smile += (target.smile - cur.smile) * t;
  cur.brow += (target.brow - cur.brow) * t;
  cur.intense += (target.intense - cur.intense) * t;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawHair(
  ctx: CanvasRenderingContext2D,
  dna: FaceDna,
  hx: number,
  hy: number,
  hr: number,
  /** Motion: trail opposite to run direction for flow. */
  flowX = 0,
  flowY = 0,
  bob = 0,
) {
  const c = dna.hair;
  const rim = dna.hairRim;
  ctx.fillStyle = c;
  ctx.strokeStyle = rim;
  ctx.lineWidth = Math.max(1, hr * 0.06);
  const fx = flowX * hr;
  const fy = flowY * hr + bob * hr * 0.08;

  switch (dna.hairStyle) {
    case "bald":
      return;
    case "buzz": {
      ctx.beginPath();
      ctx.ellipse(hx + fx * 0.15, hy - hr * 0.55 + fy * 0.2, hr * 0.92, hr * 0.55, flowX * 0.12, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "afro": {
      // Crown + sides only — keep the face plane clear.
      const soft = [
        [0, -0.55, 1.05],
        [-0.62 + flowX * 0.12, -0.42, 0.5],
        [0.62 + flowX * 0.12, -0.42, 0.5],
        [-0.38, -0.85 + flowY * 0.08, 0.46],
        [0.38, -0.85 + flowY * 0.08, 0.46],
        [flowX * 0.15, -0.72, 0.55],
      ] as const;
      for (const [ox, oy, rr] of soft) {
        ctx.beginPath();
        ctx.ellipse(hx + ox * hr + fx * 0.25, hy + oy * hr + fy * 0.3, rr * hr, rr * hr * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      ctx.lineWidth = Math.max(1, hr * 0.04);
      ctx.beginPath();
      ctx.arc(hx + fx * 0.2, hy - hr * 0.52 + fy * 0.25, hr * 0.95, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "cornrows": {
      ctx.strokeStyle = c;
      ctx.lineWidth = Math.max(2, hr * 0.14);
      ctx.lineCap = "round";
      for (let i = -2; i <= 2; i++) {
        const sway = fx * (0.35 + Math.abs(i) * 0.08);
        ctx.beginPath();
        ctx.moveTo(hx + i * hr * 0.28 + sway * 0.3, hy - hr * 0.95);
        ctx.quadraticCurveTo(
          hx + i * hr * 0.28 + sway * 0.55,
          hy - hr * 0.55 + fy * 0.25,
          hx + i * hr * 0.22 + sway * 0.4,
          hy - hr * 0.18 + fy * 0.2,
        );
        ctx.stroke();
      }
      break;
    }
    case "long": {
      // Crown + side curtains — leave the face open (no full-face curtain).
      ctx.beginPath();
      ctx.moveTo(hx - hr * 0.85 + fx * 0.15, hy - hr * 0.15);
      ctx.bezierCurveTo(
        hx - hr * 1.0 + fx * 0.3,
        hy - hr * 1.05 + fy * 0.15,
        hx + fx * 0.15,
        hy - hr * 1.25 + fy * 0.1,
        hx + hr * 1.0 + fx * 0.3,
        hy - hr * 1.05 + fy * 0.15,
      );
      ctx.lineTo(hx + hr * 0.88 + fx * 0.4, hy - hr * 0.05);
      ctx.quadraticCurveTo(hx, hy - hr * 0.35, hx - hr * 0.88 + fx * 0.4, hy - hr * 0.05);
      ctx.closePath();
      ctx.fill();
      // Side locks only
      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(hx + side * hr * 0.72 + fx * 0.2, hy - hr * 0.25);
        ctx.quadraticCurveTo(
          hx + side * hr * 0.95 + fx * 0.9,
          hy + hr * 0.25 + fy * 0.4,
          hx + side * hr * 0.55 + fx * 1.1,
          hy + hr * 0.85 + fy,
        );
        ctx.quadraticCurveTo(
          hx + side * hr * 0.85 + fx * 0.6,
          hy + hr * 0.2,
          hx + side * hr * 0.7 + fx * 0.2,
          hy - hr * 0.1,
        );
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = Math.max(1, hr * 0.04);
      for (const t of [-0.35, 0.05, 0.4]) {
        ctx.beginPath();
        ctx.moveTo(hx + t * hr + fx * 0.2, hy - hr * 0.75);
        ctx.quadraticCurveTo(hx + t * hr + fx * 0.5, hy - hr * 0.2, hx + t * hr * 0.8 + fx * 0.4, hy - hr * 0.05);
        ctx.stroke();
      }
      break;
    }
    case "curl": {
      const bumps = [
        [-0.7 + flowX * 0.12, -0.55, 0.38],
        [-0.25, -0.9 + flowY * 0.08, 0.4],
        [0.25, -0.9 + flowY * 0.08, 0.4],
        [0.7 + flowX * 0.12, -0.55, 0.38],
        [flowX * 0.15, -0.4, 0.5],
        [-0.45 + flowX * 0.2, -0.15, 0.32],
        [0.45 + flowX * 0.2, -0.15, 0.32],
      ] as const;
      for (const [ox, oy, rr] of bumps) {
        ctx.beginPath();
        ctx.ellipse(
          hx + ox * hr + fx * 0.2,
          hy + oy * hr + fy * 0.25,
          rr * hr,
          rr * hr * 0.9,
          flowX * 0.2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      break;
    }
    default: {
      // Soft short / fade with motion-tilted crown
      ctx.beginPath();
      ctx.moveTo(hx - hr * 0.92 + fx * 0.2, hy - hr * 0.02);
      const spikes = 9;
      for (let i = 0; i <= spikes; i++) {
        const t = i / spikes;
        const ang = -Math.PI + t * Math.PI;
        const spike = i % 2 === 0 ? 1.18 : 0.98;
        const px = hx + Math.cos(ang) * hr * spike * 0.95 + fx * (0.25 + t * 0.2);
        const py = hy + Math.sin(ang) * hr * spike * 0.82 - hr * 0.12 + fy * 0.25;
        ctx.lineTo(px, py);
      }
      ctx.lineTo(hx + hr * 0.92 + fx * 0.2, hy - hr * 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
}

function faceMetrics(dna: FaceDna) {
  const s = dna.seed;
  return {
    // Rounder skull — less boxy jaw so the head reads as a sphere at court scale.
    jawW: 0.68 + ((s >>> 2) % 9) * 0.028,
    chinW: 0.24 + ((s >>> 5) % 8) * 0.032,
    chinDrop: 0.88 + ((s >>> 8) % 7) * 0.045,
    cheek: 0.82 + ((s >>> 11) % 6) * 0.028,
    browHeavy: 0.35 + ((s >>> 14) % 3) / 3,
    eyeSpread: 0.28 + ((s >>> 16) % 5) * 0.014,
    // Human-proportion eyes (was emoji-large ~0.22–0.32).
    eyeRx: 0.13 + ((s >>> 18) % 5) * 0.012,
    eyeRy: 0.1 + ((s >>> 20) % 5) * 0.01,
    noseW: 0.11 + ((s >>> 22) % 4) * 0.02,
    cleft: (s >>> 24) % 4 === 0,
    pointedChin: dna.head === "oval" || (s >>> 26) % 3 === 0,
  };
}

/** Unique jaw / chin silhouette with volumetric planes (forehead, cheek, jaw). */
function fillHeadShape(
  ctx: CanvasRenderingContext2D,
  dna: FaceDna,
  hx: number,
  hy: number,
  hr: number,
  turn = 0,
) {
  const m = faceMetrics(dna);
  const t = Math.max(-1, Math.min(1, turn));
  const top =
    dna.head === "square" ? hy - hr * 0.98 : m.pointedChin || dna.head === "oval" ? hy - hr * 1.05 : hy - hr * 1.02;
  const bot =
    dna.head === "square"
      ? hy + hr * m.chinDrop
      : m.pointedChin || dna.head === "oval"
        ? hy + hr * m.chinDrop
        : hy + hr * m.chinDrop * 0.95;
  const jw =
    dna.head === "square"
      ? hr * m.jawW * 0.95
      : m.pointedChin || dna.head === "oval"
        ? hr * m.jawW * 0.96
        : hr * m.jawW;
  const cw = hr * m.chinW * (dna.head === "square" ? 1.02 : 1.08);
  // Mild foreshorten on far cheek when yawed.
  const jwL = jw * (1 + t * 0.12);
  const jwR = jw * (1 - t * 0.12);

  ctx.fillStyle = dna.skin;
  ctx.beginPath();
  if (dna.head === "square") {
    ctx.moveTo(hx, top);
    ctx.bezierCurveTo(hx + jwR * 0.5, top, hx + jwR, hy - hr * 0.35, hx + jwR, hy + hr * 0.12);
    ctx.quadraticCurveTo(hx + jwR * 0.88, bot - hr * 0.14, hx + cw, bot);
    ctx.quadraticCurveTo(hx, bot + hr * 0.05, hx - cw, bot);
    ctx.quadraticCurveTo(hx - jwL * 0.88, bot - hr * 0.14, hx - jwL, hy + hr * 0.12);
    ctx.bezierCurveTo(hx - jwL, hy - hr * 0.35, hx - jwL * 0.5, top, hx, top);
  } else if (m.pointedChin || dna.head === "oval") {
    const cheek = hr * m.cheek;
    ctx.moveTo(hx, top);
    ctx.bezierCurveTo(hx + cheek * 0.9, top - hr * 0.02, hx + jwR, hy - hr * 0.2, hx + jwR, hy + hr * 0.18);
    ctx.quadraticCurveTo(hx + jwR * 0.55, bot - hr * 0.02, hx, bot);
    ctx.quadraticCurveTo(hx - jwL * 0.55, bot - hr * 0.02, hx - jwL, hy + hr * 0.18);
    ctx.bezierCurveTo(hx - jwL, hy - hr * 0.2, hx - cheek * 0.9, top - hr * 0.02, hx, top);
  } else {
    ctx.moveTo(hx, top);
    ctx.bezierCurveTo(hx + jwR * 0.95, top - hr * 0.02, hx + jwR, hy + hr * 0.28, hx + cw, bot);
    ctx.quadraticCurveTo(hx, bot + hr * 0.07, hx - cw, bot);
    ctx.bezierCurveTo(hx - jwL, hy + hr * 0.28, hx - jwL * 0.95, top - hr * 0.02, hx, top);
  }
  ctx.fill();

  // Sphere key light — offset with yaw so the lit cheek faces the turn.
  const litX = hx - hr * (0.28 - t * 0.35);
  const litY = hy - hr * 0.52;
  const dome = ctx.createRadialGradient(litX, litY, hr * 0.02, hx + t * hr * 0.08, hy - hr * 0.05, hr * 1.18);
  dome.addColorStop(0, "rgba(255,255,255,0.48)");
  dome.addColorStop(0.22, "rgba(255,255,255,0.18)");
  dome.addColorStop(0.55, "rgba(0,0,0,0)");
  dome.addColorStop(0.82, "rgba(0,0,0,0.18)");
  dome.addColorStop(1, "rgba(0,0,0,0.34)");
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.ellipse(hx + t * hr * 0.04, hy - hr * 0.04, (jwL + jwR) * 0.52, hr * 0.98, 0, 0, Math.PI * 2);
  ctx.fill();

  // Far-side temple occlusion (stronger on the turn-away cheek).
  for (const side of [-1, 1] as const) {
    const away = Math.sign(t) === -side ? 1 + Math.abs(t) * 0.9 : 1 - Math.abs(t) * 0.35;
    const sideJw = side < 0 ? jwL : jwR;
    const sideG = ctx.createLinearGradient(
      hx + side * sideJw * 0.18,
      hy - hr * 0.3,
      hx + side * sideJw * 1.12,
      hy + hr * 0.15,
    );
    sideG.addColorStop(0, "rgba(0,0,0,0)");
    sideG.addColorStop(0.45, `rgba(0,0,0,${0.08 * away})`);
    sideG.addColorStop(1, `rgba(0,0,0,${0.36 * away})`);
    ctx.fillStyle = sideG;
    ctx.beginPath();
    ctx.moveTo(hx + side * sideJw * 0.15, hy - hr * 0.6);
    ctx.quadraticCurveTo(hx + side * sideJw * 0.98, hy - hr * 0.22, hx + side * sideJw, hy + hr * 0.22);
    ctx.quadraticCurveTo(hx + side * sideJw * 0.65, hy + hr * 0.58, hx + side * sideJw * 0.1, hy + hr * 0.48);
    ctx.quadraticCurveTo(hx + side * sideJw * 0.35, hy, hx + side * sideJw * 0.15, hy - hr * 0.6);
    ctx.fill();
  }

  // Forehead wrap highlight
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.ellipse(hx - t * hr * 0.08, hy - hr * 0.55, hr * 0.42, hr * 0.22, t * 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Cheekbone ridges + soft midface shadow
  for (const side of [-1, 1] as const) {
    const sx = hx + side * hr * (0.38 - Math.sign(t) * side * Math.abs(t) * 0.08) - t * hr * 0.06;
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.ellipse(sx, hy + hr * 0.06, hr * 0.18, hr * 0.11, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.1)";
    ctx.beginPath();
    ctx.ellipse(sx + side * hr * 0.06, hy + hr * 0.26, hr * 0.15, hr * 0.13, side * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brow ridge / orbital shelf
  ctx.fillStyle = "rgba(0,0,0,0.1)";
  ctx.beginPath();
  ctx.ellipse(hx - t * hr * 0.04, hy - hr * 0.2, hr * 0.55, hr * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.ellipse(hx - t * hr * 0.05, hy - hr * 0.34, hr * 0.42, hr * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft underside chin / jaw shade
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.beginPath();
  ctx.ellipse(hx, hy + hr * (m.chinDrop - 0.1), hr * m.chinW * 1.85, hr * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  if (m.cleft) {
    ctx.strokeStyle = "rgba(0,0,0,0.14)";
    ctx.lineWidth = Math.max(1, hr * 0.04);
    ctx.beginPath();
    ctx.moveTo(hx, hy + hr * (m.chinDrop - 0.28));
    ctx.lineTo(hx, hy + hr * (m.chinDrop - 0.02));
    ctx.stroke();
  }
}

/** Soft lip / oral cavity — never a flat white box. */
function drawMouth(
  ctx: CanvasRenderingContext2D,
  live: FaceLive,
  mx: number,
  my: number,
  hr: number,
  shade: string,
  dna: FaceDna,
) {
  const open = Math.max(0, Math.min(1, live.open));
  const smile = Math.max(0, Math.min(1, live.smile));
  const w = hr * (0.38 + smile * 0.22 + ((dna.seed >>> 4) % 5) * 0.018);
  const lip = mixHex(dna.skin, "#9a4048", 0.55);
  const lipDeep = mixHex(shade, "#5a2228", 0.65);
  const cornerLift = smile * hr * 0.06 - open * hr * 0.01;
  const upperY = my - open * hr * 0.02;
  const lowerDrop = hr * (0.04 + open * 0.38 + smile * 0.04);

  // Closed / soft smile — full lip mass (not a hairline stroke).
  if (open < 0.12) {
    const curve = hr * (0.02 + smile * 0.14);
    ctx.fillStyle = lipDeep;
    ctx.beginPath();
    ctx.moveTo(mx - w * 0.82, upperY + cornerLift * 0.15);
    ctx.quadraticCurveTo(mx, upperY - hr * 0.03 + curve * 0.2, mx + w * 0.82, upperY + cornerLift * 0.15);
    ctx.quadraticCurveTo(mx, upperY + curve + hr * 0.08, mx - w * 0.82, upperY + cornerLift * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = lip;
    ctx.beginPath();
    ctx.moveTo(mx - w * 0.72, upperY + hr * 0.01);
    ctx.quadraticCurveTo(mx, upperY + curve * 0.35, mx + w * 0.72, upperY + hr * 0.01);
    ctx.quadraticCurveTo(mx, upperY + curve + hr * 0.045, mx - w * 0.72, upperY + hr * 0.01);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = Math.max(1, hr * 0.028);
    ctx.beginPath();
    ctx.moveTo(mx - w * 0.45, upperY + hr * 0.005);
    ctx.quadraticCurveTo(mx, upperY - hr * 0.01, mx + w * 0.45, upperY + hr * 0.005);
    ctx.stroke();
    if (smile > 0.45) {
      ctx.globalAlpha = (smile - 0.45) * 1.4;
      ctx.strokeStyle = "rgba(255,248,240,0.5)";
      ctx.lineWidth = Math.max(1, hr * 0.03);
      ctx.beginPath();
      ctx.moveTo(mx - w * 0.38, upperY + curve * 0.5);
      ctx.quadraticCurveTo(mx, upperY + curve * 0.65, mx + w * 0.38, upperY + curve * 0.5);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    return;
  }

  // Open mouth — organic oval cavity + lip volume + arched teeth strip.
  const cavityH = lowerDrop * 0.92;
  const cavityW = w * (0.72 + open * 0.12);

  ctx.fillStyle = "#1c0c0a";
  ctx.beginPath();
  ctx.moveTo(mx - cavityW, upperY + hr * 0.02);
  ctx.bezierCurveTo(
    mx - cavityW * 0.55,
    upperY - hr * 0.02,
    mx + cavityW * 0.55,
    upperY - hr * 0.02,
    mx + cavityW,
    upperY + hr * 0.02,
  );
  ctx.bezierCurveTo(
    mx + cavityW * 1.05,
    upperY + cavityH * 0.55,
    mx + cavityW * 0.7,
    upperY + cavityH,
    mx,
    upperY + cavityH,
  );
  ctx.bezierCurveTo(
    mx - cavityW * 0.7,
    upperY + cavityH,
    mx - cavityW * 1.05,
    upperY + cavityH * 0.55,
    mx - cavityW,
    upperY + hr * 0.02,
  );
  ctx.closePath();
  ctx.fill();

  // Tongue
  if (open > 0.28) {
    ctx.globalAlpha = 0.55 + open * 0.35;
    ctx.fillStyle = "#c45c6a";
    ctx.beginPath();
    ctx.ellipse(
      mx,
      upperY + cavityH * (0.62 + open * 0.08),
      cavityW * 0.55,
      cavityH * 0.28,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Upper teeth — thin arched ribbon, not a rectangle
  if (open > 0.16) {
    const teethTop = upperY + hr * 0.04;
    const teethH = hr * (0.05 + Math.min(0.1, open * 0.12));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(mx - cavityW * 0.88, teethTop);
    ctx.quadraticCurveTo(mx, teethTop - hr * 0.015, mx + cavityW * 0.88, teethTop);
    ctx.lineTo(mx + cavityW * 0.78, teethTop + teethH);
    ctx.quadraticCurveTo(mx, teethTop + teethH + hr * 0.02, mx - cavityW * 0.78, teethTop + teethH);
    ctx.closePath();
    ctx.clip();
    const tg = ctx.createLinearGradient(mx, teethTop, mx, teethTop + teethH);
    tg.addColorStop(0, "#fffef9");
    tg.addColorStop(0.55, "#f0e6d8");
    tg.addColorStop(1, "#d9cbb8");
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.strokeStyle = "rgba(90,60,45,0.22)";
    ctx.lineWidth = Math.max(0.6, hr * 0.025);
    const n = 5;
    for (let i = 1; i < n; i++) {
      const tx = mx - cavityW * 0.7 + (i / n) * cavityW * 1.4;
      ctx.beginPath();
      ctx.moveTo(tx, teethTop + hr * 0.008);
      ctx.lineTo(tx, teethTop + teethH - hr * 0.008);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Upper lip (cupid's bow)
  ctx.fillStyle = lip;
  ctx.beginPath();
  ctx.moveTo(mx - w * 0.95, upperY + hr * 0.04);
  ctx.quadraticCurveTo(mx - w * 0.35, upperY - hr * 0.06, mx - w * 0.08, upperY - hr * 0.01);
  ctx.quadraticCurveTo(mx, upperY - hr * 0.045, mx + w * 0.08, upperY - hr * 0.01);
  ctx.quadraticCurveTo(mx + w * 0.35, upperY - hr * 0.06, mx + w * 0.95, upperY + hr * 0.04);
  ctx.quadraticCurveTo(mx, upperY + hr * 0.05, mx - w * 0.95, upperY + hr * 0.04);
  ctx.fill();

  // Lower lip
  ctx.fillStyle = lipDeep;
  ctx.beginPath();
  ctx.moveTo(mx - w * 0.88, upperY + cavityH * 0.72);
  ctx.quadraticCurveTo(mx, upperY + cavityH * 1.12, mx + w * 0.88, upperY + cavityH * 0.72);
  ctx.quadraticCurveTo(mx, upperY + cavityH * 0.85, mx - w * 0.88, upperY + cavityH * 0.72);
  ctx.fill();
  ctx.fillStyle = "rgba(255,200,190,0.28)";
  ctx.beginPath();
  ctx.ellipse(mx, upperY + cavityH * 0.88, w * 0.35, hr * 0.04, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Cheap skin/lip blend without pulling in a color lib. */
function mixHex(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  const m = (i: number) => Math.round(pa[i]! + (pb[i]! - pa[i]!) * t);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

function parseHex(c: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawDetailedEye(
  ctx: CanvasRenderingContext2D,
  dna: FaceDna,
  ex: number,
  ey: number,
  rx: number,
  ry: number,
  side: -1 | 1,
  hr: number,
  intense: number,
) {
  const squint = Math.max(0, Math.min(1, intense));
  const eyeRy = ry * (1 - squint * 0.42);
  const lidDrop = squint * ry * 0.4;
  // Almond outline (inner corner lower, outer slightly lifted).
  const innerX = ex - side * rx * 1.05;
  const outerX = ex + side * rx * 1.08;
  const topY = ey - eyeRy * 0.95 + lidDrop;
  const botY = ey + eyeRy * 0.92;

  // Socket recess
  ctx.fillStyle = "rgba(0,0,0,0.14)";
  ctx.beginPath();
  ctx.ellipse(ex, ey + eyeRy * 0.15, rx * 1.35, eyeRy * 1.45, side * 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Sclera — almond clip
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(innerX, ey + eyeRy * 0.08);
  ctx.bezierCurveTo(ex - side * rx * 0.35, topY - eyeRy * 0.05, ex + side * rx * 0.2, topY, outerX, ey - eyeRy * 0.15);
  ctx.bezierCurveTo(ex + side * rx * 0.35, botY + eyeRy * 0.05, ex - side * rx * 0.25, botY, innerX, ey + eyeRy * 0.08);
  ctx.closePath();
  ctx.clip();

  const sclera = ctx.createRadialGradient(ex - rx * 0.15, ey - eyeRy * 0.2, 0, ex, ey, rx * 1.15);
  sclera.addColorStop(0, "#fffefb");
  sclera.addColorStop(0.55, "#f3ebe1");
  sclera.addColorStop(1, "#d9c4b0");
  ctx.fillStyle = sclera;
  ctx.fillRect(ex - rx * 1.4, ey - eyeRy * 1.4, rx * 2.8, eyeRy * 2.8);

  // Tear duct
  ctx.fillStyle = "rgba(210,120,110,0.4)";
  ctx.beginPath();
  ctx.ellipse(ex - side * rx * 0.82, ey + eyeRy * 0.08, rx * 0.16, eyeRy * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  const irisR = Math.min(rx, eyeRy) * 0.82;
  const ix = ex + side * rx * 0.04;
  const iy = ey + eyeRy * 0.06;

  const irisG = ctx.createRadialGradient(ix - irisR * 0.22, iy - irisR * 0.28, irisR * 0.08, ix, iy, irisR);
  irisG.addColorStop(0, mixHex(dna.eye, "#ffffff", 0.32));
  irisG.addColorStop(0.4, dna.eye);
  irisG.addColorStop(0.78, mixHex(dna.eye, "#0a0604", 0.4));
  irisG.addColorStop(1, mixHex(dna.eye, "#000000", 0.62));
  ctx.fillStyle = irisG;
  ctx.beginPath();
  ctx.arc(ix, iy, irisR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = Math.max(0.5, irisR * 0.05);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.15;
    ctx.beginPath();
    ctx.moveTo(ix + Math.cos(a) * irisR * 0.25, iy + Math.sin(a) * irisR * 0.25);
    ctx.lineTo(ix + Math.cos(a) * irisR * 0.88, iy + Math.sin(a) * irisR * 0.88);
    ctx.stroke();
  }

  ctx.fillStyle = "#050302";
  ctx.beginPath();
  ctx.arc(ix, iy, irisR * (0.34 + squint * 0.1), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.ellipse(ix - irisR * 0.3, iy - irisR * 0.34, irisR * 0.24, irisR * 0.18, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ix + irisR * 0.2, iy + irisR * 0.18, irisR * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lid rim stroke (almond)
  ctx.strokeStyle = "rgba(28,14,8,0.5)";
  ctx.lineWidth = Math.max(1.2, hr * 0.045);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(innerX, ey + eyeRy * 0.08);
  ctx.bezierCurveTo(ex - side * rx * 0.35, topY - eyeRy * 0.05, ex + side * rx * 0.2, topY, outerX, ey - eyeRy * 0.15);
  ctx.stroke();
  ctx.strokeStyle = "rgba(28,14,8,0.28)";
  ctx.lineWidth = Math.max(1, hr * 0.032);
  ctx.beginPath();
  ctx.moveTo(innerX, ey + eyeRy * 0.08);
  ctx.bezierCurveTo(ex - side * rx * 0.25, botY, ex + side * rx * 0.35, botY + eyeRy * 0.05, outerX, ey - eyeRy * 0.15);
  ctx.stroke();

  // Upper lid mass + crease
  ctx.fillStyle = mixHex(dna.skin, "#000000", 0.1);
  ctx.beginPath();
  ctx.moveTo(innerX, ey - eyeRy * 0.05);
  ctx.quadraticCurveTo(ex, topY - eyeRy * 0.35, outerX, ey - eyeRy * 0.2);
  ctx.quadraticCurveTo(ex, topY + eyeRy * 0.15, innerX, ey - eyeRy * 0.05);
  ctx.fill();
  ctx.strokeStyle = "rgba(20,12,8,0.35)";
  ctx.lineWidth = Math.max(1, hr * 0.03);
  ctx.beginPath();
  ctx.moveTo(innerX + side * rx * 0.1, ey - eyeRy * 0.35);
  ctx.quadraticCurveTo(ex, topY - eyeRy * 0.55, outerX - side * rx * 0.08, ey - eyeRy * 0.4);
  ctx.stroke();

  // Sparse lashes
  ctx.strokeStyle = "rgba(12,6,4,0.55)";
  ctx.lineWidth = Math.max(0.7, hr * 0.022);
  for (let i = -2; i <= 2; i++) {
    const t = i / 2;
    const lx = ex + t * rx * 0.7;
    const ly = topY + Math.abs(i) * eyeRy * 0.04;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + side * hr * 0.008, ly - hr * 0.035);
    ctx.stroke();
  }
}

/**
 * `turn` is −1…1 head yaw with movement. Mild 3/4 only — no heavy warping.
 */
function drawFace(
  ctx: CanvasRenderingContext2D,
  dna: FaceDna,
  hx: number,
  hy: number,
  hr: number,
  live: FaceLive,
  hairFlowX = 0,
  hairFlowY = 0,
  hairBob = 0,
  turn = 0,
) {
  const m = faceMetrics(dna);
  const t = Math.max(-1, Math.min(1, turn));
  const tAbs = Math.abs(t);
  const feat = -t * hr * 0.14;

  // Ears with helix / concha depth — far ear shrinks with yaw.
  for (const side of [-1, 1] as const) {
    const near = Math.sign(t) === side && tAbs > 0.08;
    const earScale = near ? 1 - tAbs * 0.42 : 1 + tAbs * 0.22;
    const earX = hx + side * hr * m.jawW * 1.05 + feat * 0.15;
    const earY = hy + hr * 0.05;
    const erx = hr * 0.18 * earScale;
    const ery = hr * 0.3 * earScale;
    ctx.fillStyle = dna.skinShade;
    ctx.beginPath();
    ctx.ellipse(earX, earY, erx, ery, side * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dna.skin;
    ctx.beginPath();
    ctx.ellipse(earX - side * erx * 0.1, earY, erx * 0.75, ery * 0.82, side * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.2)";
    ctx.lineWidth = Math.max(1, hr * 0.032);
    ctx.beginPath();
    ctx.ellipse(earX - side * erx * 0.18, earY + ery * 0.04, erx * 0.32, ery * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.beginPath();
    ctx.ellipse(earX - side * erx * 0.14, earY + ery * 0.08, erx * 0.2, ery * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  fillHeadShape(ctx, dna, hx, hy, hr, t);

  // Warm cheek bloom (stronger on lit side)
  ctx.fillStyle = "rgba(200,78,62,0.16)";
  ctx.beginPath();
  ctx.ellipse(hx - hr * 0.4 + feat, hy + hr * 0.22, hr * 0.22, hr * 0.14, 0, 0, Math.PI * 2);
  ctx.ellipse(hx + hr * 0.4 + feat, hy + hr * 0.22, hr * 0.22, hr * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair behind features — styles are clipped to the hairline so the face stays readable.
  drawHair(ctx, dna, hx + feat * 0.1, hy, hr, hairFlowX, hairFlowY, hairBob);

  const browAmt = Math.max(-1, Math.min(1, live.brow));
  const browY = hy - hr * (0.28 - browAmt * 0.05);
  const innerTilt = -browAmt * 0.08;
  const outerTilt = browAmt < 0 ? -browAmt * 0.12 : browAmt * 0.035;
  const fx = hx + feat;
  // Heavier brows sitting closer to eyes.
  for (const side of [-1, 1] as const) {
    const x0 = fx + side * hr * (m.eyeSpread + 0.2);
    const x1 = fx + side * hr * 0.06;
    const y0 = browY + hr * outerTilt;
    const y1 = browY + hr * (0.015 - innerTilt);
    const midX = fx + side * hr * m.eyeSpread;
    const midY = browY - hr * 0.08 + hr * innerTilt;
    const thick = hr * (0.07 + m.browHeavy * 0.05);
    ctx.fillStyle = dna.brow;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - thick * 0.3);
    ctx.quadraticCurveTo(midX, midY - thick * 0.9, x1, y1 - thick * 0.2);
    ctx.lineTo(x1, y1 + thick * 0.55);
    ctx.quadraticCurveTo(midX, midY + thick * 0.4, x0, y0 + thick * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  const eyeY = hy - hr * 0.05;
  // Far eye shrinks slightly with yaw.
  for (const side of [-1, 1] as const) {
    const far = Math.sign(t) === -side ? 1 - tAbs * 0.22 : 1 + tAbs * 0.04;
    drawDetailedEye(
      ctx,
      dna,
      fx + side * hr * m.eyeSpread * (1 - tAbs * 0.06),
      eyeY,
      hr * m.eyeRx * far,
      hr * m.eyeRy * far,
      side,
      hr,
      live.intense,
    );
  }

  // 3D nose — cast shadow + bridge ridge + tip ball + nostrils.
  const noseTop = hy - hr * 0.08;
  const noseBot = hy + hr * 0.32;
  const bridgeW = hr * (0.05 + m.noseW * 0.4);
  const tipW = hr * (m.noseW * 1.35);
  // Soft cast shadow under tip
  ctx.fillStyle = "rgba(0,0,0,0.14)";
  ctx.beginPath();
  ctx.ellipse(fx + hr * 0.02, noseBot + hr * 0.06, tipW * 1.1, hr * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = mixHex(dna.skin, "#000000", 0.08);
  ctx.beginPath();
  ctx.moveTo(fx - bridgeW, noseTop);
  ctx.lineTo(fx - tipW, noseBot - hr * 0.05);
  ctx.quadraticCurveTo(fx, noseBot + hr * 0.05, fx + tipW, noseBot - hr * 0.05);
  ctx.lineTo(fx + bridgeW, noseTop);
  ctx.quadraticCurveTo(fx, noseTop + hr * 0.1, fx - bridgeW, noseTop);
  ctx.closePath();
  ctx.fill();
  // Side plane of nose (depth)
  ctx.fillStyle = mixHex(dna.skin, "#000000", 0.14);
  ctx.beginPath();
  ctx.moveTo(fx + bridgeW * 0.2, noseTop + hr * 0.05);
  ctx.lineTo(fx + tipW * 0.95, noseBot - hr * 0.06);
  ctx.quadraticCurveTo(fx + tipW * 0.4, noseBot, fx + bridgeW * 0.15, noseTop + hr * 0.12);
  ctx.closePath();
  ctx.fill();
  // Bridge highlight
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.ellipse(fx - hr * 0.02, hy + hr * 0.08, hr * 0.04, hr * 0.14, -0.1, 0, Math.PI * 2);
  ctx.fill();
  // Tip ball
  ctx.fillStyle = mixHex(dna.skin, dna.skinShade, 0.3);
  ctx.beginPath();
  ctx.ellipse(fx, noseBot - hr * 0.03, tipW * 0.92, hr * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.ellipse(fx - hr * 0.025, noseBot - hr * 0.06, hr * 0.032, hr * 0.038, 0, 0, Math.PI * 2);
  ctx.fill();
  // Nostrils
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.ellipse(
      fx + side * tipW * 0.52,
      noseBot - hr * 0.005,
      hr * 0.04,
      hr * 0.025,
      side * 0.45,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  // Philtrum
  ctx.strokeStyle = "rgba(0,0,0,0.12)";
  ctx.lineWidth = Math.max(1, hr * 0.028);
  ctx.beginPath();
  ctx.moveTo(fx, noseBot + hr * 0.03);
  ctx.lineTo(fx, hy + hr * 0.44);
  ctx.stroke();

  if (dna.facial !== "none") {
    ctx.fillStyle = dna.hair;
    if (dna.facial === "stubble") {
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      ctx.ellipse(fx, hy + hr * 0.58, hr * 0.58, hr * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (dna.facial === "mustache") {
      ctx.beginPath();
      ctx.moveTo(fx - hr * 0.3, hy + hr * 0.4);
      ctx.quadraticCurveTo(fx, hy + hr * 0.55, fx + hr * 0.3, hy + hr * 0.4);
      ctx.quadraticCurveTo(fx, hy + hr * 0.46, fx - hr * 0.3, hy + hr * 0.4);
      ctx.fill();
    } else if (dna.facial === "goatee") {
      ctx.beginPath();
      ctx.moveTo(fx - hr * 0.15, hy + hr * 0.48);
      ctx.quadraticCurveTo(fx, hy + hr * m.chinDrop * 0.95, fx + hr * 0.15, hy + hr * 0.48);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(fx - hr * 0.58, hy + hr * 0.42);
      ctx.quadraticCurveTo(fx, hy + hr * (m.chinDrop + 0.05), fx + hr * 0.58, hy + hr * 0.42);
      ctx.quadraticCurveTo(fx, hy + hr * 0.72, fx - hr * 0.58, hy + hr * 0.42);
      ctx.fill();
    }
  }

  drawMouth(ctx, live, fx, hy + hr * 0.5, hr, dna.skinShade, dna);
}

function drawHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  mode: "open" | "fist" | "shoot" | "dribble",
  skin: string,
  shade: string,
  size: number,
  ang: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  if (mode === "fist") {
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(0, size * 0.02, size * 0.5, size * 0.48, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade;
    for (let i = -1.5; i <= 1.5; i++) {
      ctx.beginPath();
      ctx.ellipse(i * size * 0.24, -size * 0.28, size * 0.13, size * 0.15, 0.1 * i, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(-size * 0.5, size * 0.1, size * 0.24, size * 0.2, -0.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Palm plate
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.moveTo(-size * 0.42, size * 0.05);
    ctx.quadraticCurveTo(-size * 0.55, size * 0.45, -size * 0.15, size * 0.58);
    ctx.quadraticCurveTo(size * 0.2, size * 0.62, size * 0.48, size * 0.35);
    ctx.quadraticCurveTo(size * 0.52, -size * 0.05, size * 0.35, -size * 0.22);
    ctx.quadraticCurveTo(0, -size * 0.12, -size * 0.42, size * 0.05);
    ctx.closePath();
    ctx.fill();

    const spread = mode === "shoot" ? 0.42 : mode === "dribble" ? 0.38 : 0.3;
    // Dribble: fingers spread over the top of the rock, curled onto it.
    const curl = mode === "dribble" ? 0.55 : mode === "shoot" ? 0.12 : 0.22;
    const len = mode === "shoot" ? size * 0.95 : mode === "dribble" ? size * 0.62 : size * 0.78;
    const fingerW = size * (mode === "shoot" ? 0.13 : 0.12);
    for (let i = -1.5; i <= 1.5; i++) {
      const fx = i * size * spread;
      const tipY = -size * 0.28 - len * 0.35 + Math.abs(i) * size * 0.04;
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.moveTo(fx - fingerW, -size * 0.08);
      ctx.quadraticCurveTo(fx - fingerW * 1.1, tipY + len * curl, fx, tipY);
      ctx.quadraticCurveTo(fx + fingerW * 1.1, tipY + len * curl, fx + fingerW, -size * 0.08);
      ctx.closePath();
      ctx.fill();
      // Knuckle shade
      ctx.fillStyle = shade;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.ellipse(fx, -size * 0.12, fingerW * 0.7, fingerW * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Thumb
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(
      -size * 0.52,
      size * (mode === "dribble" ? 0.18 : 0.08),
      size * 0.18,
      size * 0.34,
      mode === "dribble" ? -0.35 : -0.75,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.14)";
    ctx.lineWidth = Math.max(1, size * 0.07);
    ctx.beginPath();
    ctx.moveTo(-size * 0.2, size * 0.08);
    ctx.quadraticCurveTo(size * 0.05, size * 0.32, size * 0.28, size * 0.05);
    ctx.stroke();
  }
  ctx.restore();
}

type LimbPose = {
  side: -1 | 1;
  hipX: number;
  hipY: number;
  kneeX: number;
  kneeY: number;
  footX: number;
  footY: number;
  shoulderX: number;
  shoulderY: number;
  elbowX: number;
  elbowY: number;
  handX: number;
  handY: number;
  /** Along facing — higher = more forward = draw later. */
  depth: number;
};

/** Map a sagittal (forward, down) offset onto screen while the sprite stays upright. */
function projectSagittal(
  forward: number,
  down: number,
  fwdX: number,
  fwdY: number,
  baseX: number,
  baseY: number,
) {
  return {
    x: baseX + forward * fwdX,
    y: baseY + down + forward * fwdY,
  };
}

/** Smooth cosine ease — 0 at 0, 1 at π, back to 0 at 2π (no linear kinks). */
function cos01(t: number) {
  return 0.5 - 0.5 * Math.cos(t);
}

/**
 * Two-bone IK: place the knee between hip and foot with a natural outward bend.
 */
function ikJoint(
  hx: number,
  hy: number,
  fx: number,
  fy: number,
  upper: number,
  lower: number,
  bendX: number,
  bendY: number,
) {
  let dx = fx - hx;
  let dy = fy - hy;
  let dist = Math.hypot(dx, dy) || 0.001;
  const maxReach = upper + lower - 0.02;
  const minReach = Math.abs(upper - lower) + 0.02;
  if (dist > maxReach) {
    dx = (dx / dist) * maxReach;
    dy = (dy / dist) * maxReach;
    dist = maxReach;
    fx = hx + dx;
    fy = hy + dy;
  } else if (dist < minReach) {
    dx = (dx / dist) * minReach;
    dy = (dy / dist) * minReach;
    dist = minReach;
    fx = hx + dx;
    fy = hy + dy;
  }
  const reachSq = dist * dist;
  const u2 = upper * upper;
  const l2 = lower * lower;
  const cosA = Math.max(-1, Math.min(1, (u2 + reachSq - l2) / (2 * upper * dist)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const ux = dx / dist;
  const uy = dy / dist;
  // Perp bend direction preferred toward bendX/bendY.
  let px = -uy;
  let py = ux;
  if (px * bendX + py * bendY < 0) {
    px = -px;
    py = -py;
  }
  return {
    kx: hx + ux * upper * cosA + px * upper * sinA,
    ky: hy + uy * upper * cosA + py * upper * sinA,
    fx,
    fy,
  };
}

type GaitResult = {
  limbs: LimbPose[];
  pelvisYaw: number;
  /**
   * Horizontal court (hoops left/right on screen):
   * - vertFrac = up/down the court (screen Y) → 3/4 tip so knees swing forward
   * - latFrac  = toward the basket (screen X) → high knee flex (not stick legs)
   */
  vertFrac: number;
  latFrac: number;
  runT: number;
  /** Which way the 3/4 opens: opposite for up vs down. */
  tipSign: -1 | 1;
};

/**
 * Grounded run + fixed idle.
 *
 * Geometry constraint: when hip→foot is straight down, IK knees can ONLY
 * offset left/right — that is the face-on "knees go out" bug. Fix:
 *   - mild 3/4 tip so hip→foot is diagonal (knee can fold "forward")
 *   - post-IK: collapse outward splay + push knee along travel
 *   - body yaw (vertical-axis turn) so up/down runs face travel upright
 *
 * Lateral sticks: keep hip→foot inside a bent-knee reach budget so IK
 * never locks at full extension.
 */
function gaitLimbs(
  phase: number,
  strideAmt: number,
  torsoW: number,
  torsoH: number,
  ty: number,
  thighLen: number,
  shinLen: number,
  upperArm: number,
  foreArm: number,
  faceX: number,
  faceY: number,
): GaitResult {
  const hipBaseY = torsoH * 0.5;
  const shoulderY = ty + torsoH * 0.14;
  const fl = Math.hypot(faceX, faceY) || 1;
  let runFwdX = faceX / fl;
  let runFwdY = faceY / fl;
  if (Math.hypot(runFwdX, runFwdY) < 0.2) {
    runFwdX = 0;
    runFwdY = -1;
  }

  const a = Math.max(0, Math.min(1.2, strideAmt));
  const runT = a <= 0.08 ? 0 : Math.min(1, (a - 0.08) / 0.55);
  const axis = Math.abs(runFwdX) + Math.abs(runFwdY) || 1;
  const latFrac = runT * (Math.abs(runFwdX) / axis);
  const vertFrac = runT * (Math.abs(runFwdY) / axis);

  // Mild 3/4 tip only — enough for diagonal hip→foot, not a full side-run
  // kick (that read as frog-legs against a face-on jersey).
  // Up vs down open opposite sides so the turn isn't mirrored the same way.
  const tip = vertFrac * 0.42;
  const tipSign: -1 | 1 =
    Math.abs(runFwdX) > 0.08
      ? (Math.sign(runFwdX) as -1 | 1)
      : runFwdY >= 0
        ? -1
        : 1;
  let strideAimX = runFwdX + tipSign * tip;
  let strideAimY = runFwdY * (1 - tip * 0.35);
  const sal = Math.hypot(strideAimX, strideAimY) || 1;
  strideAimX /= sal;
  strideAimY /= sal;

  const idleFwdX = 0;
  const idleFwdY = 1;
  const idleRightX = 1;
  const idleRightY = 0;

  const fwdX = idleFwdX * (1 - runT) + strideAimX * runT;
  const fwdY = idleFwdY * (1 - runT) + strideAimY * runT;
  const rightX = idleRightX;
  const rightY = 0;

  const moveFwdX = idleFwdX * (1 - runT) + runFwdX * runT;
  const moveFwdY = idleFwdY * (1 - runT) + runFwdY * runT;
  // Stride was moonwalking on both axes (push opposite travel). Flip the
  // dominant screen axis so feet push backward and the body reads forward.
  const sfx = latFrac >= vertFrac ? -fwdX : fwdX;
  const sfy = vertFrac > latFrac ? -fwdY : fwdY;

  const pelvisYaw = Math.sin(phase) * (0.24 + latFrac * 0.12) * a * runT;
  const fullLeg = thighLen + shinLen;
  // Vertical: keep feet under the body. Lateral: longer but still reach-safe.
  const strideLen =
    fullLeg * (0.16 + latFrac * 0.14 + vertFrac * 0.04) * a * runT;
  const maxLift = shinLen * (0.2 + latFrac * 0.55 + vertFrac * 0.3) * a * runT;
  const hipWidth = 0.2 - 0.04 * runT - 0.03 * vertFrac;
  const footSpread = torsoW * (0.03 * (1 - runT) + 0.04 * runT);

  const poses: LimbPose[] = [];

  for (const side of [-1, 1] as const) {
    const p = phase + (side === 1 ? Math.PI : 0);
    const swing = Math.sin(p) * runT;
    const plant = Math.max(0, Math.cos(p));
    const flight = Math.max(0, -Math.cos(p)) * runT;
    const liftBell = Math.pow(flight, 0.7);

    const seat = torsoW * hipWidth * side;
    const yawOpen = pelvisYaw * torsoW * 0.12 * side;
    const hipFwd = swing * 0.08 * a * thighLen;
    const hipX = seat * rightX + hipFwd * sfx + yawOpen * rightX;
    const hipY0 = hipBaseY + hipFwd * sfy;

    const plantFlex = fullLeg * (0.12 + latFrac * 0.08) * runT;
    const swingFlex = fullLeg * (0.36 + latFrac * 0.22 + vertFrac * 0.14) * a;
    const flex = plantFlex * (1 - liftBell) + swingFlex * liftBell;
    const targetLen = Math.max(thighLen * 0.5, fullLeg - flex);
    const footLift = liftBell * maxLift;
    const spread = footSpread * side;

    const down = Math.max(targetLen * 0.4, targetLen - footLift);
    let footX: number;
    let footY: number;
    if (vertFrac > 0.25) {
      // Side-view stride on a shared center line (NOT per-hip outward).
      // Negated swing: plant pushes opposite travel (body goes forward).
      const along = -swing * strideLen * 1.15 * tipSign;
      const depth = -swing * strideLen * 0.2 * Math.sign(runFwdY || -1);
      footX = hipX * 0.2 + along;
      footY = hipY0 + down + depth;
      const dx = footX - hipX;
      const dy = footY - hipY0;
      const dl = Math.hypot(dx, dy) || 1;
      footX = hipX + (dx / dl) * targetLen;
      footY = hipY0 + (dy / dl) * targetLen;
    } else {
      // Lateral (and diagonals): stride along screen forward.
      let dirX = swing * strideLen * sfx + spread * rightX;
      let dirY = down + swing * strideLen * sfy;
      const dLen = Math.hypot(dirX, dirY) || 1;
      footX = hipX + (dirX / dLen) * targetLen;
      footY = hipY0 + (dirY / dLen) * targetLen;
    }
    if (plant > 0.25 && runT > 0.2) {
      const grip = cos01(plant * Math.PI) * 0.02 * shinLen * a;
      footX += moveFwdX * grip;
      footY += moveFwdY * grip;
    }

    const leg = ikJoint(
      hipX,
      hipY0,
      footX,
      footY,
      thighLen,
      shinLen,
      tipSign * (0.35 + vertFrac * 0.55) + sfx * latFrac * 0.7,
      -0.15 + sfy * 0.3 * runT - latFrac * 0.35 * liftBell,
    );

    // Vertical: explicit forward knee (toward tip + up) — never outward.
    if (vertFrac > 0.2) {
      const forward = 0.5 + liftBell * 0.45;
      const wantX = hipX * 0.15 + tipSign * thighLen * 0.7 * forward;
      const wantY =
        hipY0 + thighLen * (0.5 - liftBell * 0.55) + runFwdY * thighLen * 0.25;
      const kdx = wantX - hipX;
      const kdy = wantY - hipY0;
      const kl = Math.hypot(kdx, kdy) || 1;
      const kTarget = thighLen * (0.88 - liftBell * 0.1);
      leg.kx = hipX + (kdx / kl) * kTarget;
      leg.ky = hipY0 + (kdy / kl) * kTarget;
    }

    // Lateral: visible high knee on the swing leg.
    if (latFrac > 0.2 && liftBell > 0.1) {
      const wantX = hipX + sfx * thighLen * (0.55 + liftBell * 0.35);
      const wantY = hipY0 - thighLen * liftBell * 0.55;
      const kdx = wantX - hipX;
      const kdy = wantY - hipY0;
      const kl = Math.hypot(kdx, kdy) || 1;
      const kTarget = thighLen * (0.82 - liftBell * 0.08);
      leg.kx = hipX + (kdx / kl) * kTarget;
      leg.ky = hipY0 + (kdy / kl) * kTarget;
    }

    const armSeat = torsoW * 0.5 * side;
    const shoulderX =
      armSeat * rightX - pelvisYaw * rightX * torsoW * 0.07;
    const shoulderY0 = shoulderY;

    const ap = p + Math.PI;
    const armEase = Math.sin(ap - 0.12);
    const runArmAngle = armEase * 0.85 * a;
    const runElbowBend = 0.55 + Math.max(0, armEase) * 0.32 * a;

    const idleElbowX = shoulderX + side * upperArm * 0.35;
    const idleElbowY = shoulderY0 + upperArm * 0.75;
    const idleHandX = idleElbowX + side * foreArm * 0.12;
    const idleHandY = idleElbowY + foreArm * 0.7;

    const runElbow = projectSagittal(
      Math.sin(runArmAngle) * upperArm,
      Math.cos(runArmAngle) * upperArm,
      sfx,
      sfy,
      shoulderX,
      shoulderY0,
    );
    const runHand = projectSagittal(
      Math.sin(runArmAngle - runElbowBend) * foreArm,
      Math.cos(runArmAngle - runElbowBend) * foreArm,
      sfx,
      sfy,
      runElbow.x,
      runElbow.y,
    );

    const elbowX = idleElbowX * (1 - runT) + runElbow.x * runT;
    const elbowY = idleElbowY * (1 - runT) + runElbow.y * runT;
    const handX = idleHandX * (1 - runT) + runHand.x * runT;
    const handY = idleHandY * (1 - runT) + runHand.y * runT;

    poses.push({
      side,
      hipX,
      hipY: hipY0,
      kneeX: leg.kx,
      kneeY: leg.ky,
      footX: leg.fx,
      footY: leg.fy,
      shoulderX,
      shoulderY: shoulderY0,
      elbowX,
      elbowY,
      handX,
      handY,
      depth: swing + armEase * 0.2 * runT + side * 0.01,
    });
  }
  return { limbs: poses, pelvisYaw, vertFrac, latFrac, runT, tipSign };
}

/** Two-bone reach: put hand near target, keep a natural elbow bend. */
function reachArmToward(
  limb: LimbPose,
  targetX: number,
  targetY: number,
  upperArm: number,
  foreArm: number,
  opts?: { elbowOut?: number },
) {
  const dx = targetX - limb.shoulderX;
  const dy = targetY - limb.shoulderY;
  const dist = Math.hypot(dx, dy) || 1;
  const maxReach = upperArm + foreArm * 0.95;
  const reach = Math.min(dist, maxReach);
  const nx = dx / dist;
  const ny = dy / dist;
  // Elbow flares out for a readable push-dribble (not a straight stick arm).
  const side = limb.side;
  const flare = opts?.elbowOut ?? 0.35;
  const midX = limb.shoulderX + nx * upperArm * 0.68 - ny * side * upperArm * flare;
  const midY = limb.shoulderY + ny * upperArm * 0.68 + nx * side * upperArm * (flare * 0.85);
  limb.elbowX = midX;
  limb.elbowY = midY;
  limb.handX = limb.shoulderX + nx * reach;
  limb.handY = limb.shoulderY + ny * reach;
  limb.depth = 2.5;
}

function strokeLimb(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  color: string,
  shade?: string,
  tipWidth?: number,
) {
  const w1 = tipWidth ?? width;
  // Tapered capsule: thick near joint → thinner toward tip (thigh/calf/arm).
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const hw0 = width * 0.5;
  const hw1 = w1 * 0.5;

  const paint = (inflate: number, col: string) => {
    const a0 = hw0 * inflate;
    const a1 = hw1 * inflate;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x0 + nx * a0, y0 + ny * a0);
    ctx.lineTo(x1 + nx * a1, y1 + ny * a1);
    ctx.arc(x1, y1, a1, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
    ctx.lineTo(x0 - nx * a0, y0 - ny * a0);
    ctx.arc(x0, y0, a0, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
    ctx.closePath();
    ctx.fill();
  };
  if (shade) paint(1.14, shade);
  paint(1, color);
  if (shade) {
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = Math.max(1, Math.min(width, w1) * 0.18);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0 + nx * hw0 * 0.45, y0 + ny * hw0 * 0.45);
    ctx.lineTo(x1 + nx * hw1 * 0.45, y1 + ny * hw1 * 0.45);
    ctx.stroke();
  }
}

/**
 * Draw a MyCAREER / blacktop cartoon athlete: tall athletic build, big
 * expressive head, sleeveless jersey, baggy shorts, chunky white sneakers.
 * `x,y` is the gameplay center (torso); feet sit below on the court.
 */
export function drawCourtCallSprite(
  ctx: CanvasRenderingContext2D,
  opts: SpriteDrawOpts,
) {
  const {
    x,
    y,
    scale,
    dna,
    jersey,
    jerseyDark,
    shorts,
    faceX,
    faceY,
    vx,
    vy,
    now,
    controlled,
    lastName,
    labelColor,
    phaseOffset,
    pose,
    faceLive,
    outfit = "player",
    volumetric = false,
    ballVisual = null,
  } = opts;

  const s = scale;
  const speed = Math.hypot(vx, vy);
  const armsUp = pose === "shoot" || pose === "whistle" || pose === "toss";
  // Continuous blend — ignore micro collision jitter so planted feet stay still.
  const strideAmt =
    armsUp
      ? 0.04
      : Math.max(0, Math.min(1.15, (speed - 2.6) / 7.2));
  const moving = strideAmt > 0.08;
  const cadence = moving ? 0.85 + strideAmt * 0.95 : 0;
  const phase =
    cadence > 0 ? (now / 1000) * cadence * Math.PI * 2 + phaseOffset : phaseOffset;
  // Slight forward lean into the run — never a hop bounce.
  const lean = moving && !armsUp ? Math.min(0.08, strideAmt * 0.07) : 0;

  // Muscular athletic build, modestly scaled; head slightly cartoon-large.
  const v = volumetric ? 1.05 : 1;
  // Slightly oversized head so 3D planes + features read at court scale.
  const headR = 1.28 * s;
  const torsoW = 1.78 * s * v;
  const torsoH = 2.25 * s * v;
  const thighLen = 1.42 * s * v;
  const shinLen = 1.3 * s * v;
  const legSpan = thighLen + shinLen;
  const legW = 0.85 * s * v;
  const upperArm = 0.98 * s * v;
  const foreArm = 0.86 * s * v;
  const armW = 0.62 * s * v;
  const shoeR = 0.5 * s * v;
  const handSize = armW * 1.05;

  const cx = x;
  const cy = y;
  const ty = -torsoH * 0.42;

  // Court facing is (laneX, alongY). After the sideline control remap,
  // screen stride must match stick directions:
  //   stick up    → +lane → screen up
  //   stick right → −along → screen right
  const fl = Math.hypot(faceX, faceY) || 1;
  const courtFx = faceX / fl;
  const courtFy = faceY / fl;
  const strideX = -courtFy;
  const strideY = -courtFx;
  const fwdX = strideX;
  const fwdY = strideY;

  const gait = gaitLimbs(
    phase,
    strideAmt,
    torsoW,
    torsoH,
    ty,
    thighLen,
    shinLen,
    upperArm,
    foreArm,
    strideX,
    strideY,
  );
  const limbs = gait.limbs;
  const pelvisYaw = gait.pelvisYaw;
  const runBlend = gait.runT;
  // Hair only flows while moving (opposite screen stride).
  const hairFlowX = moving ? -fwdX * Math.min(0.5, speed / 16) : 0;
  const hairFlowY = moving ? -fwdY * Math.min(0.3, speed / 20) : 0;
  const hairBob = moving ? Math.sin(phase) * 0.08 * strideAmt : 0;

  // Neck follows facing + a light run sway (full torso yaw applied at draw).
  const ballNeck = ballVisual
    ? Math.atan2(ballVisual.x, Math.max(8, -ballVisual.y)) * 0.14
    : 0;
  const runNeckTurn = moving ? fwdX * 0.1 + Math.sin(phase) * 0.05 * strideAmt : 0;
  const neckNod = moving ? Math.cos(phase * 2) * 0.04 * strideAmt : 0;

  let dribbleHandSide: -1 | 1 | null = null;
  let dribbleLimb: LimbPose | null = null;
  if (armsUp) {
    for (const limb of limbs) {
      const isShootHand = limb.side === 1 || pose === "whistle";
      if (isShootHand) {
        // Whistle / toss / shoot — arm(s) high.
        const lift = pose === "toss" ? 1.15 : pose === "whistle" ? 0.95 : 1.05;
        limb.elbowX = limb.shoulderX + fwdX * upperArm * 0.3;
        limb.elbowY = limb.shoulderY - upperArm * lift;
        limb.handX = limb.elbowX + fwdX * foreArm * 0.45;
        limb.handY = limb.elbowY - foreArm * (pose === "whistle" ? 0.7 : 0.95);
      } else {
        limb.elbowX = limb.shoulderX + fwdX * upperArm * 0.35;
        limb.elbowY = limb.shoulderY - upperArm * 0.4;
        limb.handX = limb.elbowX + fwdX * foreArm * 0.55;
        limb.handY = limb.elbowY - foreArm * 0.2;
      }
      limb.depth = isShootHand ? 2 : 1;
    }
  } else if (ballVisual) {
    // Hand planted on the top of the ball — palm overlaps the sphere.
    const right = limbs.find((l) => l.side === 1)!;
    const left = limbs.find((l) => l.side === -1)!;
    const preferred = ballVisual.handSide === 1 ? right : left;
    const other = preferred === right ? left : right;
    const palmX = ballVisual.x;
    const palmY = ballVisual.y - ballVisual.r * 0.5;
    dribbleLimb = preferred;
    dribbleHandSide = preferred.side;
    reachArmToward(preferred, palmX, palmY, upperArm, foreArm, {
      elbowOut: 0.62 + (1 - ballVisual.lift) * 0.18,
    });
    // Snap palm onto the ball so layering always reads as control.
    preferred.handX = palmX;
    preferred.handY = palmY;
    // Off-hand guard — clear of the ball path.
    other.elbowX = other.shoulderX + fwdX * upperArm * 0.2 + other.side * armW * 0.95;
    other.elbowY = other.shoulderY + upperArm * 0.28;
    other.handX = other.elbowX + fwdX * foreArm * 0.15 + other.side * armW * 0.35;
    other.handY = other.elbowY + foreArm * 0.4;
    other.depth = 0.4;
  }

  /**
   * Vertical-axis yaw (standing turn), not a pitch/lean.
   * tipSign is opposite for up vs down so the 3/4 isn't the same both ways.
   */
  const vertFrac = gait.vertFrac;
  const yawAmt = Math.max(0, Math.min(1, vertFrac));
  const yawDir = gait.tipSign;
  const yawAng = yawAmt * (Math.PI / 3.4); // face-on → ~53° turn
  const yawC = Math.cos(yawAng);
  const yawS = Math.sin(yawAng);
  const yawPivot = yawDir * torsoW * 0.05 * yawS;
  if (yawAmt > 0.1) {
    for (const limb of limbs) {
      const near = limb.side === yawDir;
      // Body-space: shoulder on ±X, chest forward +Z. Yaw around vertical.
      const x0 = limb.shoulderX;
      limb.shoulderX =
        yawPivot + x0 * yawC + (near ? yawDir * torsoW * 0.08 * yawS : -yawDir * torsoW * 0.12 * yawS);
      limb.hipX = yawPivot * 0.65 + limb.hipX * yawC;
      limb.depth += near ? yawS * 0.4 : -yawS * 0.4;
    }
  }

  const sorted = [...limbs].sort((a, b) => a.depth - b.depth);
  const back = sorted[0]!;
  const front = sorted[1]!;

  const handModeFor = (side: -1 | 1): "open" | "fist" | "shoot" | "dribble" => {
    if (armsUp) return "shoot";
    if (dribbleHandSide === side) return "dribble";
    if (pose === "run" || moving) return "fist";
    return "open";
  };

  ctx.save();

  // Soft ground contact shadow (perspective footprint).
  ctx.fillStyle = volumetric ? "rgba(0,0,0,0.4)" : "rgba(0,0,0,0.32)";
  ctx.beginPath();
  ctx.ellipse(
    cx,
    cy + torsoH * 0.55 + legSpan + shoeR * 0.4,
    torsoW * (volumetric ? 1.15 : 0.95),
    (volumetric ? 0.42 : 0.55) * s,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  if (controlled) {
    const pulse = 0.35 + Math.sin(now / 140) * 0.22;
    ctx.strokeStyle = `rgba(255,247,237,${pulse})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy + torsoH * 0.55 + legSpan + shoeR * 0.4,
      torsoW * 1.15,
      0.68 * s,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  ctx.translate(cx, cy);
  // Run lean only on lateral cuts — on up/down it reads as limbo tip.
  if (lean > 0.01 && vertFrac < 0.35) {
    ctx.transform(1, lean * fwdY * 0.3, lean * fwdX * 0.45, 1, 0, 0);
  }
  // Pelvis yaw — shorts/hips twist with the stride.
  const pelvisSkew = pelvisYaw * 0.22;

  /**
   * Jordan-style high-top, always drawn as a flat court footprint.
   * Yaw is independent of the shin — idle shoes stay parallel (both toes
   * down-page); run shoes yaw toward stride. Never tip onto an edge.
   */
  const drawSneaker = (limb: LimbPose) => {
    // Idle: BOTH shoes locked parallel (toes straight down-page) — never diagonal.
    // Run: yaw with stride. Always a flat court footprint (no shin-follow tip).
    const runAng = Math.atan2(fwdY, fwdX);
    const yaw = Math.PI / 2 * (1 - runBlend) + runAng * runBlend;
    const tipX = Math.cos(yaw);
    const tipY = Math.sin(yaw);

    const ankleX = limb.footX;
    const ankleY = limb.footY;
    const soleX = ankleX + tipX * shoeR * 0.12;
    const soleY = ankleY + tipY * shoeR * 0.12;

    // Ankle hinge — visible joint between shin and shoe
    ctx.fillStyle = dna.skin;
    ctx.beginPath();
    ctx.arc(ankleX, ankleY, legW * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    ctx.beginPath();
    ctx.arc(ankleX + legW * 0.05, ankleY + legW * 0.04, legW * 0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(soleX, soleY);
    ctx.rotate(yaw);

    // Jordan AJ1 top-down footprint — shorter/fatter so it plants, not a tippy needle.
    // Local +X = toes, +Y = lateral edge.
    const len = shoeR * 1.32;
    const wid = shoeR * 1.08;

    // Contact shadow
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.beginPath();
    ctx.ellipse(0, wid * 0.08, len * 1.05, wid * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    // Black cupsole
    ctx.fillStyle = "#0a0a0a";
    ctx.beginPath();
    ctx.ellipse(0, 0, len, wid, 0, 0, Math.PI * 2);
    ctx.fill();

    // White midsole
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.ellipse(0, 0, len * 0.9, wid * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(-len * 0.04, 0, len * 0.78, wid * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // High-top collar around ankle
    ctx.fillStyle = "#eef2f7";
    ctx.beginPath();
    ctx.ellipse(-len * 0.4, 0, len * 0.32, wid * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#dde3ea";
    ctx.beginPath();
    ctx.ellipse(-len * 0.38, 0, len * 0.18, wid * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heel tab
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.ellipse(-len * 0.7, 0, len * 0.16, wid * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // Toe box + perforations
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(len * 0.52, 0, len * 0.38, wid * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c5ccd6";
    for (const [px, py] of [
      [0.42, -0.18],
      [0.55, -0.1],
      [0.65, 0],
      [0.55, 0.1],
      [0.42, 0.18],
    ] as const) {
      ctx.beginPath();
      ctx.arc(len * px, wid * py, shoeR * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lace stay
    ctx.fillStyle = "#e8edf4";
    ctx.beginPath();
    roundRect(ctx, -len * 0.18, -wid * 0.2, len * 0.5, wid * 0.4, shoeR * 0.08);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1.2, shoeR * 0.1);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-len * 0.1, -wid * 0.12);
    ctx.lineTo(0, wid * 0.05);
    ctx.lineTo(len * 0.12, -wid * 0.1);
    ctx.lineTo(len * 0.22, wid * 0.06);
    ctx.stroke();

    // Team swoosh along the outer flank (not a center stripe — that looked tippy).
    ctx.strokeStyle = jersey;
    ctx.lineWidth = Math.max(1.7, shoeR * 0.2);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-len * 0.2, wid * 0.42);
    ctx.quadraticCurveTo(len * 0.15, wid * 0.08, len * 0.55, wid * 0.38);
    ctx.stroke();

    ctx.restore();
  };

  const drawLeg = (limb: LimbPose) => {
    // Thigh → knee → ankle. Shoe is hinged at the ankle, not glued to the shin angle.
    strokeLimb(
      ctx,
      limb.hipX,
      limb.hipY,
      limb.kneeX,
      limb.kneeY,
      legW * 1.2,
      dna.skin,
      volumetric ? dna.skinShade : undefined,
      legW * 0.95,
    );
    strokeLimb(
      ctx,
      limb.kneeX,
      limb.kneeY,
      limb.footX,
      limb.footY,
      legW * 0.9,
      dna.skin,
      volumetric ? dna.skinShade : undefined,
      legW * 0.58,
    );
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.beginPath();
    ctx.arc(limb.kneeX, limb.kneeY, legW * 0.28, 0, Math.PI * 2);
    ctx.fill();
    drawSneaker(limb);
  };

  const drawArmUpper = (limb: LimbPose) => {
    // Deltoid / jersey sleeve + biceps.
    ctx.fillStyle = jerseyDark;
    ctx.beginPath();
    ctx.arc(limb.shoulderX, limb.shoulderY, armW * 0.85, 0, Math.PI * 2);
    ctx.fill();
    strokeLimb(
      ctx,
      limb.shoulderX,
      limb.shoulderY,
      limb.elbowX,
      limb.elbowY,
      armW * 1.15,
      dna.skin,
      volumetric ? dna.skinShade : undefined,
      armW * 0.95,
    );
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(
      (limb.shoulderX + limb.elbowX) / 2 - armW * 0.12,
      (limb.shoulderY + limb.elbowY) / 2,
      armW * 0.28,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.1)";
    ctx.beginPath();
    ctx.arc(limb.elbowX, limb.elbowY, armW * 0.28, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawArmLower = (limb: LimbPose) => {
    // Forearm + hand.
    strokeLimb(
      ctx,
      limb.elbowX,
      limb.elbowY,
      limb.handX,
      limb.handY,
      armW * 1.05,
      dna.skin,
      volumetric ? dna.skinShade : undefined,
      armW * 0.78,
    );
    const mode = handModeFor(limb.side);
    const handAng =
      mode === "dribble" && ballVisual
        ? Math.atan2(ballVisual.y - limb.handY, ballVisual.x - limb.handX) + Math.PI / 2
        : Math.atan2(limb.handY - limb.elbowY, limb.handX - limb.elbowX) + Math.PI / 2;
    drawHand(
      ctx,
      limb.handX,
      limb.handY,
      mode,
      dna.skin,
      dna.skinShade,
      handSize * (mode === "dribble" ? 1.15 : 1),
      handAng,
    );
  };

  const drawArm = (limb: LimbPose) => {
    drawArmUpper(limb);
    drawArmLower(limb);
  };

  drawLeg(back);
  // Off-arm / back arm only — dribble arm is painted after the ball.
  if (!dribbleLimb || back !== dribbleLimb) drawArm(back);

  // Soft sleeveless jersey — upright box yawed around vertical.
  // Local ±X scaled by cos(yaw); near (+yawDir) edge eases out, far tucks in.
  // All points keep the same Y as face-on (standing flat on the court).
  const xYaw = (localX: number) => {
    const nearSide = Math.sign(localX) === yawDir || (localX === 0 && yawDir > 0);
    const flare = nearSide ? 1 + yawS * 0.2 : 1 - yawS * 0.35;
    return yawPivot + localX * yawC * flare;
  };
  const sh = torsoW * 0.48;
  const chest = torsoW * 0.4;
  const waist = torsoW * 0.3;
  const twist = -pelvisSkew * torsoW * 0.28 * yawC;
  const jerseyGrad = ctx.createLinearGradient(xYaw(-sh), ty, xYaw(sh), ty + torsoH);
  if (yawAmt > 0.12) {
    // Far half in shade, near half lit — reads as a turned chest, not a tip.
    const far = mixHex(jersey, "#000000", 0.28 * yawAmt);
    const near = mixHex(jersey, "#ffffff", 0.06 * yawAmt);
    if (yawDir > 0) {
      jerseyGrad.addColorStop(0, far);
      jerseyGrad.addColorStop(0.4, jersey);
      jerseyGrad.addColorStop(1, mixHex(near, jerseyDark, 0.35));
    } else {
      jerseyGrad.addColorStop(0, mixHex(near, jerseyDark, 0.35));
      jerseyGrad.addColorStop(0.6, jersey);
      jerseyGrad.addColorStop(1, far);
    }
  } else {
    jerseyGrad.addColorStop(0, jersey);
    jerseyGrad.addColorStop(0.5, jersey);
    jerseyGrad.addColorStop(1, jerseyDark);
  }
  ctx.fillStyle = jerseyGrad;
  ctx.beginPath();
  ctx.moveTo(xYaw(-chest * 0.28), ty + torsoH * 0.04);
  ctx.quadraticCurveTo(yawPivot, ty + torsoH * 0.1, xYaw(chest * 0.28), ty + torsoH * 0.04);
  ctx.quadraticCurveTo(xYaw(sh * 0.85) + twist * 0.15, ty + torsoH * 0.08, xYaw(sh * 0.92) + twist * 0.2, ty + torsoH * 0.22);
  ctx.quadraticCurveTo(xYaw(chest * 0.95) + twist * 0.25, ty + torsoH * 0.48, xYaw(waist * 1.05) + twist * 0.4, ty + torsoH * 0.78);
  ctx.quadraticCurveTo(yawPivot, ty + torsoH * 0.84, xYaw(-waist * 1.05) + twist * 0.4, ty + torsoH * 0.78);
  ctx.quadraticCurveTo(xYaw(-chest * 0.95) + twist * 0.25, ty + torsoH * 0.48, xYaw(-sh * 0.92) + twist * 0.2, ty + torsoH * 0.22);
  ctx.quadraticCurveTo(xYaw(-sh * 0.85) + twist * 0.15, ty + torsoH * 0.08, xYaw(-chest * 0.28), ty + torsoH * 0.04);
  ctx.closePath();
  ctx.fill();
  // Referee zebra stripes on the jersey.
  if (outfit === "ref") {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xYaw(-chest * 0.28), ty + torsoH * 0.04);
    ctx.quadraticCurveTo(yawPivot, ty + torsoH * 0.1, xYaw(chest * 0.28), ty + torsoH * 0.04);
    ctx.quadraticCurveTo(xYaw(sh * 0.85) + twist * 0.15, ty + torsoH * 0.08, xYaw(sh * 0.92) + twist * 0.2, ty + torsoH * 0.22);
    ctx.quadraticCurveTo(xYaw(chest * 0.95) + twist * 0.25, ty + torsoH * 0.48, xYaw(waist * 1.05) + twist * 0.4, ty + torsoH * 0.78);
    ctx.quadraticCurveTo(yawPivot, ty + torsoH * 0.84, xYaw(-waist * 1.05) + twist * 0.4, ty + torsoH * 0.78);
    ctx.quadraticCurveTo(xYaw(-chest * 0.95) + twist * 0.25, ty + torsoH * 0.48, xYaw(-sh * 0.92) + twist * 0.2, ty + torsoH * 0.22);
    ctx.quadraticCurveTo(xYaw(-sh * 0.85) + twist * 0.15, ty + torsoH * 0.08, xYaw(-chest * 0.28), ty + torsoH * 0.04);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = "rgba(15, 15, 15, 0.92)";
    const stripeW = torsoW * 0.11;
    for (let i = -4; i <= 4; i++) {
      if (i % 2 === 0) continue;
      const sx0 = xYaw(i * stripeW * 0.55);
      ctx.fillRect(sx0 - stripeW * 0.35, ty + torsoH * 0.06, stripeW * 0.7, torsoH * 0.72);
    }
    ctx.restore();
  }
  if (volumetric) {
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    ctx.beginPath();
    ctx.ellipse(xYaw(-yawDir * chest * 0.25), ty + torsoH * 0.42, torsoW * 0.1 * yawC, torsoH * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.ellipse(xYaw(yawDir * chest * 0.2), ty + torsoH * 0.32, torsoW * 0.1 * yawC, torsoH * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  drawLeg(front);
  if (!dribbleLimb || front !== dribbleLimb) drawArm(front);

  // Two baggy pant sausages only — no waistband bar (that read as a hip brick).
  const leftHip = limbs.find((l) => l.side === -1)!;
  const rightHip = limbs.find((l) => l.side === 1)!;
  const midHipX = (leftHip.hipX + rightHip.hipX) * 0.5;
  const waistY = ty + torsoH * 0.7;

  // Darken shorts for shade without stealing jersey orange.
  const shortsShade = mixHex(shorts, "#000000", 0.28);

  const drawPantLeg = (limb: LimbPose) => {
    const cuffX = limb.hipX + (limb.kneeX - limb.hipX) * 0.55;
    const cuffY = limb.hipY + (limb.kneeY - limb.hipY) * 0.55;
    // Anchor on the hip seat — do NOT pull toward center (that merges into a brick).
    const topX = limb.hipX + (limb.hipX - midHipX) * 0.12;
    const topY = waistY - torsoH * 0.02;
    // Modest baggy shorts — not giant hip balloons.
    strokeLimb(
      ctx,
      topX,
      topY,
      cuffX,
      cuffY,
      legW * 1.28,
      shorts,
      volumetric ? shortsShade : undefined,
      legW * 1.22,
    );
    // Soft hem shadow (no big circular "kneepad")
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    ctx.beginPath();
    ctx.ellipse(cuffX, cuffY, legW * 0.55, legW * 0.22, Math.atan2(cuffY - topY, cuffX - topX), 0, Math.PI * 2);
    ctx.fill();
  };

  drawPantLeg(rightHip);
  drawPantLeg(leftHip);

  // Re-draw jersey hem over the pant tops so hips aren't a floating brick.
  ctx.fillStyle = jerseyDark;
  ctx.beginPath();
  ctx.moveTo(xYaw(-waist * 1.05) + twist * 0.4, ty + torsoH * 0.72);
  ctx.quadraticCurveTo(yawPivot, ty + torsoH * 0.8, xYaw(waist * 1.05) + twist * 0.4, ty + torsoH * 0.72);
  ctx.quadraticCurveTo(xYaw(waist * 0.9), ty + torsoH * 0.68, yawPivot, ty + torsoH * 0.66);
  ctx.quadraticCurveTo(xYaw(-waist * 0.9), ty + torsoH * 0.68, xYaw(-waist * 1.05) + twist * 0.4, ty + torsoH * 0.72);
  ctx.closePath();
  ctx.fill();

  // Ball behind the full dribble arm so a big rock never eats the silhouette.
  if (ballVisual && dribbleLimb) {
    const shadowScale = 1.05 + ballVisual.lift * 0.4;
    const alpha = 0.3 - ballVisual.lift * 0.18;
    ctx.fillStyle = `rgba(20,12,6,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(
      ballVisual.groundX,
      ballVisual.groundY,
      ballVisual.r * shadowScale,
      ballVisual.r * shadowScale * 0.36,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    drawBasketball(ctx, ballVisual.x, ballVisual.y, ballVisual.r, ballVisual.spin);
    // Entire arm + hand painted over the ball (shoulder → palm).
    drawArm(dribbleLimb);
  } else if (ballVisual) {
    drawBasketball(ctx, ballVisual.x, ballVisual.y, ballVisual.r, ballVisual.spin);
  }

  // Real neck: trapezoid from jersey scoop to under the jaw, then the head on top.
  // Neck/head rotate toward movement (lateral facing + vertical yaw, opposite up/down).
  const lookX =
    yawDir * yawAmt * 0.85 +
    (Math.abs(fwdX) > 0.15 ? fwdX * runBlend * 0.55 : 0) +
    ballNeck * 0.7 +
    runNeckTurn * 0.5;
  const look = Math.max(-1, Math.min(1, lookX));
  const neckLen = headR * (0.62 + yawAmt * 0.06);
  const collarY = ty + torsoH * 0.04;
  const collarW = torsoW * (0.3 - yawAmt * 0.03);
  const chinW = headR * 0.42;
  const collarX = yawPivot * 0.35;
  const chinX = collarX + look * headR * 0.55;
  const chinY = collarY - neckLen;
  const hx = chinX;
  const hy = chinY - headR * 0.55 + neckNod * headR;

  // Neck shaft — rounded cylinder feel (soft edges, cylinder shade).
  const nMidX = (collarX + chinX) * 0.5;
  const nMidY = (collarY + chinY) * 0.5;
  ctx.fillStyle = dna.skinShade;
  ctx.beginPath();
  ctx.moveTo(collarX - collarW, collarY + headR * 0.03);
  ctx.quadraticCurveTo(nMidX - chinW * 1.15, nMidY, chinX - chinW * 1.08, chinY + headR * 0.05);
  ctx.lineTo(chinX + chinW * 1.08, chinY + headR * 0.05);
  ctx.quadraticCurveTo(nMidX + chinW * 1.15, nMidY, collarX + collarW, collarY + headR * 0.03);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = dna.skin;
  ctx.beginPath();
  ctx.moveTo(collarX - collarW * 0.9, collarY);
  ctx.quadraticCurveTo(nMidX - chinW, nMidY, chinX - chinW, chinY);
  ctx.lineTo(chinX + chinW, chinY);
  ctx.quadraticCurveTo(nMidX + chinW, nMidY, collarX + collarW * 0.9, collarY);
  ctx.closePath();
  ctx.fill();
  if (volumetric) {
    const neckLit = ctx.createLinearGradient(
      nMidX - chinW * 1.1,
      nMidY,
      nMidX + chinW * 1.1,
      nMidY,
    );
    neckLit.addColorStop(0, "rgba(0,0,0,0.22)");
    neckLit.addColorStop(0.35, "rgba(255,255,255,0.08)");
    neckLit.addColorStop(0.55, "rgba(255,255,255,0.16)");
    neckLit.addColorStop(0.8, "rgba(0,0,0,0.05)");
    neckLit.addColorStop(1, "rgba(0,0,0,0.2)");
    ctx.fillStyle = neckLit;
    ctx.beginPath();
    ctx.moveTo(collarX - collarW * 0.9, collarY);
    ctx.quadraticCurveTo(nMidX - chinW, nMidY, chinX - chinW, chinY);
    ctx.lineTo(chinX + chinW, chinY);
    ctx.quadraticCurveTo(nMidX + chinW, nMidY, collarX + collarW * 0.9, collarY);
    ctx.closePath();
    ctx.fill();
  }
  // Jaw sit on the neck top.
  ctx.fillStyle = dna.skin;
  ctx.beginPath();
  ctx.ellipse(chinX, chinY + headR * 0.02, chinW * 1.08, headR * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  if (volumetric) {
    ctx.fillStyle = "rgba(0,0,0,0.1)";
    ctx.beginPath();
    ctx.ellipse(chinX, chinY + headR * 0.06, chinW * 0.95, headR * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFace(
    ctx,
    dna,
    hx,
    hy,
    headR,
    faceLive,
    hairFlowX,
    hairFlowY,
    hairBob,
    look,
  );

  ctx.restore();

  const labelY = cy + torsoH * 0.55 + legSpan + shoeR + 5;
  const fontSize = Math.max(10, Math.round(1.05 * s));
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(12,8,6,0.9)";
  ctx.strokeText(lastName, cx, labelY);
  ctx.fillStyle = outfit === "ref" ? "#fafafa" : labelColor;
  ctx.fillText(lastName, cx, labelY);
}
