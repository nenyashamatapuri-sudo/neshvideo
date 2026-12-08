import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type PortfolioCategory = 'directing' | 'photography' | 'videography' | 'corporate' | 'events' | 'production';

export const CATEGORIES: { value: PortfolioCategory; label: string }[] = [
  { value: 'directing', label: 'Directing' },
  { value: 'photography', label: 'Photography' },
  { value: 'videography', label: 'Videography' },
  { value: 'corporate', label: 'Corporate' },
  { value: 'events', label: 'Events & PR' },
  { value: 'production', label: 'Production' },
];

/**
 * One frame in a piece's gallery: a still, or a video hosted by Nesh Video, so
 * a campaign of several films can live in one piece. Ordered by `sort_order`.
 */
export type Medium = 'film' | 'digital';

export interface GalleryImage {
  /** The still, or the video's poster frame. */
  url: string;
  /** A gallery.neshvideo.com/films/… link when this frame is a video. */
  film?: string;
  /** Stored so the CMS can delete the object when the image is removed. */
  storage_path?: string;
  caption?: string;
  /** What it was shot on, when that's worth saying. Set by bulk-selecting stills in the CMS. */
  medium?: Medium;
  sort_order: number;
}

export interface PortfolioPiece {
  id: string;
  /** URL segment under /work/<category>/. Unique within a category. */
  slug: string;
  title: string;
  description: string | null;
  category: PortfolioCategory;
  /** Who the work was for. */
  client: string | null;
  /** The agency it came through, when it came through one. */
  agency: string | null;
  vimeo_url: string | null;
  /** The tile image, on the section page and in the binder. */
  image_url: string | null;
  storage_path: string | null;
  /** Extra stills shown in the piece's lightbox gallery. */
  images: GalleryImage[];
  /** Announced but not yet published — renders as a dead tile. */
  coming_soon: boolean;
  /** Ascending, so the gallery order is the director's, not the database's. */
  sort_order: number;
  /** Given a bigger tile on the section page, instead of the usual rhythm. */
  featured: boolean;
  created_at: string;
  updated_at: string;
}

export { filmSource, NESH_FILMS, posterOf, vimeoId, type FilmSource } from './film';
