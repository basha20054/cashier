"use client";
import { useEffect, useRef, useState } from "react";

const SPLASH_KEY = "ck_splash_shown";
const FADE_AT_SEC = 3.9;
const DONE_AT_MS = 4400;

export default function AnimatedSplash() {
  const [phase, setPhase] = useState<"show" | "fading" | "done">("show");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gridRef = useRef<SVGGElement | null>(null);
  const consRef = useRef<SVGGElement | null>(null);
  const anchorsRef = useRef<SVGGElement | null>(null);
  const sparksRef = useRef<SVGGElement | null>(null);
  const tileFillRef = useRef<SVGRectElement | null>(null);
  const glyphFillRef = useRef<SVGGElement | null>(null);
  const strokesRef = useRef<SVGGElement | null>(null);
  const logoRef = useRef<SVGGElement | null>(null);
  const titleGRef = useRef<SVGGElement | null>(null);
  const blurRef = useRef<SVGFEGaussianBlurElement | null>(null);
  const lineGRef = useRef<SVGGElement | null>(null);
  const subRef = useRef<SVGTextElement | null>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SPLASH_KEY) === "1") {
        Promise.resolve().then(() => setPhase("done"));
        return;
      }
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      // ignore storage restrictions
    }

    const svg = svgRef.current;
    const g = gridRef.current;
    const cons = consRef.current;
    const anc = anchorsRef.current;
    const sp = sparksRef.current;
    if (!svg || !g || !cons || !anc || !sp) return;

    const NS = "http://www.w3.org/2000/svg";
    const clamp = (x: number) => Math.max(0, Math.min(1, x));
    const ease = (x: number) => {
      const c = clamp(x);
      return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
    };
    const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

    let gridHtml = "";
    for (let x = 0; x <= 1080; x += 90) {
      gridHtml += `<line x1="${x}" y1="0" x2="${x}" y2="1920" opacity="${x % 270 ? 0.035 : 0.06}"/>`;
    }
    for (let y = 0; y <= 1920; y += 90) {
      gridHtml += `<line x1="0" y1="${y}" x2="1080" y2="${y}" opacity="${y % 270 ? 0.035 : 0.06}"/>`;
    }
    g.innerHTML = gridHtml;

    const P = (x: number, y: number): [number, number] => [
      540 + (x - 965) * 0.3,
      760 + (y - 965) * 0.3,
    ];

    cons.innerHTML = "";
    const cl: SVGLineElement[] = [];
    [
      [660, 646, 544, 1441],
      [544, 1441, 1084, 1369],
      [891, 736, 1431, 542],
      [1431, 542, 1305, 841],
      [902, 713, 1505, 362],
    ].forEach((l) => {
      const a = P(l[0], l[1]);
      const b = P(l[2], l[3]);
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const k = 2.2;
      const e = document.createElementNS(NS, "line");
      e.setAttribute("x1", String(a[0] - dx * k));
      e.setAttribute("y1", String(a[1] - dy * k));
      e.setAttribute("x2", String(b[0] + dx * k));
      e.setAttribute("y2", String(b[1] + dy * k));
      cons.appendChild(e);
      cl.push(e);
    });

    const bb = document.createElementNS(NS, "rect");
    const A = P(544, 362);
    const B = P(1505, 1441);
    bb.setAttribute("x", String(A[0]));
    bb.setAttribute("y", String(A[1]));
    bb.setAttribute("width", String(B[0] - A[0]));
    bb.setAttribute("height", String(B[1] - A[1]));
    cons.appendChild(bb);

    anc.innerHTML = "";
    sp.innerHTML = "";

    const rawPaths = Array.from(svg.querySelectorAll<SVGGeometryElement>(".tr"));
    const timing: [number, number][] = [
      [0, 1.2],
      [0.15, 1.55],
      [0.95, 1.5],
      [1.1, 1.65],
      [1.25, 1.8],
    ];

    type TrackedPath = {
      el: SVGGeometryElement;
      t: [number, number];
      nodes: { el: SVGRectElement; f: number }[];
      pts?: number[][];
      cum?: number[];
      tot?: number;
      corner?: boolean;
      spark: [SVGCircleElement, SVGCircleElement];
    };

    const paths: TrackedPath[] = rawPaths.map((p, i) => {
      const o: TrackedPath = {
        el: p,
        t: timing[i] ?? [0, 1.2],
        nodes: [],
        spark: [document.createElementNS(NS, "circle"), document.createElementNS(NS, "circle")],
      };
      p.setAttribute("stroke-dasharray", "1 1");
      p.setAttribute("stroke-dashoffset", "1");
      p.setAttribute("pathLength", "1");

      const poly = p.getAttribute("data-poly");
      if (poly) {
        const pts = poly.split(" ").map((s) => s.split(",").map(Number));
        p.setAttribute("d", "M" + pts.map((q) => q.join(" ")).join("L") + "Z");
        const cum = [0];
        let tot = 0;
        for (let k = 1; k <= pts.length; k++) {
          const a = pts[k - 1];
          const b = pts[k % pts.length];
          tot += Math.hypot(b[0] - a[0], b[1] - a[1]);
          cum.push(tot);
        }
        pts.forEach((q, k) => {
          const r = document.createElementNS(NS, "rect");
          r.setAttribute("x", String(q[0] - 15));
          r.setAttribute("y", String(q[1] - 15));
          r.setAttribute("width", "30");
          r.setAttribute("height", "30");
          r.setAttribute("fill", "#14151A");
          r.setAttribute("stroke", k % 3 === 1 ? "#3fd0f0" : "#fff");
          r.setAttribute("stroke-width", "5");
          r.setAttribute("opacity", "0");
          anc.appendChild(r);
          o.nodes.push({ el: r, f: cum[k] / (tot || 1) });
        });
        o.pts = pts;
        o.cum = cum;
        o.tot = tot;
      } else {
        o.corner = true;
      }

      const [s1, s2] = o.spark;
      s1.setAttribute("r", "34");
      s1.setAttribute("fill", "#7ff6e6");
      s1.setAttribute("filter", "url(#ckSplashGlow)");
      s1.setAttribute("opacity", "0");
      s2.setAttribute("r", "11");
      s2.setAttribute("fill", "#fff");
      s2.setAttribute("opacity", "0");
      sp.appendChild(s1);
      sp.appendChild(s2);
      return o;
    });

    const pointAt = (o: TrackedPath, f: number): [number, number] => {
      const cum = o.cum!;
      const pts = o.pts!;
      const d = f * (o.tot ?? 0);
      let k = 1;
      while (k < cum.length - 1 && cum[k] < d) k++;
      const a = pts[k - 1];
      const b = pts[k % pts.length];
      const u = (d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    };

    const tilePoint = (f: number): [number, number] => {
      const x0 = 96;
      const y0 = 96;
      const w = 1738;
      const r = 400;
      const s = w - 2 * r;
      const arc = (Math.PI * r) / 2;
      let d = f * (4 * s + 4 * arc);
      const segs: (["l", number, number, number, number] | ["a", number, number, number])[] = [
        ["l", x0 + r, y0, 1, 0],
        ["a", x0 + w - r, y0 + r, -Math.PI / 2],
        ["l", x0 + w, y0 + r, 0, 1],
        ["a", x0 + w - r, y0 + w - r, 0],
        ["l", x0 + w - r, y0 + w, -1, 0],
        ["a", x0 + r, y0 + w - r, Math.PI / 2],
        ["l", x0, y0 + w - r, 0, -1],
        ["a", x0 + r, y0 + r, Math.PI],
      ];
      for (let i = 0; i < 8; i++) {
        const sg = segs[i];
        const L = sg[0] === "l" ? s : arc;
        if (d <= L || i === 7) {
          const u = clamp(d / L);
          if (sg[0] === "l") return [sg[1] + sg[3] * s * u, sg[2] + sg[4] * s * u];
          const ang = sg[3] + (u * Math.PI) / 2;
          return [sg[1] + r * Math.cos(ang), sg[2] + r * Math.sin(ang)];
        }
        d -= L;
      }
      return [x0 + r, y0];
    };

    const T0 = performance.now();
    let rafId = 0;
    let faded = false;

    const frame = (t: number) => {
      paths.forEach((o) => {
        const p = ease(seg(t, o.t[0], o.t[1]));
        o.el.setAttribute("stroke-dashoffset", String(1 - p));
        const live = p > 0 && p < 1;
        const pt = live ? (o.corner ? tilePoint(p) : pointAt(o, p)) : null;
        o.spark.forEach((c) => {
          if (pt) {
            c.setAttribute("cx", String(pt[0]));
            c.setAttribute("cy", String(pt[1]));
          }
          c.setAttribute("opacity", live ? "1" : "0");
        });
        const ao = 1 - ease(seg(t, 1.8, 2.25));
        o.nodes.forEach((n) => {
          n.el.setAttribute(
            "opacity",
            String(p > 0 ? Math.min(1, Math.max(0, (p - n.f + 0.03) * 25)) * ao : 0),
          );
        });
      });

      cons.setAttribute("opacity", String(ease(seg(t, 0.1, 0.5)) * (1 - ease(seg(t, 1.7, 2.3))) * 0.4));
      cl.forEach((l) => l.setAttribute("stroke-dashoffset", String(-t * 30)));

      const f = ease(seg(t, 1.8, 2.6));
      tileFillRef.current?.setAttribute("opacity", String(f));
      glyphFillRef.current?.setAttribute("opacity", String(f));
      strokesRef.current?.setAttribute("opacity", String(1 - ease(seg(t, 2.2, 2.7))));

      const pop = 1 + 0.012 * Math.sin(Math.PI * seg(t, 1.8, 2.7));
      logoRef.current?.setAttribute(
        "transform",
        `translate(540 760) scale(${0.3 * pop}) translate(-965 -965)`,
      );

      const a = ease(seg(t, 2.6, 3.3));
      titleGRef.current?.setAttribute("opacity", String(a));
      titleGRef.current?.setAttribute("transform", `translate(0 ${28 * (1 - a)})`);
      blurRef.current?.setAttribute("stdDeviation", (14 * (1 - a)).toFixed(2));

      const l = ease(seg(t, 2.9, 3.5));
      lineGRef.current?.setAttribute("opacity", String(l));
      lineGRef.current?.setAttribute("transform", `translate(540 1220) scale(${0.15 + 0.85 * l} 1)`);

      const sb = ease(seg(t, 3.25, 3.9));
      subRef.current?.setAttribute("opacity", String(sb));
      subRef.current?.setAttribute("transform", `translate(0 ${14 * (1 - sb)})`);
    };

    const loop = (now: number) => {
      const elapsed = (now - T0) / 1000;
      frame(elapsed);
      if (elapsed >= FADE_AT_SEC && !faded) {
        faded = true;
        setPhase("fading");
      }
      if (elapsed < 4.5) {
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);
    const doneTimer = setTimeout(() => setPhase("done"), DONE_AT_MS);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "done") return null;

  return (
    <div
      onClick={() => setPhase("done")}
      role="presentation"
      aria-label="شاشة الترحيب"
      dir="ltr"
      className={`fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden bg-[#14151A] transition-opacity duration-500 print:hidden ${
        phase === "fading" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <svg
        ref={svgRef}
        viewBox="0 0 1080 1920"
        xmlns="http://www.w3.org/2000/svg"
        className="h-dvh w-auto max-w-full cursor-pointer bg-[#14151A]"
        style={{ aspectRatio: "9/16" }}
      >
        <defs>
          <linearGradient id="ckSplashBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#14151A" />
            <stop offset="1" stopColor="#17181E" />
          </linearGradient>
          <linearGradient id="ckSplashTile" gradientUnits="userSpaceOnUse" x1="150" y1="150" x2="1780" y2="1780">
            <stop offset="0" stopColor="#00dc9c" />
            <stop offset=".5" stopColor="#05ad94" />
            <stop offset="1" stopColor="#107a90" />
          </linearGradient>
          <linearGradient id="ckSplashLn" x1="0" x2="1">
            <stop offset="0" stopColor="#00dc9c" stopOpacity="0" />
            <stop offset=".5" stopColor="#3fe8d0" />
            <stop offset="1" stopColor="#2aa8e8" stopOpacity="0" />
          </linearGradient>
          <filter id="ckSplashGlow" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
          <filter id="ckSplashSoft" x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur ref={blurRef} stdDeviation="0" />
          </filter>
          <filter id="ckSplashLglow" x="-10%" y="-1000%" width="120%" height="2200%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <rect width="1080" height="1920" fill="url(#ckSplashBg)" />
        <g ref={gridRef} stroke="#8fa3c4" strokeWidth="1" />
        <g ref={consRef} stroke="#3fd0e8" strokeWidth="1.5" strokeDasharray="10 10" fill="none" />

        <g ref={logoRef} transform="translate(540 760) scale(.3) translate(-965 -965)">
          <rect ref={tileFillRef} x="96" y="96" width="1738" height="1738" rx="400" fill="url(#ckSplashTile)" opacity="0" />
          <g ref={glyphFillRef} opacity="0" fill="#fff">
            <path d="M660 646L803 590L812 828L793 828L774 740L644 1246L1076 1192L1099 1154L760 1019L891 736L1431 542L1305 841L1279 838L1285 760L872 891L1203 1045L1084 1369L544 1441Z" />
            <path d="M1202 468L1505 362L1488 402L1184 510Z" />
            <path d="M1062 568L1480 420L1463 460L1044 610Z" />
            <path d="M919 673L1457 480L1441 518L902 713Z" />
          </g>
          <g ref={strokesRef} fill="none" strokeLinejoin="miter" strokeWidth="9">
            <rect className="tr" x="96" y="96" width="1738" height="1738" rx="400" stroke="#3fe8d0" strokeWidth="7" pathLength="1" />
            <path className="tr" data-poly="660,646 803,590 812,828 793,828 774,740 644,1246 1076,1192 1099,1154 760,1019 891,736 1431,542 1305,841 1279,838 1285,760 872,891 1203,1045 1084,1369 544,1441" stroke="#fff" />
            <path className="tr" data-poly="1202,468 1505,362 1488,402 1184,510" stroke="#fff" />
            <path className="tr" data-poly="1062,568 1480,420 1463,460 1044,610" stroke="#fff" />
            <path className="tr" data-poly="919,673 1457,480 1441,518 902,713" stroke="#fff" />
          </g>
          <g ref={anchorsRef} />
          <g ref={sparksRef} />
        </g>

        <g ref={titleGRef} opacity="0">
          <text
            x="540"
            y="1170"
            textAnchor="middle"
            fontSize="68"
            fontWeight="700"
            letterSpacing="6"
            fill="#f4f6fa"
            filter="url(#ckSplashSoft)"
          >
            Cashier
          </text>
        </g>
        <g ref={lineGRef} opacity="0" transform="translate(540 1220)">
          <rect x="-190" y="-3" width="380" height="6" fill="url(#ckSplashLn)" filter="url(#ckSplashLglow)" opacity=".8" />
          <rect x="-190" y="-1" width="380" height="2" fill="url(#ckSplashLn)" />
        </g>
        <text ref={subRef} x="540" y="1285" textAnchor="middle" fontSize="30" letterSpacing="2" fill="#8b909c" opacity="0" />
      </svg>
    </div>
  );
}
