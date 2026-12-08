"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { filmSource, posterOf, type PortfolioPiece } from "@/lib/supabase";
import FilmPlayer from "./FilmPlayer";

/**
 * The work itself.
 *
 * Film sits in a 16:9 frame and plays in place — Vimeo's own player, loaded
 * only once the reader asks for it, so the page does not carry an iframe it
 * may never need. Stills run down the page at full width and open into a
 * lightbox you can walk with the arrow keys.
 */
export default function PieceViewer({ piece }: { piece: PortfolioPiece }) {
  const film = filmSource(piece.vimeo_url);
  const poster = posterOf(piece);
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [rolling, setRolling] = useState<string | null>(null);

  // The tile image leads the gallery when it is not already in it, so the
  // frame the reader clicked is the first thing they see on arrival.
  const stills = piece.images.length
    ? piece.images
    : piece.image_url
      ? [{ url: piece.image_url, sort_order: 0 }]
      : [];
  // Videos in the gallery play where they sit; the lightbox walks the photos.
  const photos = stills.filter((s) => !filmSource(s.film));

  const step = useCallback(
    (by: number) => {
      setOpen((current) => {
        if (current === null) return current;
        return (current + by + photos.length) % photos.length;
      });
    },
    [photos.length],
  );

  useEffect(() => {
    if (open === null) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };

    document.addEventListener("keydown", onKey);
    // The lightbox is the page while it is up; nothing behind it should scroll.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, step]);

  return (
    <>
      {film && (
        <section className="piece__film">
          {playing ? (
            <FilmPlayer film={film} title={piece.title} className="piece__player" />
          ) : (
            <button
              type="button"
              className="piece__poster"
              onClick={() => setPlaying(true)}
              aria-label={`Play ${piece.title}`}
            >
              {poster && (
                <Image
                  src={poster}
                  alt=""
                  fill
                  sizes="(max-width: 900px) 100vw, 1100px"
                  style={{ objectFit: "cover" }}
                  priority
                />
              )}
              <span className="piece__play" aria-hidden="true" />
            </button>
          )}
        </section>
      )}

      {stills.length > 0 && !(film && stills.length === 1) && (
        <ul className="piece__plates">
          {stills.map((still, i) => {
            const own = filmSource(still.film);
            if (own) {
              return (
                <li className="piece__plate" key={still.url}>
                  <div className="piece__film">
                    {rolling === still.url ? (
                      <FilmPlayer film={own} title={still.caption || piece.title} className="piece__player" />
                    ) : (
                      <button
                        type="button"
                        className="piece__poster"
                        onClick={() => setRolling(still.url)}
                        aria-label={`Play ${still.caption || `${piece.title}, video ${i + 1}`}`}
                      >
                        <Image src={still.url} alt="" fill sizes="(max-width: 900px) 100vw, 1100px" style={{ objectFit: "cover" }} />
                        <span className="piece__play" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {still.caption && <p className="piece__caption">{still.caption}</p>}
                </li>
              );
            }
            const at = photos.indexOf(still);
            return (
            <li className="piece__plate" key={still.url}>
              <button
                type="button"
                className="piece__plate-btn"
                onClick={() => setOpen(at)}
                aria-label={`Open image ${at + 1} of ${photos.length}`}
              >
                <Image
                  src={still.url}
                  alt={still.caption || `${piece.title} — ${i + 1}`}
                  width={1600}
                  height={1200}
                  sizes="(max-width: 900px) 100vw, 1100px"
                  style={{ width: "100%", height: "auto" }}
                  priority={i === 0 && !film}
                />
              </button>
              {(still.caption || still.medium === "film") && (
                <p className="piece__caption">
                  {still.medium === "film" && <span className="piece__medium">Shot on film</span>}
                  {still.medium === "film" && still.caption ? " · " : ""}
                  {still.caption}
                </p>
              )}
            </li>
            );
          })}
        </ul>
      )}

      {/*
        Into <body>, past the arrival animation.

        .piece carries a transform for its entrance, and a transformed ancestor
        becomes the containing block for `position: fixed` — which pinned the
        lightbox to the top of the article rather than the viewport.
      */}
      {typeof document !== "undefined" &&
        open !== null &&
        photos[open] &&
        createPortal(
          <div
            className="lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={`${piece.title}, image ${open + 1} of ${photos.length}`}
            onClick={() => setOpen(null)}
          >
            <button
              type="button"
              className="lightbox__close"
              onClick={() => setOpen(null)}
              aria-label="Close"
            >
              ×
            </button>

            {photos.length > 1 && (
              <button
                type="button"
                className="lightbox__prev"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                aria-label="Previous image"
              >
                ‹
              </button>
            )}

            <figure
              className="lightbox__figure"
              onClick={(e) => e.stopPropagation()}
            >
              <Image
                src={photos[open].url}
                alt={photos[open].caption || `${piece.title} — ${open + 1}`}
                width={2000}
                height={1500}
                sizes="90vw"
                style={{
                  width: "auto",
                  height: "auto",
                  maxWidth: "90vw",
                  maxHeight: "82vh",
                }}
              />
              <figcaption className="lightbox__caption">
                {/* Captions are optional and arrive as "" from the CMS, so the
                  title has to cover the empty string as well as the absence. */}
                {photos[open].caption || piece.title}
                <span className="lightbox__count">
                  {open + 1} / {photos.length}
                </span>
              </figcaption>
            </figure>

            {photos.length > 1 && (
              <button
                type="button"
                className="lightbox__next"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
                aria-label="Next image"
              >
                ›
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
