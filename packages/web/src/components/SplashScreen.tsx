import React, { useEffect, useRef, useState } from 'react';

interface SplashScreenProps {
  /** Called once the splash fade-out finishes and the overlay can unmount. */
  onDone: () => void;
}

/** Exact filled handwritten W path copied verbatim from assets/ToWriting-logo.svg */
const W_RIBBON_PATH =
  'M 100 326 C 108 302, 126 304, 136 330 C 148 364, 158 404, 176 408 C 194 412, 214 360, 234 324 C 248 298, 266 302, 276 332 C 290 374, 304 412, 332 416 C 368 422, 412 346, 444 218 C 454 178, 458 144, 456 122 C 455 112, 444 110, 439 120 C 424 156, 414 202, 396 254 C 374 316, 352 372, 328 370 C 312 368, 302 334, 290 302 C 276 268, 244 264, 222 300 C 200 336, 184 378, 174 376 C 164 374, 156 340, 146 312 C 134 282, 108 280, 96 310 C 92 320, 96 332, 100 326 Z';

/** Exact averaged cubic Bezier centerline of W_RIBBON_PATH (computed from top & bottom edges). */
const W_CENTER_PATH =
  'M 98.0 318.0 C 108.0 291.0, 130.0 293.0, 141.0 321.0 C 152.0 352.0, 161.0 389.0, 175.0 392.0 C 189.0 395.0, 207.0 348.0, 228.0 312.0 C 246.0 281.0, 271.0 285.0, 283.0 317.0 C 296.0 354.0, 308.0 390.0, 330.0 393.0 C 360.0 397.0, 393.0 331.0, 420.0 236.0 C 434.0 190.0, 441.0 150.0, 447.5 121.0';

/** Resting nib pose inside ToWriting-logo.svg */
const REST_X = 174;
const REST_Y = 278;
const REST_ROT = -22;

/** Palette interpolation between paper/sage (writing phase) and sage-tile/white (final icon). */
const INK_START = [45, 110, 86] as const; // #2D6E56
const INK_END = [250, 251, 249] as const; // #FAFBF9
const CUT_START = [249, 248, 244] as const; // #F9F8F4 (paper background)
const CUT_END = [45, 110, 86] as const; // #2D6E56 (sage tile)

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function mixRgb(a: readonly [number, number, number], b: readonly [number, number, number], t: number) {
  const k = clamp01(t);
  return `rgb(${Math.round(lerp(a[0], b[0], k))}, ${Math.round(lerp(a[1], b[1], k))}, ${Math.round(lerp(a[2], b[2], k))})`;
}

/**
 * Calligraphic writing cadence: gentle touch-in, slight dwell through valleys/turns,
 * confident acceleration along the long sweeping right tail.
 */
function calligraphicProgress(u: number): number {
  const t = clamp01(u);
  // Subtle S-curve blended with slight acceleration toward the sweeping tail
  const smooth = easeInOutCubic(t);
  const flow = t * t * (2.6 - 1.6 * t);
  return clamp01(smooth * 0.58 + flow * 0.42);
}

/** Timeline constants (ms) */
const T_TOUCH = 160; // Pen arrives & lands on starting hook
const T_WRITE_END = 1140; // Pen finishes W sweeping tail
const T_MORPH_START = 1160; // Pen lifts back to rest & sage tile blooms in
const T_MORPH_END = 1620; // Icon locks into final app icon
const T_WORD_START = 1240; // "ToWriting" rises in
const T_CREDIT_START = 1440; // "Design by W1cheng" fades in
const T_EXIT_START = 2280; // Entire splash fades out
const T_DONE = 2720; // Unmount

export const SplashScreen: React.FC<SplashScreenProps> = ({ onDone }) => {
  const guideRef = useRef<SVGPathElement>(null);
  const maskPathRef = useRef<SVGPathElement>(null);
  const hookCapRef = useRef<SVGCircleElement>(null);
  const tipCapRef = useRef<SVGCircleElement>(null);
  const wFillRef = useRef<SVGPathElement>(null);
  const tileRef = useRef<SVGRectElement>(null);
  const tileWrapRef = useRef<SVGGElement>(null);
  const nibGroupRef = useRef<SVGGElement>(null);
  const nibBodyRef = useRef<SVGPathElement>(null);
  const nibCrownRef = useRef<SVGRectElement>(null);
  const nibSlitRef = useRef<SVGPathElement>(null);
  const nibHoleRef = useRef<SVGCircleElement>(null);
  const wordRef = useRef<HTMLDivElement>(null);
  const creditRef = useRef<HTMLDivElement>(null);

  const [exiting, setExiting] = useState(false);
  const skippedRef = useRef(false);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const iconBoxRef = useRef<HTMLDivElement>(null);

  const triggerExit = () => {
    if (skippedRef.current || doneRef.current) return;
    skippedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      if (!doneRef.current) {
        doneRef.current = true;
        onDoneRef.current();
      }
    }, 260);
  };

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      // Accessibility fallback: show completed lockup briefly and fade out
      if (wFillRef.current) {
        wFillRef.current.removeAttribute('mask');
        wFillRef.current.setAttribute('fill', '#FAFBF9');
      }
      if (tileRef.current) tileRef.current.setAttribute('opacity', '1');
      if (tileWrapRef.current) tileWrapRef.current.setAttribute('transform', 'translate(256 256) scale(1) translate(-256 -256)');
      if (nibGroupRef.current) nibGroupRef.current.setAttribute('transform', `translate(${REST_X} ${REST_Y}) rotate(${REST_ROT})`);
      if (nibBodyRef.current) nibBodyRef.current.setAttribute('fill', '#FAFBF9');
      if (nibCrownRef.current) nibCrownRef.current.setAttribute('fill', '#FAFBF9');
      if (nibSlitRef.current) nibSlitRef.current.setAttribute('fill', '#2D6E56');
      if (nibHoleRef.current) nibHoleRef.current.setAttribute('fill', '#2D6E56');
      if (wordRef.current) {
        wordRef.current.style.opacity = '1';
        wordRef.current.style.transform = 'translateY(0)';
      }
      if (creditRef.current) {
        creditRef.current.style.opacity = '1';
        creditRef.current.style.transform = 'translateY(0)';
      }

      const holdTimer = window.setTimeout(() => {
        if (!skippedRef.current && !doneRef.current) {
          setExiting(true);
          window.setTimeout(() => {
            if (!doneRef.current) {
              doneRef.current = true;
              onDoneRef.current();
            }
          }, 320);
        }
      }, 650);
      return () => window.clearTimeout(holdTimer);
    }

    const guide = guideRef.current;
    const maskPath = maskPathRef.current;
    if (!guide || !maskPath) return;

    const totalLen = guide.getTotalLength();
    const startPt = guide.getPointAtLength(0);
    const endPt = guide.getPointAtLength(totalLen);

    maskPath.style.strokeDasharray = `${totalLen} ${totalLen}`;
    maskPath.style.strokeDashoffset = `${totalLen}`;

    let rafId = 0;
    let startTime = 0;

    const renderFrame = (elapsed: number) => {
      // 1) W Stroke reveal
      const writeU = clamp01((elapsed - T_TOUCH) / (T_WRITE_END - T_TOUCH));
      const writeP = calligraphicProgress(writeU);
      const drawLen = writeP * totalLen;

      if (wFillRef.current) {
        if (writeP >= 0.992) {
          wFillRef.current.removeAttribute('mask');
        } else {
          wFillRef.current.setAttribute('mask', 'url(#tw-splash-w-mask)');
          // Tapered stroke width grows organically from left hook (28px) to sweeping right tail (54px)
          maskPath.style.strokeWidth = `${lerp(28, 54, clamp01(writeP * 1.18))}`;
          maskPath.style.strokeDashoffset = `${Math.max(0, totalLen - drawLen)}`;
          if (hookCapRef.current) {
            hookCapRef.current.setAttribute('opacity', `${clamp01(writeU / 0.06)}`);
          }
          if (tipCapRef.current) {
            tipCapRef.current.setAttribute('opacity', `${clamp01((writeP - 0.93) / 0.07)}`);
          }
        }
      }

      // 2) Fountain pen nib position & organic tilt
      let nibX = startPt.x;
      let nibY = startPt.y;
      let nibRot = -30;
      let nibScale = 1;
      let nibOpacity = 1;

      if (elapsed < T_TOUCH) {
        const k = easeOutCubic(clamp01(elapsed / T_TOUCH));
        nibX = lerp(startPt.x + 18, startPt.x, k);
        nibY = lerp(startPt.y - 28, startPt.y, k);
        nibRot = lerp(-18, -32, k);
        nibScale = lerp(1.06, 0.96, k);
        nibOpacity = clamp01(elapsed / (T_TOUCH * 0.65));
      } else if (elapsed <= T_WRITE_END) {
        const pt = guide.getPointAtLength(drawLen);
        const lookAhead = guide.getPointAtLength(Math.min(totalLen, drawLen + 8));
        const dx = lookAhead.x - pt.x;
        const dy = lookAhead.y - pt.y;
        const strokeAngle = Math.atan2(dy, dx); // radians
        // Subtle wrist articulation: tilts back slightly on upstrokes, presses forward on downstrokes
        const sway = Math.sin(strokeAngle) * 5.5;
        const tailLift = easeInOutCubic(clamp01((writeP - 0.8) / 0.2));
        nibX = pt.x;
        nibY = pt.y;
        nibRot = -31 + sway + tailLift * 7;
        nibScale = lerp(0.95, 1.0, tailLift);
        nibOpacity = 1;
      } else {
        const k = easeInOutCubic(clamp01((elapsed - T_MORPH_START) / (T_MORPH_END - T_MORPH_START)));
        // Gentle parabolic lift arc as the hand returns the nib to its resting mark
        const arc = Math.sin(k * Math.PI) * 52;
        nibX = lerp(endPt.x, REST_X, k);
        nibY = lerp(endPt.y, REST_Y, k) - arc;
        nibRot = lerp(-24, REST_ROT, k) - Math.sin(k * Math.PI) * 6;
        nibScale = 1 + Math.sin(k * Math.PI) * 0.04;
        nibOpacity = 1;
      }

      if (nibGroupRef.current) {
        nibGroupRef.current.setAttribute(
          'transform',
          `translate(${nibX.toFixed(2)} ${nibY.toFixed(2)}) rotate(${nibRot.toFixed(2)}) scale(${nibScale.toFixed(3)})`
        );
        nibGroupRef.current.setAttribute('opacity', nibOpacity.toFixed(3));
      }

      // 3) Icon lockup morph: sage rounded square blooms in, ink & nib invert cleanly to warm white
      const morphK = easeOutCubic(clamp01((elapsed - T_MORPH_START) / (T_MORPH_END - T_MORPH_START)));
      if (tileRef.current) {
        tileRef.current.setAttribute('opacity', morphK.toFixed(3));
      }
      if (tileWrapRef.current) {
        const tileScale = lerp(0.84, 1, morphK);
        tileWrapRef.current.setAttribute(
          'transform',
          `translate(256 256) scale(${tileScale.toFixed(4)}) translate(-256 -256)`
        );
      }
      if (iconBoxRef.current) {
        iconBoxRef.current.style.filter = `drop-shadow(0 16px 34px rgba(40, 100, 78, ${(morphK * 0.22).toFixed(3)}))`;
      }

      const inkColor = mixRgb(INK_START, INK_END, morphK);
      const cutColor = mixRgb(CUT_START, CUT_END, morphK);
      if (wFillRef.current) wFillRef.current.setAttribute('fill', inkColor);
      if (nibBodyRef.current) nibBodyRef.current.setAttribute('fill', inkColor);
      if (nibCrownRef.current) nibCrownRef.current.setAttribute('fill', inkColor);
      if (nibSlitRef.current) nibSlitRef.current.setAttribute('fill', cutColor);
      if (nibHoleRef.current) nibHoleRef.current.setAttribute('fill', cutColor);

      // 4) Wordmark & credit stagger
      const wordK = easeOutCubic(clamp01((elapsed - T_WORD_START) / 420));
      if (wordRef.current) {
        wordRef.current.style.opacity = wordK.toFixed(3);
        wordRef.current.style.transform = `translateY(${lerp(12, 0, wordK).toFixed(2)}px)`;
      }

      const creditK = easeOutCubic(clamp01((elapsed - T_CREDIT_START) / 400));
      if (creditRef.current) {
        creditRef.current.style.opacity = creditK.toFixed(3);
        creditRef.current.style.transform = `translateY(${lerp(8, 0, creditK).toFixed(2)}px)`;
      }

      // 5) Exit fade
      if (elapsed >= T_EXIT_START && !skippedRef.current) {
        skippedRef.current = true;
        setExiting(true);
      }
    };

    const tick = (now: number) => {
      if (!startTime) startTime = now;
      const elapsed = now - startTime;
      renderFrame(elapsed);

      if (elapsed < T_DONE && !doneRef.current) {
        rafId = window.requestAnimationFrame(tick);
      } else if (!doneRef.current) {
        doneRef.current = true;
        onDoneRef.current();
      }
    };

    // Paint initial frame synchronously so there is zero flash before first rAF
    renderFrame(0);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className={`tw-splash ${exiting ? 'is-exiting' : ''}`}
      onClick={triggerExit}
      role="presentation"
      aria-label="ToWriting 启动动画"
    >
      <div className="tw-splash-stage">
        <div ref={iconBoxRef} className="tw-splash-icon-box">
          <svg
            className="tw-splash-svg"
            viewBox="0 0 512 512"
            width="132"
            height="132"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="twSplashBgSage" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#28644E" />
                <stop offset="100%" stopColor="#387D64" />
              </linearGradient>

              <mask id="tw-splash-w-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
                <rect x="0" y="0" width="512" height="512" fill="#000" />
                <path
                  ref={maskPathRef}
                  d={W_CENTER_PATH}
                  fill="none"
                  stroke="#fff"
                  strokeWidth="28"
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                />
                {/* Ensure the rounded left entry hook and sharp upper-right tip never clip */}
                <circle ref={hookCapRef} cx="96" cy="319" r="18" fill="#fff" opacity="0" />
                <circle ref={tipCapRef} cx="448" cy="116" r="17" fill="#fff" opacity="0" />
              </mask>
            </defs>

            {/* Hidden geometry guide used to query exact pen tip coordinates */}
            <path ref={guideRef} d={W_CENTER_PATH} fill="none" stroke="none" />

            {/* Eucalyptus-sage rounded square tile (blooms in during morph) */}
            <g ref={tileWrapRef} transform="translate(256 256) scale(0.84) translate(-256 -256)">
              <rect
                ref={tileRef}
                x="0"
                y="0"
                width="512"
                height="512"
                rx="116"
                fill="url(#twSplashBgSage)"
                opacity="0"
              />
            </g>

            {/* Exact ToWriting handwritten W ribbon, revealed progressively */}
            <path
              ref={wFillRef}
              d={W_RIBBON_PATH}
              fill="#2D6E56"
              mask="url(#tw-splash-w-mask)"
            />

            {/* Exact ToWriting minimalist nib + integrated T crown (tip sits at local 0,0) */}
            <g ref={nibGroupRef} transform="translate(116 290) rotate(-18)" opacity="0">
              <path
                ref={nibBodyRef}
                d="M 0 0 L -46 -80 C -66 -116, -66 -146, -50 -174 L 50 -174 C 66 -146, 66 -116, 46 -80 Z"
                fill="#2D6E56"
              />
              <path
                ref={nibSlitRef}
                d="M -6 -108 L 6 -108 L 4 0 L -4 0 Z"
                fill="#F9F8F4"
              />
              <circle ref={nibHoleRef} cx="0" cy="-112" r="11" fill="#F9F8F4" />
              <rect
                ref={nibCrownRef}
                x="-72"
                y="-208"
                width="144"
                height="24"
                rx="12"
                fill="#2D6E56"
              />
            </g>
          </svg>
        </div>

        <div ref={wordRef} className="tw-splash-word">
          ToWriting
        </div>
        <div ref={creditRef} className="tw-splash-credit">
          Design by W1cheng
        </div>
      </div>
    </div>
  );
};
