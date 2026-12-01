import type { PortfolioPiece } from './supabase';

/**
 * Nesh Video's own video hosting, where films live instead of Vimeo. Set
 * NEXT_PUBLIC_NESH_FILMS_URL to try the site against a local copy of it.
 */
export const NESH_FILMS = (process.env.NEXT_PUBLIC_NESH_FILMS_URL ?? 'https://gallery.neshvideo.com').replace(/\/+$/, '');

/** Where a piece's film plays from: Vimeo's player, or a file Nesh Video hosts. */
export type FilmSource =
  | { kind: 'vimeo'; id: string }
  | { kind: 'nesh'; slug: string; src: string; poster: string };

/**
 * Reads the film link stored on a piece. A Vimeo link plays in Vimeo's player;
 * a link to gallery.neshvideo.com/films/<name> plays the hosted file directly.
 */
export function filmSource(url: string | null | undefined): FilmSource | null {
  const id = vimeoId(url);
  if (id) return { kind: 'vimeo', id };
  const match = url?.trim().match(/\/films\/([a-z0-9-]+)\/?$/i);
  if (!match || !(url!.trim().startsWith(`${NESH_FILMS}/`) || /^https:\/\/gallery\.neshvideo\.com\//i.test(url!.trim()))) return null;
  const base = `${NESH_FILMS}/api/films/${match[1]}`;
  return { kind: 'nesh', slug: match[1], src: `${base}/watch`, poster: `${base}/poster` };
}

/** The tile picture: the uploaded thumbnail, else the hosted film's poster frame, else the gallery's first frame. */
export function posterOf(piece: Pick<PortfolioPiece, 'image_url' | 'vimeo_url'> & { images?: PortfolioPiece['images'] }): string | null {
  if (piece.image_url) return piece.image_url;
  const film = filmSource(piece.vimeo_url);
  return film?.kind === 'nesh' ? film.poster : (piece.images?.[0]?.url ?? null);
}

/** Pulls the numeric id out of any of Vimeo's URL shapes. */
export function vimeoId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/(?:vimeo\.com\/|video\/)(\d{6,})/);
  return match ? match[1] : null;
}
