import { useEffect } from "react";

// On iOS the keyboard can pan and shrink only the visual viewport.
// Move the app with the viewport, without stealing a user's manual scroll.
export function useKeyboard() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;
    let reveal = false;
    function layout() {
      const field = document.activeElement;
      const editable =
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement;
      const resized =
        viewport!.scale === 1 && innerHeight - viewport!.height > 80;
      const open = resized && (editable || root.hasAttribute("data-keyboard"));
      root.toggleAttribute("data-keyboard", open);
      if (open) {
        root.style.setProperty("--viewport-height", viewport!.height + "px");
        root.style.setProperty("--viewport-top", viewport!.offsetTop + "px");
      }
      if (reveal && editable) {
        const panel = field.closest<HTMLElement>(".scroll");
        if (panel) {
          const bounds = panel.getBoundingClientRect();
          const form = field.closest(".entry-reply");
          const rect =
            form && form.clientHeight + 48 <= bounds.height
              ? form.getBoundingClientRect()
              : field.getBoundingClientRect();
          const bottom = rect.bottom - bounds.bottom + 16;
          const top = rect.top - bounds.top - 32;
          if (top < 0) panel.scrollTop += top;
          else if (bottom > 0) panel.scrollTop += Math.min(top, bottom);
        }
      }
      reveal = false;
    }
    function schedule(e: Event) {
      if (e.type !== "scroll") reveal = true;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    }
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    document.addEventListener("focusin", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      document.removeEventListener("focusin", schedule);
      window.removeEventListener("resize", schedule);
      root.removeAttribute("data-keyboard");
      root.style.removeProperty("--viewport-height");
      root.style.removeProperty("--viewport-top");
    };
  }, []);
}
