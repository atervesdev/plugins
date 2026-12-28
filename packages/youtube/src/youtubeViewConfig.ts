import type { DropdownOption } from "@aterves/plugin-sdk";

export type YoutubeFilter = "all" | "folder" | "video";
export type YoutubeSortBy = "name" | "modified" | "size";
export type YoutubeViewMode = "extra-large" | "large" | "medium" | "small" | "list" | "details";

export const FILTER_OPTIONS: DropdownOption<YoutubeFilter>[] = [
  { value: "all", label: "All" },
  { value: "folder", label: "Playlists" },
  { value: "video", label: "Videos" },
];

export const SORT_OPTIONS: DropdownOption<YoutubeSortBy>[] = [
  { value: "modified", label: "Date Added" },
  { value: "name", label: "Title" },
  { value: "size", label: "Playlist Size" },
];

export const VIEW_OPTIONS: DropdownOption<YoutubeViewMode>[] = [
  { value: "extra-large", label: "Extra Large" },
  { value: "large", label: "Large" },
  { value: "medium", label: "Medium" },
  { value: "small", label: "Small" },
  { value: "list", label: "List" },
  { value: "details", label: "Details" },
];

export function pauseOtherEmbeds(active: HTMLIFrameElement) {
  document
    .querySelectorAll<HTMLIFrameElement>(
      'iframe[src*="youtube-nocookie.com/embed/"]'
    )
    .forEach((frame) => {
      if (frame !== active) {
        frame.contentWindow?.postMessage(
          JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
          "*"
        );
      }
    });
}

export function getGridClass(viewMode: YoutubeViewMode): string {
  switch (viewMode) {
    case "extra-large":
      return "grid-cols-1 lg:grid-cols-2";
    case "large":
      return "grid-cols-1 md:grid-cols-2 xl:grid-cols-2";
    case "small":
      return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4";
    case "medium":
    default:
      return "grid-cols-1 md:grid-cols-2 xl:grid-cols-3";
  }
}
