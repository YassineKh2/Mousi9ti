import { Check } from "lucide-react";
import type { AccountFlow } from "../../lib/pageRoutes";
import "./MusicSideGraphic.css";

type MilestoneState = "done" | "current" | "ahead";

type StageCopy = {
  status: string;
  section: string;
  headline: string;
  body: string;
  position: number;
  sunOffset: number;
  readout: string;
  title: string;
  description: string;
};

// The neck is drawn as a road in one-point perspective: frets are evenly
// spaced in "depth" and projected toward a vanishing point on the horizon.
const VIEW_WIDTH = 800;
const VIEW_HEIGHT = 470;
const HORIZON_Y = 200;
const CENTER_X = 400;
const CAMERA_DEPTH = 2.4;
const FOCAL_LENGTH = 600;
const NUT_HALF_WIDTH = 230;
const FAR_FRET = 44;
const SUN_RADIUS = 100;

const round = (value: number) => Math.round(value * 100) / 100;
const depthScale = (depth: number) => CAMERA_DEPTH / (depth + CAMERA_DEPTH);
const yAt = (depth: number) => round(HORIZON_Y + FOCAL_LENGTH / (depth + CAMERA_DEPTH));
const halfWidthAt = (depth: number) => NUT_HALF_WIDTH * depthScale(depth);
const milestoneDepth = (fret: number) => (fret === 0 ? 0.4 : fret - 0.5);

const NEAR_DEPTH = FOCAL_LENGTH / (VIEW_HEIGHT + 24 - HORIZON_Y) - CAMERA_DEPTH;
const NEAR_Y = yAt(NEAR_DEPTH);
const NEAR_HALF_WIDTH = halfWidthAt(NEAR_DEPTH);
const NUT_Y = yAt(0);
const START_DEPTH = milestoneDepth(0);

const STRINGS = [
  { offset: -0.84, width: 2.8 },
  { offset: -0.5, width: 2.3 },
  { offset: -0.17, width: 1.9 },
  { offset: 0.17, width: 1.5 },
  { offset: 0.5, width: 1.2 },
  { offset: 0.84, width: 1 },
];
const FRETS = Array.from({ length: FAR_FRET }, (_, index) => index + 1);
const SINGLE_INLAYS = [3, 5, 7, 9, 15, 17, 19, 21, 27, 29, 31, 33, 39, 41, 43];
const DOUBLE_INLAYS = [12, 24, 36];
const TUNER_TICKS = Array.from({ length: 15 }, (_, index) => -70 + index * 10);

const MILESTONES = [
  { fret: 0, label: "DAY ONE", side: 1 },
  { fret: 3, label: "FIRST STREAK", side: -1 },
  { fret: 5, label: "FIRST SCALE", side: 1 },
  { fret: 7, label: "FIRST SONG", side: -1 },
  { fret: 12, label: "NEXT OCTAVE", side: 1 },
];
const MILESTONE_FRETS = new Set(MILESTONES.map((milestone) => milestone.fret));

const FLOATING_NOTES = [
  { x: 236, y: 122, glyph: "♪", size: 26, tone: "primary", delay: 0 },
  { x: 298, y: 62, glyph: "♫", size: 22, tone: "secondary", delay: 1.4 },
  { x: 530, y: 80, glyph: "♩", size: 26, tone: "tertiary", delay: 0.7 },
  { x: 580, y: 148, glyph: "♪", size: 18, tone: "primary", delay: 2.1 },
];

const STAGES: Record<AccountFlow, StageCopy> = {
  signUp: {
    status: "Ready",
    section: "Intro",
    headline: "Every great player started at fret zero.",
    body: "Streaks, scales and songs are waiting just up the road.",
    position: 0,
    sunOffset: 28,
    readout: "Fret 00",
    title: "Day one on the fretboard road",
    description:
      "A guitar neck stretches like a road toward a rising sun. A root-note marker waits at fret zero, with milestones ahead for a first streak, a first scale, a first song, and the next octave.",
  },
  signIn: {
    status: "Paused",
    section: "Reprise",
    headline: "Pick up right where the music stopped.",
    body: "Every session you log moves you further up the neck.",
    position: 5,
    sunOffset: -16,
    readout: "Fret 05",
    title: "Back on the fretboard road",
    description:
      "The root-note marker has travelled up the neck to the fifth fret. The first milestones behind it are lit as reached, and the road continues toward the sun.",
  },
  reset: {
    status: "Tuning",
    section: "Interlude",
    headline: "Let's get you back in tune.",
    body: "A quick retune and you'll be back on the road.",
    position: 5,
    sunOffset: 0,
    readout: "A4 · 440 Hz",
    title: "Retuning on the fretboard road",
    description:
      "The sun on the horizon becomes a tuner dial whose needle settles in tune, while the root-note marker keeps its place at the fifth fret.",
  },
};

const stringPoints = (offset: number, width: number) => {
  const nearX = CENTER_X + offset * NEAR_HALF_WIDTH;
  const halfStroke = (width * depthScale(NEAR_DEPTH)) / 2;
  return `${round(nearX - halfStroke)},${NEAR_Y} ${round(nearX + halfStroke)},${NEAR_Y} ${CENTER_X},${HORIZON_Y}`;
};

const trailPoints = (depth: number) => {
  const nearHalf = 0.17 * NUT_HALF_WIDTH;
  const farHalf = 0.17 * halfWidthAt(depth);
  const farY = yAt(depth);
  return `${round(CENTER_X - nearHalf)},${NUT_Y} ${round(CENTER_X + nearHalf)},${NUT_Y} ${round(CENTER_X + farHalf)},${farY} ${round(CENTER_X - farHalf)},${farY}`;
};

const inlayState = (fret: number, position: number): MilestoneState | "plain" => {
  if (!MILESTONE_FRETS.has(fret)) return "plain";
  if (fret < position) return "done";
  return fret === position ? "current" : "ahead";
};

export function MusicSideGraphic({ flow }: { flow: AccountFlow }) {
  const stage = STAGES[flow];
  const markerDepth = milestoneDepth(stage.position);
  const markerY = yAt(markerDepth);
  const markerScale = round(Math.max(0.5, depthScale(markerDepth) / depthScale(START_DEPTH)));
  const hasProgress = stage.position > 0;

  return (
    <aside
      aria-label="Your practice journey"
      className="journey-stage relative flex h-full flex-col overflow-hidden rounded-2xl border border-outline-variant/30 bg-surface-container-lowest shadow-xl"
    >
      <div className="absolute inset-x-0 top-0 z-10 p-4 sm:p-5 lg:relative lg:p-8 lg:pb-2">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-primary">
            <span className="journey-status-dot h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            {stage.status}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-on-surface-variant">
            {stage.section}
          </span>
        </div>
        <p
          key={`headline-${flow}`}
          className="journey-copy mt-6 hidden max-w-[22ch] text-balance font-mono text-[1.65rem] font-semibold leading-[1.15] tracking-tight text-on-surface lg:block xl:text-[2rem]"
        >
          {stage.headline}
        </p>
        <p
          key={`body-${flow}`}
          className="journey-copy mt-3 hidden max-w-[44ch] font-mono text-xs leading-relaxed text-on-surface-variant lg:block"
        >
          {stage.body}
        </p>
      </div>

      <div className="absolute inset-0 lg:relative lg:inset-auto lg:min-h-0 lg:flex-1">
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          preserveAspectRatio="xMidYMax meet"
          role="img"
          aria-labelledby="journey-scene-title journey-scene-description"
          className="journey-scene absolute inset-0 h-full w-full"
        >
          <title id="journey-scene-title">{stage.title}</title>
          <desc id="journey-scene-description">{stage.description}</desc>
          <defs>
            <clipPath id="journey-sky-clip">
              <rect x={-2000} y={-2000} width={4800} height={2000 + HORIZON_Y} />
            </clipPath>
            <clipPath id="journey-trail-clip">
              <rect
                className="journey-trail-reveal"
                x={0}
                y={0}
                width={VIEW_WIDTH}
                height={VIEW_HEIGHT}
                style={{ transform: `translateY(${markerY - 10}px)` }}
              />
            </clipPath>
            <linearGradient id="journey-sun-stroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--timer-arch-start, #4d8eff)" />
              <stop offset="50%" stopColor="var(--timer-arch-mid, #d8e2ff)" />
              <stop offset="100%" stopColor="var(--timer-arch-start, #4d8eff)" />
            </linearGradient>
            <radialGradient id="journey-sun-core">
              <stop offset="0%" stopColor="var(--timer-arch-mid, #d8e2ff)" stopOpacity="0.42" />
              <stop offset="55%" stopColor="var(--timer-arch-start, #4d8eff)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--timer-arch-start, #4d8eff)" stopOpacity="0.04" />
            </radialGradient>
            <radialGradient id="journey-sun-halo">
              <stop offset="60%" stopColor="var(--timer-arch-start, #4d8eff)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--timer-arch-start, #4d8eff)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="journey-sky-glow">
              <stop offset="0%" stopColor="var(--timer-arch-start, #4d8eff)" stopOpacity="0.26" />
              <stop offset="45%" stopColor="var(--timer-arch-start, #4d8eff)" stopOpacity="0.09" />
              <stop offset="100%" stopColor="var(--timer-arch-start, #4d8eff)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="journey-ground-glow">
              <stop offset="0%" stopColor="var(--timer-arch-mid, #d8e2ff)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--timer-arch-mid, #d8e2ff)" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="journey-horizon" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={VIEW_WIDTH} y2="0">
              <stop offset="0%" stopColor="var(--color-outline-variant)" stopOpacity="0" />
              <stop offset="22%" stopColor="var(--color-outline-variant)" stopOpacity="0.9" />
              <stop offset="50%" stopColor="var(--timer-arch-mid, #d8e2ff)" stopOpacity="0.9" />
              <stop offset="78%" stopColor="var(--color-outline-variant)" stopOpacity="0.9" />
              <stop offset="100%" stopColor="var(--color-outline-variant)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="journey-road" gradientUnits="userSpaceOnUse" x1="0" y1={NEAR_Y} x2="0" y2={HORIZON_Y}>
              <stop offset="0%" stopColor="var(--color-on-surface)" stopOpacity="0.08" />
              <stop offset="70%" stopColor="var(--color-on-surface)" stopOpacity="0.035" />
              <stop offset="100%" stopColor="var(--color-on-surface)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="journey-string" gradientUnits="userSpaceOnUse" x1="0" y1={NEAR_Y} x2="0" y2={HORIZON_Y}>
              <stop offset="0%" stopColor="var(--color-on-surface-variant)" stopOpacity="0.95" />
              <stop offset="100%" stopColor="var(--color-on-surface-variant)" stopOpacity="0.06" />
            </linearGradient>
            <linearGradient id="journey-binding" gradientUnits="userSpaceOnUse" x1="0" y1={NEAR_Y} x2="0" y2={HORIZON_Y}>
              <stop offset="0%" stopColor="var(--color-outline)" stopOpacity="0.75" />
              <stop offset="100%" stopColor="var(--color-outline)" stopOpacity="0.04" />
            </linearGradient>
            <linearGradient id="journey-trail" gradientUnits="userSpaceOnUse" x1="0" y1={NUT_Y} x2="0" y2={yAt(milestoneDepth(5))}>
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.14" />
            </linearGradient>
            <filter id="journey-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="9" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="journey-soft" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
          </defs>

          <g clipPath="url(#journey-sky-clip)">
            <ellipse cx={CENTER_X} cy={HORIZON_Y} rx={470} ry={200} fill="url(#journey-sky-glow)" />
            <g className="journey-sun" style={{ transform: `translateY(${stage.sunOffset}px)` }}>
              <g className="journey-sun__rise">
                {[0, 1, 2].map((ripple) => (
                  <circle
                    key={ripple}
                    className="journey-ripple"
                    cx={CENTER_X}
                    cy={HORIZON_Y}
                    r={SUN_RADIUS}
                    style={{ animationDelay: `${2 + ripple * 2.4}s` }}
                  />
                ))}
                <circle cx={CENTER_X} cy={HORIZON_Y} r={SUN_RADIUS * 1.6} fill="url(#journey-sun-halo)" />
                <circle cx={CENTER_X} cy={HORIZON_Y} r={SUN_RADIUS} fill="url(#journey-sun-core)" />
                <circle
                  cx={CENTER_X}
                  cy={HORIZON_Y}
                  r={SUN_RADIUS}
                  fill="none"
                  stroke="url(#journey-sun-stroke)"
                  strokeWidth={6}
                  filter="url(#journey-glow)"
                />
                {flow === "reset" && (
                  <g className="journey-tuner">
                    {TUNER_TICKS.map((angle) => {
                      const radians = (angle * Math.PI) / 180;
                      const inner = angle === 0 ? 108 : angle % 30 === 0 ? 112 : 115;
                      const outer = angle === 0 ? 130 : 122;
                      return (
                        <line
                          key={angle}
                          className={angle === 0 ? "journey-tuner__tick journey-tuner__tick--center" : "journey-tuner__tick"}
                          x1={round(CENTER_X + inner * Math.sin(radians))}
                          y1={round(HORIZON_Y - inner * Math.cos(radians))}
                          x2={round(CENTER_X + outer * Math.sin(radians))}
                          y2={round(HORIZON_Y - outer * Math.cos(radians))}
                        />
                      );
                    })}
                    <text className="journey-tuner__symbol" x={CENTER_X - 142} y={HORIZON_Y - 16} textAnchor="middle">♭</text>
                    <text className="journey-tuner__symbol" x={CENTER_X + 142} y={HORIZON_Y - 16} textAnchor="middle">♯</text>
                    <text className="journey-tuner__label font-mono" x={CENTER_X} y={HORIZON_Y - 142} textAnchor="middle">IN TUNE</text>
                    <g className="journey-tuner__needle">
                      <line x1={CENTER_X} y1={HORIZON_Y} x2={CENTER_X} y2={HORIZON_Y - 96} />
                    </g>
                  </g>
                )}
              </g>
            </g>
          </g>

          <line
            x1={-1600}
            y1={HORIZON_Y}
            x2={VIEW_WIDTH + 1600}
            y2={HORIZON_Y}
            stroke="url(#journey-horizon)"
            strokeWidth={1.2}
          />

          <g className="journey-road">
            <polygon
              points={`${round(CENTER_X - NEAR_HALF_WIDTH)},${NEAR_Y} ${round(CENTER_X + NEAR_HALF_WIDTH)},${NEAR_Y} ${CENTER_X},${HORIZON_Y}`}
              fill="url(#journey-road)"
            />
            <ellipse cx={CENTER_X} cy={HORIZON_Y} rx={330} ry={52} fill="url(#journey-ground-glow)" />
            <g clipPath="url(#journey-trail-clip)">
              <polygon
                className="journey-trail"
                points={trailPoints(milestoneDepth(5))}
                fill="url(#journey-trail)"
                style={{ opacity: hasProgress ? 1 : 0 }}
              />
            </g>
            {SINGLE_INLAYS.map((fret) => {
              const depth = fret - 0.5;
              const rx = 12 * depthScale(depth);
              return (
                <ellipse
                  key={`inlay-${fret}`}
                  className="journey-inlay"
                  data-state={inlayState(fret, stage.position)}
                  cx={CENTER_X}
                  cy={yAt(depth)}
                  rx={round(rx)}
                  ry={round(rx * 0.4)}
                />
              );
            })}
            {DOUBLE_INLAYS.flatMap((fret) => {
              const depth = fret - 0.5;
              const rx = 12 * depthScale(depth);
              const offset = 0.33 * halfWidthAt(depth);
              return [-1, 1].map((side) => (
                <ellipse
                  key={`inlay-${fret}-${side}`}
                  className="journey-inlay"
                  data-state={inlayState(fret, stage.position)}
                  cx={round(CENTER_X + side * offset)}
                  cy={yAt(depth)}
                  rx={round(rx)}
                  ry={round(rx * 0.4)}
                />
              ));
            })}
            {FRETS.map((fret) => {
              const scale = depthScale(fret);
              const halfWidth = halfWidthAt(fret);
              const y = yAt(fret);
              return (
                <line
                  key={`fret-${fret}`}
                  className="journey-fret"
                  x1={round(CENTER_X - halfWidth)}
                  y1={y}
                  x2={round(CENTER_X + halfWidth)}
                  y2={y}
                  strokeWidth={round(Math.max(0.4, 2.4 * scale))}
                  strokeOpacity={round(0.7 * scale ** 0.8)}
                  style={{ animationDelay: `${200 + fret * 28}ms` }}
                />
              );
            })}
            {[-1, 1].map((side) => (
              <line
                key={`binding-${side}`}
                x1={round(CENTER_X + side * NEAR_HALF_WIDTH)}
                y1={NEAR_Y}
                x2={CENTER_X}
                y2={HORIZON_Y}
                stroke="url(#journey-binding)"
                strokeWidth={1.4}
              />
            ))}
            {STRINGS.map((string) => (
              <polygon
                key={`string-${string.offset}`}
                points={stringPoints(string.offset, string.width)}
                fill="url(#journey-string)"
              />
            ))}
            <rect
              className="journey-nut"
              x={round(CENTER_X - NUT_HALF_WIDTH - 5)}
              y={NUT_Y - 4}
              width={round((NUT_HALF_WIDTH + 5) * 2)}
              height={7}
              rx={2}
            />
          </g>

          {hasProgress && (
            <g className="journey-start-flag">
              <line x1={CENTER_X} y1={yAt(START_DEPTH)} x2={CENTER_X} y2={yAt(START_DEPTH) - 24} />
              <path d={`M${CENTER_X} ${yAt(START_DEPTH) - 24} l15 5 l-15 5 z`} />
            </g>
          )}

          <g className="journey-milestones">
            {MILESTONES.map((milestone, index) => {
              const depth = milestoneDepth(milestone.fret);
              const y = yAt(depth);
              const edge = halfWidthAt(depth);
              const side = milestone.side;
              const state: MilestoneState = milestone.fret < stage.position
                ? "done"
                : milestone.fret === stage.position
                  ? "current"
                  : "ahead";
              const startX = CENTER_X + side * (milestone.fret === 12 ? 0.33 * edge + 6 : 16 * depthScale(depth) + 6);
              const tickX = CENTER_X + side * (edge + 14);
              const textX = round(CENTER_X + side * (edge + 23));
              const anchor = side < 0 ? "end" : "start";
              const number = String(milestone.fret).padStart(2, "0");
              return (
                <g
                  key={milestone.fret}
                  className="journey-milestone"
                  data-state={state}
                  style={{ animationDelay: `${1100 + index * 130}ms` }}
                >
                  <line className="journey-milestone__leader" x1={round(startX)} y1={y} x2={round(tickX)} y2={y} />
                  <circle className="journey-milestone__tick" cx={round(tickX)} cy={y} r={2.4} />
                  <text className="journey-milestone__text font-mono" x={textX} y={y + 3.8} textAnchor={anchor}>
                    {side < 0 ? (
                      <>
                        {state === "done" && <tspan className="journey-milestone__check">✓ </tspan>}
                        <tspan>{milestone.label}</tspan>
                        <tspan className="journey-milestone__number" dx={10}>{number}</tspan>
                      </>
                    ) : (
                      <>
                        <tspan className="journey-milestone__number">{number}</tspan>
                        <tspan dx={10}>{milestone.label}</tspan>
                        {state === "done" && <tspan className="journey-milestone__check"> ✓</tspan>}
                      </>
                    )}
                  </text>
                  {state === "current" && (
                    <text className="journey-milestone__here font-mono" x={textX} y={y + 19} textAnchor={anchor}>
                      YOU ARE HERE
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          <g
            className="journey-marker"
            style={{ transform: `translate(${CENTER_X}px, ${markerY}px) scale(${markerScale})` }}
          >
            <g className="journey-marker__drop">
              <ellipse className="journey-marker__shadow" cx={0} cy={0} rx={21} ry={5} />
              <circle className="journey-marker__glow" cx={0} cy={-19} r={20} filter="url(#journey-soft)" />
              <circle className="journey-marker__pulse" cx={0} cy={-19} r={17} />
              <circle className="journey-marker__core" cx={0} cy={-19} r={17} />
              <text className="journey-marker__label font-mono" x={0} y={-19} textAnchor="middle" dominantBaseline="central">
                R
              </text>
            </g>
          </g>

          {FLOATING_NOTES.map((note) => (
            <text
              key={`${note.x}-${note.y}`}
              className={`journey-note journey-note--${note.tone}`}
              x={note.x}
              y={note.y}
              fontSize={note.size}
              style={{ animationDelay: `${1.6 + note.delay * 0.3}s, ${1.6 + note.delay}s` }}
            >
              {note.glyph}
            </text>
          ))}
        </svg>
      </div>

      <div className="relative z-10 hidden items-center gap-5 border-t border-outline-variant/30 bg-surface-container-lowest px-8 py-3.5 font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-variant lg:flex">
        <span className="text-on-surface-variant/70">Markers</span>
        <span className="flex items-center gap-2">
          <span
            className="grid h-4 w-4 place-items-center rounded-full bg-primary text-[8px] font-bold tracking-normal text-on-primary"
            aria-hidden="true"
          >
            R
          </span>
          You are here
        </span>
        <span className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-on-surface-variant/80" aria-hidden="true" />
          Milestone
        </span>
        {hasProgress && (
          <span className="flex items-center gap-1.5">
            <Check size={12} className="text-tertiary" aria-hidden="true" />
            Reached
          </span>
        )}
        <span className="ml-auto tabular-nums text-on-surface">{stage.readout}</span>
      </div>
    </aside>
  );
}
