'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CATEGORIES,
  filmSource,
  NESH_FILMS,
  type GalleryImage,
  type PortfolioCategory,
  type PortfolioPiece,
} from '@/lib/supabase';
import { hostVideo, isVideo, signedIn, SignedOut } from '@/lib/nesh-upload';

const EMPTY = {
  title: '',
  slug: '',
  description: '',
  category: 'directing' as PortfolioCategory,
  client: '',
  agency: '',
  vimeo_url: '',
  image_url: '',
  storage_path: '',
  coming_soon: false,
  sort_order: 0,
  featured: false,
};

const FILM_LABELS: Record<string, string> = { music: 'Music video', corporate: 'Corporate', events: 'Events & PR', other: 'Website' };
/** The kind of work a dropped video is filed under in the studio, from the section it is for. */
const filmKind = (c: PortfolioCategory) => (c === 'corporate' || c === 'events' ? c : 'other');
const titleOf = (f: File) => f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

const C = {
  ink: '#0c0a0a',
  panel: '#1a1818',
  rule: '#333',
  paper: '#f2ede3',
  dim: '#948b86',
  red: '#e3251b',
  gold: '#e9a733',
};

const label: React.CSSProperties = {
  display: 'block',
  color: C.dim,
  fontSize: '11px',
  fontWeight: 700,
  letterSpacing: '0.16em',
  textTransform: 'uppercase',
  marginBottom: '0.5rem',
};

const field: React.CSSProperties = {
  width: '100%',
  padding: '0.7rem',
  backgroundColor: C.ink,
  border: `1px solid ${C.rule}`,
  borderRadius: 4,
  color: C.paper,
  fontSize: 14,
  boxSizing: 'border-box',
};

const button = (primary = false): React.CSSProperties => ({
  padding: '0.7rem 1.4rem',
  backgroundColor: primary ? C.red : 'transparent',
  color: primary ? C.paper : C.dim,
  border: primary ? 'none' : `1px solid ${C.rule}`,
  borderRadius: 4,
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
});

export default function AdminDashboard() {
  const router = useRouter();
  const [pieces, setPieces] = useState<PortfolioPiece[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tab, setTab] = useState<PortfolioCategory>('directing');
  const [form, setForm] = useState(EMPTY);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  // Which gallery tiles are checked, for the bulk film/digital tagging below.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Videos hosted by Nesh Video, offered in place of pasting a Vimeo link.
  const [library, setLibrary] = useState<{ slug: string; title: string; artist: string; category: string }[]>([]);
  const loadLibrary = useCallback(() => {
    fetch(`${NESH_FILMS}/api/films?all`)
      .then((r) => r.json())
      .then((d) => setLibrary(Array.isArray(d.films) ? d.films : []), () => {});
  }, []);
  useEffect(loadLibrary, [loadLibrary]);
  // A dropped video's progress, and whether the studio still needs a sign-in in this browser.
  const [video, setVideo] = useState<{ step: string; share?: number } | null>(null);
  const [studioOut, setStudioOut] = useState(false);
  useEffect(() => {
    if (!showForm) return;
    const check = () => void signedIn().then((ok) => setStudioOut(!ok));
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [showForm]);

  /** Reads the catalogue. Deliberately free of state, so both the mount effect
   *  and the after-save refresh can use it without ordering surprises. */
  const loadPieces = useCallback(async (): Promise<PortfolioPiece[]> => {
    const response = await fetch('/api/admin/portfolio');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Failed to fetch');
    return Array.isArray(data) ? data : [];
  }, []);

  const fetchPieces = useCallback(async () => {
    try {
      setPieces(await loadPieces());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load portfolio pieces');
      setPieces([]);
    } finally {
      setLoading(false);
    }
  }, [loadPieces]);

  useEffect(() => {
    if (!document.cookie.includes('admin_token')) {
      router.push('/admin/login');
      return;
    }

    // A late response must not write into a dashboard that has moved on.
    let live = true;
    loadPieces()
      .then((list) => {
        if (live) setPieces(list);
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : 'Failed to load portfolio pieces');
      })
      .finally(() => {
        if (live) setLoading(false);
      });

    return () => {
      live = false;
    };
  }, [router, loadPieces]);

  /** Sends files to the bucket and hands back what was stored. */
  const upload = async (files: File[]) => {
    const body = new FormData();
    files.forEach((f) => body.append('file', f));
    const response = await fetch('/api/admin/portfolio/upload', { method: 'POST', body });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Upload failed');
    return data.files as { url: string; storage_path: string }[];
  };

  const onThumb = async (all: File[]) => {
    const files = all.filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    setBusy(true);
    setError('');
    try {
      const [up] = await upload([files[0]]);
      setForm((f) => ({ ...f, image_url: up.url, storage_path: up.storage_path }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  /** Stills go to the site's bucket; videos go to Nesh Video, one after another, each becoming a frame. */
  const onGallery = async (all: File[]) => {
    const files = all.filter((f) => f.type.startsWith('image/'));
    const videos = all.filter(isVideo);
    if (!files.length && !videos.length) return;
    setBusy(true);
    setError('');
    setNotice('');
    const add = (frames: GalleryImage[]) =>
      setGallery((g) => [...g, ...frames.map((f, i) => ({ ...f, sort_order: g.length + i }))]);
    try {
      if (files.length) add((await upload(files)).map((u) => ({ ...u, caption: '', sort_order: 0 })));
      for (const [n, file] of videos.entries()) {
        const name = form.title.trim() ? `${form.title.trim()} · ${titleOf(file)}` : titleOf(file);
        const of = videos.length > 1 ? `Video ${n + 1} of ${videos.length}: ` : '';
        const link = await hostVideo(file, name, filmKind(form.category), (step, share) => setVideo({ step: of + step, share }));
        add([{ url: (filmSource(link) as { poster: string }).poster, film: link, caption: '', sort_order: 0 }]);
      }
      if (videos.length) {
        loadLibrary();
        setNotice(`${videos.length === 1 ? 'The video is' : `All ${videos.length} videos are`} uploaded. Press ${editingId ? 'Update' : 'Create'} to put ${videos.length === 1 ? 'it' : 'them'} on the site.`);
      }
    } catch (err) {
      if (err instanceof SignedOut) setStudioOut(true);
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
      setVideo(null);
    }
  };

  /** Hosts a dropped video on Nesh Video and links it to the piece being edited. */
  const onVideo = async (files: File[], title: string, category: PortfolioCategory) => {
    const file = files.find(isVideo);
    if (!file) {
      setError('That isn’t a video. Drop an MP4, MOV or WebM.');
      return;
    }
    const name = title.trim() || titleOf(file);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const link = await hostVideo(file, name, filmKind(category), (step, share) => setVideo({ step, share }));
      setForm((f) => ({ ...f, title: f.title || name, vimeo_url: link }));
      loadLibrary();
      setNotice(`“${name}” is uploaded. Press ${editingId ? 'Update' : 'Create'} to put it on the site.`);
    } catch (err) {
      if (err instanceof SignedOut) setStudioOut(true);
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
      setVideo(null);
    }
  };

  const moveImage = (from: number, to: number) => {
    if (to < 0 || to >= gallery.length) return;
    const next = [...gallery];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setGallery(next.map((img, i) => ({ ...img, sort_order: i })));
  };

  const toggleSelected = (url: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });

  const tagSelected = (medium: GalleryImage['medium']) => {
    setGallery(gallery.map((img) => (selected.has(img.url) ? { ...img, medium } : img)));
    setSelected(new Set());
  };

  /** Which folder comes first: swaps this piece's place with its neighbour's. */
  const movePiece = async (piece: PortfolioPiece, by: -1 | 1) => {
    const list = pieces.filter((p) => p.category === piece.category);
    const at = list.findIndex((p) => p.id === piece.id);
    const other = list[at + by];
    if (!other) return;

    const put = (p: PortfolioPiece, sort_order: number) =>
      fetch(`/api/admin/portfolio/${p.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...p, sort_order }),
      });

    setBusy(true);
    setError('');
    try {
      await Promise.all([put(piece, other.sort_order), put(other, piece.sort_order)]);
      await fetchPieces();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');

    const url = editingId ? `/api/admin/portfolio/${editingId}` : '/api/admin/portfolio';

    try {
      const response = await fetch(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          images: gallery.map((img, i) => ({ ...img, sort_order: i })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Save failed');

      await fetchPieces();
      setNotice(`Saved “${form.title}”. Live within 60 seconds.`);
      handleCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save piece');
    } finally {
      setBusy(false);
    }
  };

  const handleEdit = (piece: PortfolioPiece) => {
    setEditingId(piece.id);
    setForm({
      title: piece.title,
      slug: piece.slug ?? '',
      description: piece.description ?? '',
      category: piece.category,
      client: piece.client ?? '',
      agency: piece.agency ?? '',
      vimeo_url: piece.vimeo_url ?? '',
      image_url: piece.image_url ?? '',
      storage_path: piece.storage_path ?? '',
      coming_soon: piece.coming_soon ?? false,
      sort_order: piece.sort_order ?? 0,
      featured: piece.featured ?? false,
    });
    setGallery(Array.isArray(piece.images) ? piece.images : []);
    setSelected(new Set());
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (piece: PortfolioPiece) => {
    if (!confirm(`Delete “${piece.title}” and its uploaded images?`)) return;
    try {
      const response = await fetch(`/api/admin/portfolio/${piece.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Delete failed');
      fetchPieces();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete piece');
    }
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingId(null);
    setForm({ ...EMPTY, category: tab });
    setGallery([]);
    setSelected(new Set());
  };

  const startNew = (title = '') => {
    setEditingId(null);
    setForm({ ...EMPTY, title, category: tab, sort_order: pieces.filter((p) => p.category === tab).length });
    setGallery([]);
    setSelected(new Set());
    setShowForm(true);
  };

  /** A video dropped anywhere on the dashboard starts a new piece in the open section. */
  const onPageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = Array.from(e.dataTransfer.files).find(isVideo);
    if (!file || showForm || busy) return;
    startNew(titleOf(file));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void onVideo([file], titleOf(file), tab);
  };

  const inTab = pieces.filter((p) => p.category === tab);

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={onPageDrop}
      style={{ minHeight: '100vh', backgroundColor: C.ink, color: C.paper, fontFamily: 'system-ui, sans-serif', padding: '2rem' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', paddingBottom: '1.5rem', borderBottom: `1px solid ${C.rule}` }}>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Portfolio Manager</h1>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button onClick={() => startNew()} style={button(true)}>+ Add Piece</button>
            <button
              onClick={() => {
                document.cookie = 'admin_token=; path=/; max-age=0';
                router.push('/admin/login');
              }}
              style={button()}
            >
              Logout
            </button>
          </div>
        </header>

        {/* Sections, so the CMS is divided the way the site is. */}
        <nav style={{ display: 'flex', gap: '0.5rem', marginBottom: '2rem', flexWrap: 'wrap' }}>
          {CATEGORIES.map((c, i) => {
            const count = pieces.filter((p) => p.category === c.value).length;
            const active = tab === c.value;
            return (
              <button
                key={c.value}
                onClick={() => setTab(c.value)}
                style={{
                  padding: '0.6rem 1.1rem',
                  backgroundColor: active ? C.panel : 'transparent',
                  color: active ? C.paper : C.dim,
                  border: `1px solid ${active ? C.red : C.rule}`,
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                }}
              >
                {String(i + 1).padStart(2, '0')} {c.label}
                <span style={{ color: C.dim, marginLeft: 8 }}>{count}</span>
              </button>
            );
          })}
        </nav>

        {error && (
          <div style={{ backgroundColor: 'rgba(227,37,27,0.1)', border: `1px solid ${C.red}`, color: C.red, padding: '1rem', borderRadius: 4, marginBottom: '1.5rem', fontSize: 14 }}>
            {error}
          </div>
        )}
        {notice && (
          <div style={{ backgroundColor: 'rgba(233,167,51,0.1)', border: `1px solid ${C.gold}`, color: C.gold, padding: '1rem', borderRadius: 4, marginBottom: '1.5rem', fontSize: 14 }}>
            {notice}
          </div>
        )}

        {showForm && (
          <div style={{ backgroundColor: C.panel, border: `1px solid ${C.rule}`, borderRadius: 8, padding: '1.75rem', marginBottom: '2rem' }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 1.5rem' }}>
              {editingId ? 'Edit Piece' : 'Add New Piece'}
            </h2>

            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1.25rem', marginBottom: '1.25rem' }}>
                <div>
                  <label style={label}>Title</label>
                  <input style={field} value={form.title} required
                    onChange={(e) => setForm({ ...form, title: e.target.value })} />
                </div>
                <div>
                  <label style={label}>Category</label>
                  <select style={field} value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as PortfolioCategory })}>
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1.25rem', marginBottom: '1.25rem' }}>
                <div>
                  <label style={label}>Client</label>
                  <input style={field} value={form.client} placeholder="Nike"
                    onChange={(e) => setForm({ ...form, client: e.target.value })} />
                </div>
                <div>
                  <label style={label}>Agency</label>
                  <input style={field} value={form.agency} placeholder="Wieden + Kennedy"
                    onChange={(e) => setForm({ ...form, agency: e.target.value })} />
                </div>
                <div>
                  <label style={label}>Order</label>
                  <input style={field} type="number" value={form.sort_order}
                    onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} />
                </div>
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <label style={label}>Description</label>
                <textarea style={{ ...field, minHeight: 90, fontFamily: 'system-ui' }} value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>

              <div style={{ marginBottom: '1.25rem', padding: '1.1rem', border: `1px solid ${C.rule}`, borderRadius: 6 }}>
                <label style={label}>Film</label>
                {video ? (
                  <Progress video={video} />
) : studioOut ? (
                  <div style={{ padding: '1.4rem', border: `2px dashed ${C.rule}`, borderRadius: 6, textAlign: 'center', fontSize: 13, color: C.dim }}>
                    To drop videos here, sign in to your video studio once in this browser.{' '}
                    <a href={`${NESH_FILMS}/studio`} target="_blank" rel="noreferrer" style={{ color: C.gold }}>Open the studio</a>
                    , sign in, then come back to this tab.
                  </div>
                ) : (
                  <Drop accept="video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm" disabled={busy}
                    onFiles={(files) => onVideo(files, form.title, form.category)}>
                    <b style={{ color: C.paper }}>{filmSource(form.vimeo_url) ? 'Drop a new video to replace this one' : 'Drop the video here'}</b>
                    <br />or click to choose a file. MP4, MOV or WebM; an H.264 MP4 plays everywhere.
                  </Drop>
                )}
                {form.vimeo_url && filmSource(form.vimeo_url)?.kind === 'nesh' && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={(filmSource(form.vimeo_url) as { poster: string }).poster} alt=""
                    style={{ display: 'block', height: 90, marginTop: '0.75rem', borderRadius: 4, border: `1px solid ${C.rule}` }} />
                )}
                <details style={{ marginTop: '0.75rem' }}>
                  <summary style={{ color: C.dim, fontSize: 12, cursor: 'pointer' }}>Or use a video you already uploaded, or a Vimeo link</summary>
                  <select style={{ ...field, margin: '0.6rem 0 0.5rem' }}
                    value={filmSource(form.vimeo_url)?.kind === 'nesh' ? (filmSource(form.vimeo_url) as { slug: string }).slug : ''}
                    onChange={(e) => setForm({ ...form, vimeo_url: e.target.value ? `${NESH_FILMS}/films/${e.target.value}` : '' })}>
                    <option value="">{library.length ? 'Choose a video you have uploaded…' : 'No hosted videos yet'}</option>
                    {library.map((f) => (
                      <option key={f.slug} value={f.slug}>{[f.artist, f.title].filter(Boolean).join(' — ')} · {FILM_LABELS[f.category] ?? 'Video'}</option>
                    ))}
                  </select>
                  <input style={field} value={form.vimeo_url} placeholder="…or paste a link: gallery.neshvideo.com/films/… or vimeo.com/…"
                    onChange={(e) => setForm({ ...form, vimeo_url: e.target.value })} />
                </details>
                <p style={{ color: C.dim, fontSize: 12, margin: '0.5rem 0 0' }}>
                  With no thumbnail below, the video&apos;s poster frame is used as the tile.
                </p>
              </div>

              {/* ---- thumbnail ---- */}
              <div style={{ marginBottom: '1.25rem', padding: '1.1rem', border: `1px solid ${C.rule}`, borderRadius: 6 }}>
                <label style={label}>Thumbnail — the tile on the section page</label>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
                  {form.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={form.image_url} alt="" style={{ width: 110, height: 110, objectFit: 'cover', borderRadius: 4, border: `1px solid ${C.rule}` }} />
                  )}
                  <div style={{ flex: 1, display: 'grid', gap: '0.6rem' }}>
                    <Drop accept="image/*" disabled={busy} onFiles={onThumb}>
                      <b style={{ color: C.paper }}>Drop an image</b> or click to choose
                    </Drop>
                    <input style={field} value={form.image_url} placeholder="…or paste an image URL"
                      onChange={(e) => setForm({ ...form, image_url: e.target.value, storage_path: '' })} />
                  </div>
                </div>
              </div>

              {/* ---- gallery ---- */}
              <div style={{ marginBottom: '1.5rem', padding: '1.1rem', border: `1px solid ${C.rule}`, borderRadius: 6 }}>
                <label style={label}>Gallery — stills and videos people scroll through ({gallery.length})</label>
                <div style={{ marginBottom: gallery.length ? '1rem' : 0 }}>
                  {video && !studioOut ? (
                    <Progress video={video} />
                  ) : (
                    <Drop accept="image/*,video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm" multiple disabled={busy} onFiles={onGallery}>
                      <b style={{ color: C.paper }}>Drop stills or videos here</b>, as many as you like, or click to choose.
                      <br />For a campaign with several films, drop them all at once.
                    </Drop>
                  )}
                </div>

                {gallery.length > 0 && (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
                      <span style={{ color: C.dim, fontSize: 12 }}>
                        {selected.size ? `${selected.size} selected` : 'Select stills to tag what they were shot on'}
                      </span>
                      {selected.size > 0 && (
                        <>
                          <button type="button" onClick={() => tagSelected('film')}
                            style={{ ...button(), padding: '0.3rem 0.7rem', fontSize: 11, color: C.gold, borderColor: C.gold }}>
                            Mark as Film
                          </button>
                          <button type="button" onClick={() => tagSelected('digital')}
                            style={{ ...button(), padding: '0.3rem 0.7rem', fontSize: 11 }}>
                            Mark as Digital
                          </button>
                          <button type="button" onClick={() => tagSelected(undefined)}
                            style={{ ...button(), padding: '0.3rem 0.7rem', fontSize: 11, color: C.dim }}>
                            Clear tag
                          </button>
                          <button type="button" onClick={() => setSelected(new Set())}
                            style={{ ...button(), padding: '0.3rem 0.7rem', fontSize: 11, color: C.dim }}>
                            Deselect all
                          </button>
                        </>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '0.75rem' }}>
                      {gallery.map((img, i) => (
                        <div key={img.url} style={{ border: `1px solid ${selected.has(img.url) ? C.gold : C.rule}`, borderRadius: 4, padding: '0.5rem' }}>
                          <label style={{ position: 'relative', display: 'block', cursor: 'pointer' }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={img.url} alt="" style={{ width: '100%', height: 90, objectFit: 'cover', borderRadius: 2, display: 'block' }} />
                            <input type="checkbox" checked={selected.has(img.url)} onChange={() => toggleSelected(img.url)}
                              style={{ position: 'absolute', top: 6, right: 6, width: 16, height: 16 }} />
                            <span style={{ position: 'absolute', bottom: 4, left: 4, display: 'flex', gap: 4 }}>
                              {img.film && <Tag color={C.gold}>▶ Video</Tag>}
                              {img.medium && <Tag color={img.medium === 'film' ? C.gold : C.dim}>{img.medium === 'film' ? 'Film' : 'Digital'}</Tag>}
                            </span>
                          </label>
                          <input
                            style={{ ...field, padding: '0.35rem', fontSize: 12, margin: '0.5rem 0' }}
                            value={img.caption ?? ''}
                            placeholder="Caption"
                            onChange={(e) =>
                              setGallery(gallery.map((g, n) => (n === i ? { ...g, caption: e.target.value } : g)))
                            }
                          />
                          <div style={{ display: 'flex', gap: '0.25rem' }}>
                            <button type="button" onClick={() => moveImage(i, i - 1)} style={{ ...button(), flex: 1, padding: '0.3rem', fontSize: 11 }}>←</button>
                            <button type="button" onClick={() => moveImage(i, i + 1)} style={{ ...button(), flex: 1, padding: '0.3rem', fontSize: 11 }}>→</button>
                            <button type="button" onClick={() => setGallery(gallery.filter((_, n) => n !== i))}
                              style={{ ...button(), flex: 1, padding: '0.3rem', fontSize: 11, color: C.red, borderColor: C.red }}>×</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.9rem', color: C.dim, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.coming_soon}
                  onChange={(e) => setForm({ ...form, coming_soon: e.target.checked })} />
                Coming soon — show the title but do not open it
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.5rem', color: C.dim, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })} />
                Feature this piece — a bigger tile on the section page
              </label>

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button type="submit" disabled={busy} style={{ ...button(true), opacity: busy ? 0.6 : 1 }}>
                  {busy ? 'Working…' : editingId ? 'Update' : 'Create'}
                </button>
                <button type="button" onClick={handleCancel} style={button()}>Cancel</button>
              </div>
            </form>
          </div>
        )}

        {loading ? (
          <p style={{ textAlign: 'center', color: C.dim }}>Loading…</p>
        ) : inTab.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: C.dim, backgroundColor: C.panel, border: `1px solid ${C.rule}`, borderRadius: 8 }}>
            Nothing in {CATEGORIES.find((c) => c.value === tab)?.label} yet. Drop a video anywhere on this page to add one.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1.25rem' }}>
            {inTab.map((piece, i) => (
              <div key={piece.id} style={{ backgroundColor: C.panel, border: `1px solid ${piece.featured ? C.gold : C.rule}`, borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ position: 'relative', height: 160, backgroundColor: C.ink }}>
                  {piece.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={piece.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  )}
                  <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6 }}>
                    {piece.featured && <Tag color={C.gold}>★ Featured</Tag>}
                    {piece.vimeo_url && <Tag color={C.gold}>Film</Tag>}
                    {piece.images?.length > 0 && <Tag color={C.dim}>{piece.images.length} stills</Tag>}
                    {piece.coming_soon && <Tag color={C.red}>Soon</Tag>}
                  </div>
                  <div style={{ position: 'absolute', top: 8, left: 8, display: 'flex', gap: 4 }}>
                    <button onClick={() => movePiece(piece, -1)} disabled={busy || i === 0}
                      style={{ ...button(), padding: '0.2rem 0.5rem', fontSize: 12, opacity: i === 0 ? 0.3 : 1 }} aria-label="Move earlier">↑</button>
                    <button onClick={() => movePiece(piece, 1)} disabled={busy || i === inTab.length - 1}
                      style={{ ...button(), padding: '0.2rem 0.5rem', fontSize: 12, opacity: i === inTab.length - 1 ? 0.3 : 1 }} aria-label="Move later">↓</button>
                  </div>
                </div>
                <div style={{ padding: '1rem' }}>
                  <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 0.35rem', color: C.paper }}>{piece.title}</h3>
                  <p style={{ fontSize: 12, color: C.dim, margin: '0 0 0.9rem' }}>
                    {[piece.client, piece.agency].filter(Boolean).join(' · ') || '—'}
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button onClick={() => handleEdit(piece)} style={{ ...button(), flex: 1, color: C.red, borderColor: C.red, fontSize: 12 }}>Edit</button>
                    <button onClick={() => handleDelete(piece)} style={{ ...button(), flex: 1, fontSize: 12 }}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** How far a video upload has got. */
function Progress({ video }: { video: { step: string; share?: number } }) {
  return (
    <div style={{ padding: '1.4rem', border: `2px dashed ${C.gold}`, borderRadius: 6, textAlign: 'center', fontSize: 13, color: C.gold }}>
      {video.step}{video.share !== undefined && ` ${Math.floor(video.share * 100)}%`}
      <div style={{ height: 4, marginTop: '0.8rem', backgroundColor: C.rule, borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${(video.share ?? 0) * 100}%`, backgroundColor: C.gold, transition: 'width 0.3s' }} />
      </div>
      <p style={{ color: C.dim, margin: '0.6rem 0 0', fontSize: 12 }}>Keep this tab open until it finishes.</p>
    </div>
  );
}

/** A box to drop files on, which also opens the file picker when clicked. */
function Drop({ accept, multiple, disabled, onFiles, children }: {
  accept: string; multiple?: boolean; disabled?: boolean; onFiles: (files: File[]) => void; children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        if (!disabled) onFiles(Array.from(e.dataTransfer.files));
      }}
      style={{
        display: 'block',
        padding: '1.4rem',
        border: `2px dashed ${over ? C.gold : C.rule}`,
        borderRadius: 6,
        backgroundColor: over ? 'rgba(233,167,51,0.08)' : C.ink,
        color: C.dim,
        fontSize: 13,
        lineHeight: 1.6,
        textAlign: 'center',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {children}
      <input type="file" hidden accept={accept} multiple={multiple} disabled={disabled}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) onFiles(files);
        }} />
    </label>
  );
}

function Tag({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span style={{
      padding: '2px 7px',
      borderRadius: 3,
      backgroundColor: 'rgba(12,10,10,0.82)',
      color,
      fontSize: 10,
      fontWeight: 700,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
    }}>
      {children}
    </span>
  );
}
