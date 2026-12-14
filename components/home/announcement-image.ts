import type { CSSProperties } from "react";
import type { AnnouncementDto } from "@/modules/admin/types";

/** Inline size of an announcement image: a fixed proportion crops to it, the original fits whole. */
export function announcementImageStyle({
  imageAspect,
  imageHeight,
}: Pick<AnnouncementDto, "imageAspect" | "imageHeight">): CSSProperties {
  if (imageAspect === "original") return { maxHeight: imageHeight };
  return {
    aspectRatio: imageAspect.replace(":", " / "),
    height: imageHeight,
    maxHeight: imageHeight,
    maxWidth: "100%",
    objectFit: "cover",
    width: "auto",
  };
}
