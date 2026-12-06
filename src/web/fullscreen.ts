// Browser full screen (hides the browser's own tabs and address bar). Safari on older iPads only has the webkit names.
type WebkitDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type WebkitEl = HTMLElement & { webkitRequestFullscreen?: () => void };

export function fullscreenSupported(doc: Document): boolean {
  const d = doc as WebkitDoc;
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

export function isFullscreen(doc: Document): boolean {
  const d = doc as WebkitDoc;
  return Boolean(d.fullscreenElement || d.webkitFullscreenElement);
}

export async function toggleFullscreen(doc: Document): Promise<void> {
  const d = doc as WebkitDoc;
  try {
    if (isFullscreen(doc)) {
      if (d.exitFullscreen) await d.exitFullscreen();
      else d.webkitExitFullscreen?.();
      return;
    }
    const el = d.documentElement as WebkitEl;
    if (el.requestFullscreen) await el.requestFullscreen();
    else el.webkitRequestFullscreen?.();
  } catch {
    // the browser refused (e.g. not started by a tap); nothing to undo
  }
}

export function onFullscreenChange(doc: Document, fn: () => void): () => void {
  doc.addEventListener("fullscreenchange", fn);
  doc.addEventListener("webkitfullscreenchange", fn);
  return () => {
    doc.removeEventListener("fullscreenchange", fn);
    doc.removeEventListener("webkitfullscreenchange", fn);
  };
}
