type PlaybackTarget = { muted: boolean; play(): Promise<void> };
export type PlaybackResult = 'playing' | 'failed' | 'cancelled';
const errorName = (reason: unknown) => typeof reason === 'object' && reason !== null && 'name' in reason ? reason.name : '';

/** Always prefer sound, but retry muted when the browser requires a gesture. */
export async function playAutomatically(video: PlaybackTarget, isCurrent: () => boolean): Promise<PlaybackResult> {
  try {
    await video.play();
  } catch (reason) {
    if (!isCurrent() || errorName(reason) === 'AbortError') return 'cancelled';
    if (errorName(reason) !== 'NotAllowedError' || video.muted) return 'failed';
    video.muted = true;
    try {
      await video.play();
    } catch (fallbackError) {
      return !isCurrent() || errorName(fallbackError) === 'AbortError' ? 'cancelled' : 'failed';
    }
  }
  return isCurrent() ? 'playing' : 'cancelled';
}
