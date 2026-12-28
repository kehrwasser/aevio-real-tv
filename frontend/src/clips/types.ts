export interface Clip {
  id: string;
  title: string;
  source: string;
  topic: string;
  description: string;
  url: string;
  pageUrl: string;
  thumbnail: string;
  publishedAt: number;
  duration: number | null;
  format: 'mp4' | 'hls' | 'youtube';
  videoId?: string;
  channelId?: string;
  eventId: string | null;
  eventTitle: string | null;
  score: number;
}
export interface ClipsFeed {
  updatedAt: number;
  clips: Clip[];
  providers: { name: string; status: 'ok' | 'stale' | 'unavailable' }[];
}
