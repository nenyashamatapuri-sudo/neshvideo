import type { FilmSource } from "@/lib/supabase";

/**
 * The film, playing. Vimeo films use Vimeo's own player; films hosted by Nesh
 * Video play straight from the file, in the browser's player.
 */
export default function FilmPlayer({ film, title, className }: { film: FilmSource; title: string; className: string }) {
  if (film.kind === "vimeo") {
    return (
      <iframe
        className={className}
        src={`https://player.vimeo.com/video/${film.id}?autoplay=1&title=0&byline=0&portrait=0`}
        title={title}
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
      />
    );
  }
  return (
    <video
      className={`${className} ${className}--file`}
      src={film.src}
      poster={film.poster}
      title={title}
      controls
      autoPlay
      playsInline
      preload="metadata"
    />
  );
}
