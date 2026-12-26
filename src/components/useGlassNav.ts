import { useEffect, useRef, type RefObject } from "react";

// Where the capsule was last seen: on the website the bar is rebuilt on every page
let lastStyle: string | null = null;

/**
 * Bottom bar motion: one glass capsule slides under the active item.
 * While a finger is down it lifts, grows and follows the finger; letting go
 * opens the item under it, so the bar can be tapped or swiped across.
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
    const label = btn.querySelector("span");
    const w = Math.max(64, Math.min(btn.offsetWidth + 6, (label?.offsetWidth ?? 44) + 30));
    const h = inner.offsetHeight - 10;
    const cx = centerX ?? btn.offsetLeft + btn.offsetWidth / 2;
    const x = Math.max(4, Math.min(inner.offsetWidth - w - 4, cx - w / 2));
    pill.style.opacity = "1";
    pill.style.width = `${w}px`;
    pill.style.height = `${h}px`;
    pill.style.transform = `translate3d(${x}px, 5px, 0)`;
    pill.style.setProperty("--pill-color", btn.dataset.color || "#0b888f");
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
    const raf = requestAnimationFrame(settle);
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
      if (!dragging && Math.abs(e.clientX - startX) < 8) return;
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
      // A quick tap still shows the capsule grow before it settles
      timer = window.setTimeout(drop, Math.max(90, 280 - (performance.now() - downAt)));
    };
    const onClick = (e: MouseEvent) => {
      // Skip the browser's own click for the same touch; keyboard clicks have detail 0
      if (swallowClick && e.isTrusted && e.detail > 0) {
        swallowClick = false;
        if ((e.target as Element).closest(".ck-nav-fab")) return;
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
