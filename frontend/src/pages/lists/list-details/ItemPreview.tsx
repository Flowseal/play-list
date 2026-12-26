import { Badge } from "@/components/ui/badge";
import { useEffect, useState } from "react";
import "./item-preview.css";

function reviewStyle(percent: number | null) {
  if (percent === null) return "border-border bg-muted text-muted-foreground";
  if (percent <= 39) return "border-red-500/40 bg-red-600/85 text-red-50";
  if (percent <= 69) return "border-orange-500/40 bg-orange-500/85 text-orange-50";
  if (percent <= 79) return "border-lime-400/40 bg-lime-300/80 text-lime-950";
  if (percent <= 94) return "border-emerald-500/40 bg-emerald-600/85 text-emerald-50";
  return "border-0 bg-linear-to-r from-emerald-300 via-emerald-400 to-green-500 text-emerald-950 shadow-md shadow-emerald-900/20";
}

export function SteamReviews({ percent }: { percent: number | null }) {
  return <Badge className={reviewStyle(percent)}>Отзывы: {percent === null ? "—" : `${percent}%`}</Badge>;
}

export function ItemPreview({ images, name, url }: { images: string[]; name: string; url: string }) {
  const [slide, setSlide] = useState(0);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const frames = [...new Set(images.filter((src) => src && !failed.includes(src)))];
  const expanded = slide > 0 && frames.length > 1;
  const current = slide < frames.length ? slide : 1;
  const requested = expanded ? frames[current] : undefined;
  // Request one screenshot at a time and keep the last one visible until the next is ready.
  const visible = requested && (loaded.includes(requested) ? requested : loaded.at(-1));

  useEffect(() => {
    if (!expanded || requested !== visible || frames.length <= 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setSlide(current + 1 < frames.length ? current + 1 : 1), 1400);
    return () => window.clearTimeout(timer);
  }, [expanded, current, requested, visible, frames.length]);

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={`Открыть «${name}»`}
      data-previewing={expanded}
      className="item-preview relative flex items-center justify-center overflow-hidden bg-muted text-muted-foreground focus-visible:-outline-offset-4"
      onMouseEnter={() => {
        if (frames.length > 1 && window.matchMedia("(hover: hover)").matches) setSlide(1);
      }}
      onMouseLeave={() => setSlide(0)}
    >
      {!frames.length && (
        <span className="text-2xl font-semibold" aria-hidden>
          {name.slice(0, 2).toUpperCase()}
        </span>
      )}
      {frames.map((src, index) => {
        if (index !== 0 && src !== requested && !loaded.includes(src)) return null;
        return (
          <img
            key={src}
            src={src}
            loading={index === 0 ? "lazy" : "eager"}
            decoding="async"
            alt=""
            className="absolute inset-0 size-full object-cover motion-safe:transition-opacity motion-safe:duration-500"
            style={{ opacity: index === 0 || src === visible ? 1 : 0 }}
            onLoad={() => {
              if (index > 0) setLoaded((prev) => [...prev, src]);
            }}
            onError={() => {
              setFailed((prev) => [...prev, src]);
              setSlide(expanded ? 1 : 0);
            }}
          />
        );
      })}
    </a>
  );
}
