import React, { useEffect, useRef, useState } from "react";
import { PAYMENT_PROVIDERS, type PaymentProviderId } from "../types";

export function BankProviderPicker({
  value,
  onChange,
}: {
  value: PaymentProviderId;
  onChange: (next: PaymentProviderId) => void;
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
      {PAYMENT_PROVIDERS.map((p) => {
        const selected = value === p.id;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.id)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: 8,
              borderRadius: 16,
              border: selected ? "2px solid var(--ck-emerald-700)" : "1px solid var(--ck-border)",
              background: selected ? "var(--ck-emerald-50)" : "var(--ck-surface)",
              color: "var(--ck-text)",
              fontWeight: 800,
              fontSize: 11,
            }}
          >
            <img
              src={p.logo}
              alt={p.label}
              style={{ width: 48, height: 48, borderRadius: 12, objectFit: "cover" }}
            />
            <span>{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function WhatsAppSupportCard() {
  const href =
    "https://wa.me/972597487181?text=" +
    encodeURIComponent("مرحباً، أستفسر بخصوص تطبيق كاشير");
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="ck-card ck-card--interactive"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        borderColor: "#c4e2d0",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            background: "#25D366",
            color: "#fff",
            display: "grid",
            placeItems: "center",
            fontWeight: 800,
            fontSize: 18,
          }}
        >
          💬
        </span>
        <div>
          <div style={{ fontWeight: 800, fontSize: 13 }}>تواصل مع الإدارة (واتساب)</div>
          <div dir="ltr" style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>
            +972 59 748 7181
          </div>
        </div>
      </div>
      <span style={{ fontWeight: 800, fontSize: 12, color: "#1c8a5f" }}>محادثة ‹</span>
    </a>
  );
}

export function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const [fading, setFading] = useState(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gridRef = useRef<SVGGElement | null>(null);
  const consRef = useRef<SVGGElement | null>(null);
  const anchorsRef = useRef<SVGGElement | null>(null);
  const sparksRef = useRef<SVGGElement | null>(null);
  const tileFillRef = useRef<SVGRectElement | null>(null);
  const glyphFillRef = useRef<SVGGElement | null>(null);
  const strokesRef = useRef<SVGGElement | null>(null);
  const logoRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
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
      960 + (y - 965) * 0.3,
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

    const T0 = performance.now();
    let rafId = 0;
    let didFade = false;

    const loop = (now: number) => {
      const t = (now - T0) / 1000;
      paths.forEach((o) => {
        const p = ease(seg(t, o.t[0], o.t[1]));
        o.el.setAttribute("stroke-dashoffset", String(1 - p));
        const live = p > 0 && p < 1 && !o.corner;
        const pt = live ? pointAt(o, p) : null;
        o.spark.forEach((c) => {
          if (pt) {
            c.setAttribute("cx", String(pt[0]));
            c.setAttribute("cy", String(pt[1]));
          }
          c.setAttribute("opacity", live ? "1" : "0");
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
        `translate(540 960) scale(${0.3 * pop}) translate(-965 -965)`,
      );

      if (t >= 2.8 && !didFade) {
        didFade = true;
        setFading(true);
      }
      if (t < 3.4) {
        rafId = requestAnimationFrame(loop);
      } else {
        onDoneRef.current();
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      onClick={onDone}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#14151A",
        opacity: fading ? 0 : 1,
        transition: "opacity 450ms ease",
      }}
    >
      <svg
        ref={svgRef}
        viewBox="0 0 1080 1920"
        xmlns="http://www.w3.org/2000/svg"
        style={{ height: "100dvh", maxWidth: "100vw", aspectRatio: "9/16" }}
      >
        <defs>
          <linearGradient id="ckSplashTile" gradientUnits="userSpaceOnUse" x1="150" y1="150" x2="1780" y2="1780">
            <stop offset="0" stopColor="#00dc9c" />
            <stop offset=".5" stopColor="#05ad94" />
            <stop offset="1" stopColor="#107a90" />
          </linearGradient>
          <filter id="ckSplashGlow" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
        </defs>
        <rect width="1080" height="1920" fill="#14151A" />
        <g ref={gridRef} stroke="#8fa3c4" strokeWidth="1" />
        <g ref={consRef} stroke="#3fd0e8" strokeWidth="1.5" strokeDasharray="10 10" fill="none" />
        <g ref={logoRef} transform="translate(540 960) scale(.3) translate(-965 -965)">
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
      </svg>
    </div>
  );
}
