import { NESH_FILMS } from './film';

/**
 * Puts a video on Nesh Video's own hosting from this admin, the same way the
 * studio at gallery.neshvideo.com does. It rides on the studio sign-in, so the
 * browser has to be signed in there too.
 */

export class SignedOut extends Error {
  constructor() {
    super('Sign in to the video studio first.');
  }
}

async function studio<T>(path: string, init?: { method?: string; json?: unknown; body?: BodyInit }): Promise<T> {
  const res = await fetch(`${NESH_FILMS}/api/studio/films${path}`, {
    method: init?.method ?? 'GET',
    credentials: 'include',
    headers: init?.json === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init?.json === undefined ? init?.body : JSON.stringify(init.json),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) throw new SignedOut();
  if (!res.ok) throw Object.assign(new Error(data.error || 'The upload went wrong.'), { status: res.status });
  return data;
}

/** True when this browser is signed in to the studio. */
export const signedIn = () => studio('').then(() => true, () => false);

/** Cloudflare's ceiling for one request is 100 MB; larger files go in parts. */
const SINGLE = 80 * 1024 * 1024;
const PART = 32 * 1024 * 1024;

async function retry<T>(work: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await work();
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (n >= 3 || e instanceof SignedOut || (status && status < 500)) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** n));
    }
  }
}

async function send(id: string, kind: 'watch' | 'poster', body: Blob, progress: (sent: number) => void) {
  if (body.size <= SINGLE) {
    await retry(() => studio(`/${id}/file/${kind}`, { method: 'PUT', body }));
  } else {
    const { upload } = await retry(() => studio<{ upload: string }>(`/${id}/multipart/${kind}`, { method: 'POST' }));
    const parts: unknown[] = [];
    for (let n = 0; n * PART < body.size; n++) {
      parts.push(await retry(() => studio(`/${id}/multipart/${kind}/${upload}/${n + 1}`, { method: 'PUT', body: body.slice(n * PART, (n + 1) * PART) })));
      progress(Math.min(body.size, (n + 1) * PART));
    }
    await retry(() => studio(`/${id}/multipart/${kind}/${upload}`, { method: 'POST', json: { parts } }));
  }
  progress(body.size);
}

const VIDEO: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
const typeOf = (f: File) => f.type || VIDEO[f.name.split('.').pop()!.toLowerCase()] || '';

export const isVideo = (f: File) => /^video\//.test(f.type) || /\.(mp4|m4v|mov|webm)$/i.test(f.name);

/** Opens the video the way a visitor's browser would: if it won't play here, it won't play for them. */
function probe(src: string) {
  return new Promise<HTMLVideoElement>((ok, no) => {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    v.onloadeddata = () => (v.videoWidth ? ok(v) : no(new Error('No picture in this file.')));
    v.onerror = () => no(new Error("Browsers can't play this file. Export it as an H.264 MP4."));
    v.src = src;
  });
}

/** A still from a fifth of the way in, for the poster. */
async function still(v: HTMLVideoElement) {
  await new Promise<void>((ok) => {
    v.onseeked = () => ok();
    v.currentTime = Math.min(v.duration * 0.2, 20);
  });
  const k = Math.min(1, 1920 / v.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(v.videoWidth * k);
  canvas.height = Math.round(v.videoHeight * k);
  canvas.getContext('2d')!.drawImage(v, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't take a still."))), 'image/jpeg', 0.86));
}

/**
 * Uploads, makes a poster, files it under the right kind of work and
 * publishes it. Hands back the link to store on the piece.
 */
export async function hostVideo(file: File, title: string, category: string, progress: (step: string, share?: number) => void) {
  const local = URL.createObjectURL(file);
  try {
    progress('Checking the video…');
    const v = await probe(local);
    const mime = typeOf(file);
    if (!['video/mp4', 'video/quicktime', 'video/webm'].includes(mime)) throw new Error('The video has to be an MP4, MOV or WebM.');

    const { id } = await studio<{ id: string }>('', { method: 'POST', json: { title } });
    await send(id, 'watch', file, (sent) => progress('Uploading', sent / file.size));
    await studio(`/${id}/done/watch`, {
      method: 'POST', json: { bytes: file.size, mime, name: file.name, width: v.videoWidth, height: v.videoHeight, seconds: v.duration },
    });

    progress('Making the poster…');
    const jpg = await still(v);
    await send(id, 'poster', jpg, () => {});
    await studio(`/${id}/done/poster`, { method: 'POST', json: { bytes: jpg.size, mime: 'image/jpeg', name: 'poster.jpg' } });

    progress('Publishing…');
    const { slug } = await studio<{ slug: string }>(`/${id}`, { method: 'PATCH', json: { category, published: true } });
    return `${NESH_FILMS}/films/${slug}`;
  } finally {
    URL.revokeObjectURL(local);
  }
}
