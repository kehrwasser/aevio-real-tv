export type Programme = {
  title: string;
  subtitle: string;
  description: string;
  start: number;
  end: number;
};
export type ChannelSchedule = {
  provider: string;
  updatedAt: number;
  status: 'ok' | 'stale';
  programmes: Programme[];
};
export type EpgFeed = { updatedAt: number | null; channels: Record<string, ChannelSchedule>; refreshing?: boolean };

const clock = new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'});
const day = new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'short',day:'2-digit',month:'2-digit'});
export const programmeTime = (timestamp: number, now: number) =>
  (day.format(timestamp) === day.format(now) ? '' : day.format(timestamp) + ' · ') + clock.format(timestamp);
export const isCurrent = (p: Programme, now: number) => p.start <= now && now < p.end;
export const futureProgrammes = (items: Programme[], now: number) => items.filter(p => p.end > now);
export const programmeProgress = (p: Programme, now: number) =>
  Math.max(0, Math.min(100, (now-p.start)/(p.end-p.start)*100));

// A gap in the schedule is not an airing programme. If source entries
// overlap, use the most recently started programme as the current one.
export function nowAndNext(items: Programme[], now: number) {
  const ordered = [...items].sort((a,b) => a.start-b.start);
  const current = ordered.filter(p => isCurrent(p,now)).at(-1);
  const next = ordered.find(p => p.start > now && (!current || p.start >= current.end));
  return {current,next};
}
