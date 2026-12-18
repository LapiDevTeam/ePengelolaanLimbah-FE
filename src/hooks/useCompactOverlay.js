import { useEffect } from "react";

// Detail popups (DetailAjuan / DetailBeritaAcara with `asModal`) are fullscreen
// overlays on every viewport size (phone, tablet, desktop). There is no longer a
// responsive "compact" switch, so only the shared scroll-lock helper lives here.

// Freezes the page behind a fullscreen overlay so touch-scroll never moves the
// list underneath. Only toggles overflow (no navigation / no re-render of the
// page) and restores the exact scroll offset on release.
export const useBodyScrollLock = (active) => {
  useEffect(() => {
    if (!active) return undefined;
    const { scrollX, scrollY } = window;
    const { body } = document;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = previousOverflow;
      if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
        window.scrollTo(scrollX, scrollY);
      }
    };
  }, [active]);
};
