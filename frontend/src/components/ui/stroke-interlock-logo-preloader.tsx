"use client";

import * as React from "react";

/* Stroke interlock logo preloader.
 *
 * On a pale field two outlined strokes swing in from opposite corners, tilted
 * in depth and faint, and lock together into a monogram. The field sinks to
 * deep forest green while the mark eases left; the first half of the wordmark
 * fades in letter by letter in white, the second half follows in the brand
 * accent, and the whole lockup eases back to its resting size.
 */

export const KSI_CYCLE = 3.95;
export const KSI_SETTLED = 2.0;
export const KSI_LETTER_GAP = 0.065;

export const KSI_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
export const KSI_INOUT = "cubic-bezier(0.65, 0, 0.35, 1)";
export const KSI_LOCK = "cubic-bezier(0.3, 1.25, 0.5, 1)";

export function ksiZoom(t: number): number {
  return t <= 0 ? 1 : 0.3 + 0.7 * Math.exp(-t / 0.66);
}

export type KsiStep = [number, string, string?];

export function ksiKeyframes(
  name: string,
  steps: KsiStep[],
  cycle: number
): string {
  let out = "@keyframes " + name + "{";
  for (const s of steps) {
    const pct =
      Math.round((Math.min(Math.max(s[0], 0), cycle) / cycle) * 100000) /
      1000;
    out +=
      pct +
      "%{" +
      s[1] +
      (s[2] ? "animation-timing-function:" + s[2] + ";" : "") +
      "}";
  }
  return out + "}";
}

export const KSI_FROM: [number, number, number, number, number, number][] = [
  [-5, -6, -12, 30, -38, 1],
  [17, 15, 14, -24, 32, 0.96],
];

export function ksiPose(
  dx: number,
  dy: number,
  rot: number,
  tx: number,
  ty: number,
  sc: number
): string {
  return (
    "transform:perspective(calc(var(--ksi-u) * 60)) translate(calc(var(--ksi-u) * " +
    dx +
    "),calc(var(--ksi-u) * " +
    dy +
    ")) rotate(" +
    rot +
    "deg) rotateX(" +
    tx +
    "deg) rotateY(" +
    ty +
    "deg) scale(" +
    sc +
    ");"
  );
}

const T = KSI_CYCLE;

function buildKeyframes(first: number, second: number): string {
  const O = KSI_OUT;
  const IO = KSI_INOUT;
  let k = "";
  k += ksiKeyframes(
    "ksi-night",
    [
      [0, "opacity:0;"],
      [0.62, "opacity:0;", IO],
      [1.05, "opacity:1;"],
      [3.35, "opacity:1;", IO],
      [3.95, "opacity:0;"],
      [T, "opacity:0;"],
    ],
    T
  );
  for (let i = 0; i < 2; i++) {
    const f = KSI_FROM[i];
    const a = i * 0.06;
    const home = ksiPose(0, 0, 0, 0, 0, 1);
    const away = ksiPose(f[0], f[1], f[2], f[3], f[4], f[5]);
    k += ksiKeyframes(
      "ksi-s" + i,
      [
        [0, away + "opacity:0;"],
        [0.04 + a, away + "opacity:0;", KSI_LOCK],
        [0.56 + a, home + "opacity:1;"],
        [3.3, home + "opacity:1;", IO],
        [3.66, home + "opacity:0;"],
        [3.7, away + "opacity:0;"],
        [T, away + "opacity:0;"],
      ],
      T
    );
  }
  k += ksiKeyframes(
    "ksi-ink",
    [
      [0, "opacity:.32;"],
      [0.12, "opacity:.32;", IO],
      [0.62, "opacity:1;"],
      [T, "opacity:1;"],
    ],
    T
  );
  const g = (x: string) => "grid-template-columns:" + x + ";";
  k += ksiKeyframes(
    "ksi-open",
    [
      [0, g("0fr")],
      [0.56, g("0fr"), O],
      [1.0, g("1fr")],
      [3.66, g("1fr")],
      [3.7, g("0fr")],
      [T, g("0fr")],
    ],
    T
  );
  k += ksiKeyframes(
    "ksi-open2",
    [
      [0, g("0fr")],
      [1.0, g("0fr"), O],
      [1.5, g("1fr")],
      [3.66, g("1fr")],
      [3.7, g("0fr")],
      [T, g("0fr")],
    ],
    T
  );
  const letter = (name: string, a: number, i: number) =>
    ksiKeyframes(
      name,
      [
        [
          0,
          "opacity:0;filter:blur(calc(var(--ksi-u) * 1.2));transform:translateX(calc(var(--ksi-u) * " +
            (1.2 + i * 0.25) +
            "));",
        ],
        [
          a,
          "opacity:0;filter:blur(calc(var(--ksi-u) * 1.2));transform:translateX(calc(var(--ksi-u) * " +
            (1.2 + i * 0.25) +
            "));",
          O,
        ],
        [a + 0.42, "opacity:1;filter:blur(0);transform:translateX(0);"],
        [3.3, "opacity:1;filter:blur(0);transform:translateX(0);", IO],
        [
          3.62,
          "opacity:0;filter:blur(calc(var(--ksi-u) * 0.7));transform:translateX(0);",
        ],
        [
          T,
          "opacity:0;filter:blur(calc(var(--ksi-u) * 1.2));transform:translateX(calc(var(--ksi-u) * 3));",
        ],
      ],
      T
    );
  for (let i = 0; i < first; i++)
    k += letter("ksi-a" + i, 0.6 + i * KSI_LETTER_GAP, i);
  for (let i = 0; i < second; i++)
    k += letter("ksi-b" + i, 1.04 + i * KSI_LETTER_GAP, i);
  const zoom: KsiStep[] = [];
  for (let t = 0; t <= 2.4 + 1e-9; t += 0.1)
    zoom.push([t, "transform:scale(" + ksiZoom(t).toFixed(4) + ");"]);
  const rest = "transform:scale(" + ksiZoom(2.4).toFixed(4) + ");";
  zoom.push(
    [3.66, rest],
    [3.7, "transform:scale(1);"],
    [T, "transform:scale(1);"]
  );
  k += ksiKeyframes("ksi-zoom", zoom, T);
  k += ksiKeyframes(
    "ksi-aura",
    [
      [0, "opacity:0;transform:scale(0.85);"],
      [0.62, "opacity:0;transform:scale(0.85);", IO],
      [1.35, "opacity:1;transform:scale(1);"],
      [3.35, "opacity:1;transform:scale(1);", IO],
      [3.95, "opacity:0;transform:scale(0.95);"],
      [T, "opacity:0;transform:scale(0.85);"],
    ],
    T
  );
  k += ksiKeyframes(
    "ksi-sub",
    [
      [0, "opacity:0;letter-spacing:0.42em;transform:translateY(calc(var(--ksi-u) * 1.6));"],
      [1.32, "opacity:0;letter-spacing:0.42em;transform:translateY(calc(var(--ksi-u) * 1.6));", O],
      [1.82, "opacity:0.88;letter-spacing:0.3em;transform:translateY(0);"],
      [3.3, "opacity:0.88;letter-spacing:0.3em;transform:translateY(0);", IO],
      [3.65, "opacity:0;letter-spacing:0.3em;transform:translateY(calc(var(--ksi-u) * -0.6));"],
      [T, "opacity:0;letter-spacing:0.42em;transform:translateY(calc(var(--ksi-u) * 1.6));"],
    ],
    T
  );
  k += ksiKeyframes(
    "ksi-rule",
    [
      [0, "opacity:0;transform:scaleX(0);"],
      [1.22, "opacity:0;transform:scaleX(0);", O],
      [1.72, "opacity:0.65;transform:scaleX(1);"],
      [3.3, "opacity:0.65;transform:scaleX(1);", IO],
      [3.65, "opacity:0;transform:scaleX(0);"],
      [T, "opacity:0;transform:scaleX(0);"],
    ],
    T
  );
  return k;
}

const CSS =
  ".ksi-root{position:relative;width:100%;overflow:hidden;container-type:size;background:var(--ksi-pale);isolation:isolate}" +
  ".ksi-root *{box-sizing:border-box}" +
  ".ksi-root .ksi-anim{animation-duration:var(--ksi-t);animation-iteration-count:var(--ksi-n);animation-fill-mode:both;animation-timing-function:linear}" +
  ".ksi-stage{position:absolute;inset:0;--ksi-u:min(1cqw,1.6cqh)}" +
  ".ksi-day{position:absolute;inset:0;background:radial-gradient(90% 80% at 30% 20%,var(--ksi-warm) 0%,transparent 70%),linear-gradient(160deg,var(--ksi-pale),var(--ksi-cool))}" +
  ".ksi-night{position:absolute;inset:0;background:radial-gradient(80% 70% at 45% 40%,var(--ksi-dusk) 0%,var(--ksi-navy) 60%,var(--ksi-deep) 100%);animation-name:ksi-night}" +
  ".ksi-center{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}" +
  ".ksi-zoom{flex:none;display:flex;align-items:center;transform-origin:50% 50%;animation-name:ksi-zoom}" +
  ".ksi-mark{position:relative;flex:none;width:calc(var(--ksi-u) * 32.3);height:calc(var(--ksi-u) * 38)}" +
  ".ksi-s{position:absolute;top:0;left:calc(var(--ksi-u) * -2.85);width:calc(var(--ksi-u) * 38);height:calc(var(--ksi-u) * 38);transform-origin:50% 50%;overflow:visible}" +
  ".ksi-s path{fill:none;stroke-linecap:round;stroke-linejoin:round}.ksi-s rect{fill:var(--ksi-blue)}" +
  ".ksi-ink{position:absolute;inset:0;animation-name:ksi-ink}" +
  ".ksi-word{display:grid;animation-name:ksi-open}" +
  ".ksi-word2{display:grid;animation-name:ksi-open2}" +
  ".ksi-clip{min-width:0;overflow:visible;display:flex;align-items:baseline}" +
  ".ksi-word{font-family:var(--ksi-font);font-weight:700;font-size:calc(var(--ksi-u) * 25);line-height:1;letter-spacing:-.01em;white-space:nowrap}" +
  ".ksi-type{display:flex;align-items:baseline;white-space:nowrap;padding-left:calc(var(--ksi-u) * 8.85);font-family:var(--ksi-font);font-weight:700;font-size:calc(var(--ksi-u) * 25);line-height:1;letter-spacing:-.01em}" +
  ".ksi-l{display:inline-block;color:var(--ksi-white)}" +
  ".ksi-l.ksi-two{color:var(--ksi-blue)}" +
  ".ksi-gap{display:inline-block;width:0}" +
  ".ksi-aura{position:absolute;width:calc(var(--ksi-u) * 110);height:calc(var(--ksi-u) * 65);border-radius:999px;background:radial-gradient(ellipse at center,color-mix(in srgb,var(--ksi-blue) 26%,transparent) 0%,transparent 68%);filter:blur(calc(var(--ksi-u) * 4));pointer-events:none;animation-name:ksi-aura}" +
  ".ksi-stack{display:flex;flex-direction:column;align-items:center}" +
  ".ksi-rule{width:calc(var(--ksi-u) * 54);height:1px;margin-top:calc(var(--ksi-u) * 4.2);background:linear-gradient(90deg,transparent,var(--ksi-blue),transparent);transform-origin:50% 50%;animation-name:ksi-rule}" +
  ".ksi-sub{margin-top:calc(var(--ksi-u) * 2.8);font-family:var(--ksi-font);font-size:calc(var(--ksi-u) * 2.9);font-weight:600;text-transform:uppercase;color:var(--ksi-white);white-space:nowrap;animation-name:ksi-sub}" +
  "@media (prefers-reduced-motion:reduce){.ksi-root .ksi-anim{animation-iteration-count:1;animation-delay:calc(var(--ksi-t) * -0.55);animation-play-state:paused}}";

export interface StrokeInterlockLogoPreloaderProps {
  /** First half of the wordmark, set in white. */
  word?: string;
  /** Second half, set in the brand accent. */
  accent?: string;
  /** Stage height. Use a definite length; it is not a percentage chain. */
  height?: number | string;
  /** Seconds for one loop. Everything scales with it. */
  duration?: number;
  /** Play forever (default) or once, stopping on the finished lockup. */
  loop?: boolean;
  /** Called once, when the first play-through reaches the finished lockup. */
  onComplete?: () => void;
  blue?: string;
  navy?: string;
  pale?: string;
  fontFamily?: string;
  className?: string;
}

export default function StrokeInterlockLogoPreloader({
  word = "NUTRI",
  accent = "GRAM",
  height = "100svh",
  duration = KSI_CYCLE,
  loop = true,
  onComplete,
  blue = "#F2C14E",
  navy = "#26432F",
  pale = "#F2F4EC",
  fontFamily = "var(--font-heading), 'Bricolage Grotesque', system-ui, sans-serif",
  className,
}: StrokeInterlockLogoPreloaderProps) {
  const a = Array.from(word);
  const b = Array.from(accent);
  const keyframes = React.useMemo(
    () => buildKeyframes(a.length, b.length),
    [a.length, b.length]
  );
  const uid = "ksi" + React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;
  const [still, setStill] = React.useState(false);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setStill(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  React.useEffect(() => {
    const at = still ? 0 : (KSI_SETTLED / KSI_CYCLE) * duration * 1000;
    const id = window.setTimeout(
      () => onCompleteRef.current && onCompleteRef.current(),
      at
    );
    return () => window.clearTimeout(id);
  }, [duration, still]);

  const vars = {
    height: height,
    "--ksi-t": duration + "s",
    "--ksi-n": loop ? "infinite" : String((KSI_SETTLED + 0.2) / KSI_CYCLE),
    "--ksi-blue": blue,
    "--ksi-navy": navy,
    "--ksi-deep": "color-mix(in srgb, " + navy + " 58%, #000)",
    "--ksi-dusk": "color-mix(in srgb, " + navy + " 82%, " + blue + ")",
    "--ksi-pale": pale,
    "--ksi-warm": "color-mix(in srgb, " + pale + " 70%, #f3e6d2)",
    "--ksi-cool": "color-mix(in srgb, " + pale + " 84%, #9db29f)",
    "--ksi-white": "#FFFFFF",
    "--ksi-font": fontFamily,
  } as React.CSSProperties;

  const strokes = [
    "M 66 14 H 28 Q 14 14 14 28 V 72 Q 14 86 28 86 H 30 C 42 86 44 66 54 56 C 62 48 74 46 74 34 C 74 24 64 22 58 30",
    "M 86 44 V 72 Q 86 86 72 86 H 50",
  ];

  return (
    <div
      className={"ksi-root" + (className ? " " + className : "")}
      style={vars}
      role="img"
      aria-label={word + accent}
      aria-busy={true}
    >
      <style>{CSS + keyframes}</style>
      <div className="ksi-stage">
        <div className="ksi-day" />
        <div className="ksi-night ksi-anim" />
        <div className="ksi-center">
          <div className="ksi-aura ksi-anim" aria-hidden="true" />
          <div className="ksi-stack">
            <div className="ksi-zoom ksi-anim">
              <div className="ksi-mark">
                <div className="ksi-ink ksi-anim">
                  {strokes.map((d, i) => (
                    <svg
                      key={i}
                      className="ksi-s ksi-anim"
                      viewBox="0 0 100 100"
                      style={{ animationName: "ksi-s" + i }}
                      aria-hidden="true"
                    >
                      <mask
                        id={uid + "m" + i}
                        maskUnits="userSpaceOnUse"
                        x="-10"
                        y="-10"
                        width="120"
                        height="120"
                      >
                        <path d={d} stroke="#fff" strokeWidth={15} />
                        <path d={d} stroke="#000" strokeWidth={6} />
                      </mask>
                      <rect
                        x="-10"
                        y="-10"
                        width="120"
                        height="120"
                        mask={"url(#" + uid + "m" + i + ")"}
                      />
                    </svg>
                  ))}
                </div>
              </div>
              <div className="ksi-word ksi-anim">
                <div className="ksi-clip" aria-hidden="true">
                  <div className="ksi-type">
                    {a.map((ch, i) => (
                      <span
                        key={"a" + i}
                        className="ksi-l ksi-anim"
                        style={{ animationName: "ksi-a" + i }}
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                  <div className="ksi-word2 ksi-anim">
                    <div className="ksi-clip">
                      <span className="ksi-gap" />
                      {b.map((ch, i) => (
                        <span
                          key={"b" + i}
                          className="ksi-l ksi-two ksi-anim"
                          style={{ animationName: "ksi-b" + i }}
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="ksi-rule ksi-anim" aria-hidden="true" />
            <p className="ksi-sub ksi-anim">
              Natural Pantry &nbsp;•&nbsp; Pure Ingredients
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

