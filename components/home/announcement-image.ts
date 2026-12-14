import type { CSSProperties } from "react";
import type { AnnouncementDto } from "@/modules/admin/types";

/**
 * Inline size of an announcement image: the original fits whole under the
 * height; a fixed proportion crops to it and stays that proportion on narrow
 * cards, because the width shrinks with the card and the height follows.
 */
export function announcementImageStyle({
  imageAspect,
  imageHeight,
}: Pick<AnnouncementDto, "imageAspect" | "imageHeight">): CSSProperties {
  if (imageAspect === "original") return { maxHeight: imageHeight };
  const [width, height] = imageAspect.split(":").map(Number);
  return {
    aspectRatio: `${width} / ${height}`,
    maxHeight: imageHeight,
    objectFit: "cover",
    width: `min(100%, ${Math.round((imageHeight * width) / height)}px)`,
  };
}
