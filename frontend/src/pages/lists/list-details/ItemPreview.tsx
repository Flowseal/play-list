import { Badge } from "@/components/ui/badge";
import { useEffect, useState } from "react";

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

export function ItemPreview({
  name,
  images,
  isHover,
  onHoverChange,
}: {
  name: string;
  images: string[];
  isHover: boolean;
  onHoverChange: (nextValue: boolean) => void;
}) {
  const [activeSlide, setActiveSlide] = useState(0);

  const handleHover = (hovered: boolean) => {
    onHoverChange(hovered);
    setActiveSlide(hovered && images.length > 1 ? 1 : 0);
  };

  useEffect(() => {
    if (!isHover || images.length <= 1) return;
    let nextIndex = 1;

    const intervalId = window.setInterval(() => {
      nextIndex = nextIndex + 1 >= images.length ? 1 : nextIndex + 1;
      setActiveSlide(nextIndex);
    }, 1400);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [images, isHover]);

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      onMouseEnter={() => handleHover(true)}
      onMouseLeave={() => handleHover(false)}
    >
      {images.length > 0 ? (
        images.map((image, index) => (
          <img
            key={`${image}-${index}`}
            src={image}
            alt=""
            className={[
              "absolute inset-0 h-full w-full object-cover transition-opacity duration-500",
              index === activeSlide ? "opacity-100" : "opacity-0",
            ].join(" ")}
          />
        ))
      ) : (
        <span
          className="flex h-full items-center justify-center bg-muted text-2xl font-semibold text-muted-foreground"
          aria-hidden
        >
          {name.slice(0, 2).toUpperCase()}
        </span>
      )}
    </div>
  );
}
