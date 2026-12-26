import { useEffect, useRef, type RefObject } from "react";

// Where the capsule was last seen: on the website the bar is rebuilt on every page
let lastStyle: string | null = null;
// Last icon animation, so it plays once per opened tab
let played: { tab: string | null; at: number } = { tab: null, at: 0 };

function replay(el: Element, cls: string) {
  el.classList.remove(cls);
  void el.getBoundingClientRect();
  el.classList.add(cls);
}

function playIcon(btn: HTMLElement, pill: HTMLElement | null) {
  const icon = btn.querySelector(".ni");
  if (icon) replay(icon, "is-playing");
  if (pill) replay(pill, "is-growing");
  played = { tab: btn.dataset.tab ?? null, at: performance.now() };
}

/**
 * Bottom bar motion: one glass capsule slides under the active item and its icon
 * plays a short animation. The capsule also follows a finger that swipes across
 * the bar; letting go opens the item under it.
 */
export function useGlassNav(
  innerRef: RefObject<HTMLDivElement | null>,
  pillRef: RefObject<HTMLDivElement | null>,
  deps: readonly unknown[],
) {
  const liftedRef = useRef(false);
  // Item just opened, until its page is on screen
  const pendingRef = useRef<HTMLElement | null>(null);

  const place = (btn: HTMLElement | null, centerX?: number) => {
    const inner = innerRef.current;
    const pill = pillRef.current;
    if (!inner || !pill) return;
    if (!btn) {
      pill.style.opacity = "0";
      return;
    }
    // A little larger than the tab, centred on it
    const w = btn.offsetWidth + 8;
    const cx = centerX ?? btn.offsetLeft + btn.offsetWidth / 2;
    const x = Math.max(2, Math.min(inner.offsetWidth - w - 2, cx - w / 2));
    pill.style.opacity = "1";
    pill.style.width = `${w}px`;
    pill.style.height = `${inner.offsetHeight - 8}px`;
    // `translate`, not `transform`: the grow animation uses `scale`, which would
    // also multiply a transform offset and push the capsule sideways
    pill.style.translate = `${x}px 4px`;
    pill.style.setProperty("--pill-rgb", btn.dataset.rgb || "34, 211, 238");
    lastStyle = pill.style.cssText;
  };

  const active = () => innerRef.current?.querySelector<HTMLElement>(".ck-nav-item.is-active") ?? null;

  useEffect(() => {
    const pill = pillRef.current;
    if (!pill) return;
    // First paint: start from the last position instead of sweeping in from the edge
    pill.style.transition = "none";
    if (lastStyle) pill.style.cssText = lastStyle + "transition:none;";
    else place(active());
    void pill.offsetWidth;
    pill.style.transition = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    pendingRef.current = null;
    const settle = () => {
      if (!liftedRef.current) place(active());
    };
    const raf = requestAnimationFrame(() => {
      settle();
      const now = active();
      const icon = now?.querySelector(".ni");
      if (!now || !icon) return;
      // Opened from elsewhere, or the bar was rebuilt before the animation ended
      const cutShort = performance.now() - played.at < 850 && !icon.classList.contains("is-playing");
      if (played.tab !== now.dataset.tab || cutShort) playIcon(now, pillRef.current);
    });
    window.addEventListener("resize", settle);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", settle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const mountKey = deps[1];
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    let pointer: number | null = null;
    let startX = 0;
    let dragging = false;
    let near: HTMLElement | null = null;
    let downAt = 0;
    let timer = 0;
    let giveUp = 0;
    let swallowClick = false;

    const items = () => Array.from(inner.querySelectorAll<HTMLElement>(".ck-nav-item"));
    const setNear = (el: HTMLElement | null) => {
      if (near === el) return;
      near?.classList.remove("is-near");
      el?.classList.add("is-near");
      near = el;
    };
    const drop = () => {
      liftedRef.current = false;
      inner.classList.remove("is-lifted", "is-dragging");
      setNear(null);
      place(pendingRef.current ?? active());
    };
    const open = (el: HTMLElement) => {
      if (!el.classList.contains("is-active")) {
        pendingRef.current = el;
        // If the page never opens (offline), go back to the real one
        window.clearTimeout(giveUp);
        giveUp = window.setTimeout(() => {
          pendingRef.current = null;
          if (!liftedRef.current) place(active());
        }, 6000);
      }
      playIcon(el, pillRef.current);
      el.click();
    };
    const noDrag = (e: Event) => e.preventDefault();

    const onDown = (e: PointerEvent) => {
      const btn = (e.target as Element).closest<HTMLElement>(".ck-nav-item");
      if (!btn || pointer !== null || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      window.clearTimeout(timer);
      pointer = e.pointerId;
      startX = e.clientX;
      dragging = false;
      swallowClick = false;
      downAt = performance.now();
      liftedRef.current = true;
      inner.classList.add("is-lifted");
      setNear(btn);
      place(btn);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (!dragging && Math.abs(e.clientX - startX) < 16) return; // a tap that rolls a little is not a swipe
      dragging = true;
      inner.classList.add("is-dragging");
      const x = e.clientX - inner.getBoundingClientRect().left;
      const mid = (b: HTMLElement) => b.offsetLeft + b.offsetWidth / 2;
      const closest = items().reduce((a, b) => (Math.abs(mid(b) - x) < Math.abs(mid(a) - x) ? b : a));
      setNear(closest);
      place(closest, x);
    };
    const onEnd = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      const target = near;
      const inside = inner.contains(document.elementFromPoint(e.clientX, e.clientY));
      if (e.type === "pointerup" && target && (dragging || inside)) {
        inner.classList.remove("is-dragging");
        place(target);
        // Open it here: browsers can drop the click that follows a quick swipe
        open(target);
        swallowClick = true;
      }
      timer = window.setTimeout(drop, Math.max(90, 280 - (performance.now() - downAt)));
    };
    const onClick = (e: MouseEvent) => {
      // Skip the browser's own click for the same touch; keyboard clicks have detail 0
      if (swallowClick && e.isTrusted && e.detail > 0) {
        swallowClick = false;
        e.preventDefault();
        e.stopPropagation();
      }
    };

    inner.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    inner.addEventListener("click", onClick, true);
    inner.addEventListener("dragstart", noDrag);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(giveUp);
      liftedRef.current = false;
      inner.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      inner.removeEventListener("click", onClick, true);
      inner.removeEventListener("dragstart", noDrag);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mountKey]);
}
