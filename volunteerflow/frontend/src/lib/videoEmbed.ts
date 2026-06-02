// Shared video URL parsing for training sections.
// Single source of truth so the admin editor preview and the volunteer
// portal viewer can never drift apart (they used to have separate copies,
// and the weaker volunteer copy rejected valid YouTube links — e.g. a
// watch URL where `v=` was not the first query param, or /shorts/ links).

/**
 * Normalize any supported video URL to an embeddable URL.
 * Handles YouTube (watch?v= anywhere in the query, youtu.be, /embed/,
 * /shorts/, /live/, /v/), Vimeo, and direct video files (mp4/webm/ogg,
 * with or without a query string). Returns null if unsupported.
 */
export function getEmbedUrl(url: string): string | null {
  if (!url) return null;
  const u = url.trim();

  // YouTube — pull the 11-char video id from any supported shape
  const ytId =
    u.match(/[?&]v=([\w-]{11})/)?.[1] ||
    u.match(/youtu\.be\/([\w-]{11})/i)?.[1] ||
    u.match(/youtube\.com\/(?:embed|shorts|live|v)\/([\w-]{11})/i)?.[1];
  if (ytId) return `https://www.youtube.com/embed/${ytId}`;

  // Vimeo
  const vimeo = u.match(/vimeo\.com\/(\d+)/i);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;

  // Direct video file — allow a trailing query string (signed/CDN URLs)
  if (/\.(mp4|webm|ogg)(\?|$)/i.test(u)) return u;

  return null;
}

/** True if the URL points at a directly-playable video file. */
export function isDirectVideo(url: string): boolean {
  return /\.(mp4|webm|ogg)(\?|$)/i.test(url);
}
