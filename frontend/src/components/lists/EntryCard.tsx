import { ArrowUpRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { ListItemMetadata } from "@/types/api";
import { ItemPreview, SteamReviews } from "@/pages/lists/list-details/ItemPreview";

type Metadata = Omit<ListItemMetadata, "last_parsed_at">;

function providerFor(url: string) {
  if (url.startsWith("https://modrinth.com/")) return "Modrinth";
  if (url.startsWith("https://www.feed-the-beast.com/")) return "FTB";
  return "CurseForge";
}

export function EntryCard({
  url,
  metadata: meta,
  byline,
  details,
  menu,
  children,
  besideFilters = false,
}: {
  url: string;
  metadata: Metadata | null;
  byline?: ReactNode;
  details?: ReactNode;
  menu?: ReactNode;
  children?: ReactNode;
  besideFilters?: boolean;
}) {
  const [isPreviewHover, setIsPreviewHover] = useState(false);
  const name = meta?.name || url;
  const isSteam = meta?.source_type === "steam";
  const percent = meta?.steam_reviews_percent;
  const tags = meta?.tags.filter((tag) => tag !== "Unknown") ?? [];
  const backgroundImage = meta?.background_img;
  const images = meta?.images ?? [];

  return (
    <article className="@container relative isolate min-w-0 overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-border">
      {backgroundImage ? (
        <div
          className={[
            "pointer-events-none absolute inset-0 z-0 transition-opacity duration-500",
            isPreviewHover ? "opacity-10" : "opacity-5",
          ].join(" ")}
        >
          <img src={backgroundImage} alt="" className="h-full w-full object-cover" />
        </div>
      ) : null}

      <div
        className={[
          "relative z-10 grid grid-cols-[min(32%,9rem)_minmax(0,1fr)] gap-y-4 pb-4 @xl:h-[400px] @xl:grid-rows-[auto_minmax(0,1fr)_auto] @xl:pb-0 transition-[grid-template-columns] duration-400",
          isPreviewHover && images.length > 1
            ? besideFilters
              ? "md:grid-cols-[clamp(280px,100%_-_16rem,710px)_1fr]"
              : "md:grid-cols-[710px_1fr]"
            : "md:grid-cols-[280px_1fr]",
        ].join(" ")}
      >
        <Link
          to={url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Открыть «${name}»`}
          className="block h-full min-h-40 overflow-hidden rounded-br-lg @xl:row-span-full @xl:rounded-none"
        >
          <ItemPreview name={name} images={images} isHover={isPreviewHover} onHoverChange={setIsPreviewHover} />
        </Link>

        <div className="flex min-w-0 items-start justify-between gap-1 px-4 pt-4 @xl:px-5 @xl:pt-5">
          <div className="min-w-0 space-y-1.5">
            <h2 className="text-base leading-snug font-semibold @xl:line-clamp-2 @xl:text-xl">
              <a href={url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                {name} <ArrowUpRight className="text-muted-foreground inline size-4" />
              </a>
            </h2>
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem]">
              {isSteam ? <span>Steam</span> : meta?.source_type === "modpack" && <span>{providerFor(url)}</span>}
              {byline}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem] font-medium">
              {isSteam && <SteamReviews percent={percent ?? null} />}
              {meta?.modpack_minecraft_version && <span>Minecraft {meta.modpack_minecraft_version}</span>}
              {meta?.modpack_downloads != null && (
                <span>Загрузок: {meta.modpack_downloads.toLocaleString("ru")}</span>
              )}
              {details}
            </div>
          </div>
          {menu}
        </div>

        <div className="col-span-full min-h-0 min-w-0 space-y-3 overflow-hidden px-4 @xl:col-span-1 @xl:px-5">
          {meta?.description && <p className="line-clamp-5 text-sm leading-6 wrap-anywhere">{meta.description}</p>}
          {tags.length > 0 && (
            <p className="text-muted-foreground line-clamp-2 text-[0.8125rem] wrap-anywhere">{tags.join(", ")}</p>
          )}
        </div>
        {children}
      </div>
    </article>
  );
}
