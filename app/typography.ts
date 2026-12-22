// Keep this asset identical to the @font-face imported in layout.tsx. Probing
// the HTTP cache avoids both a competing transfer and a stale storage flag.
export async function useCachedFont() {
  try {
    const url = new URL(
      "pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
      import.meta.url,
    );
    const request = new Request(url, {
      mode: "same-origin",
      cache: "only-if-cached",
    });
    if (request.cache !== "only-if-cached") return;
    const response = await fetch(request);
    if (response.ok) loadFont();
  } catch {
    // A cache miss (or an unsupported cache mode) waits for the map.
  }
}

let loading: Promise<void> | undefined;
export function loadFont() {
  if (!document.fonts) return;
  loading ??= document.fonts
    .load('400 15px "Pretendard Variable"', "트래커")
    .then((faces) => {
      if (faces.length) document.documentElement.classList.add("pretendard");
    })
    .catch(() => {
      // Keep text readable on a failed or interrupted download.
      loading = undefined;
    });
}
