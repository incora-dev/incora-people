/**
 * Shared avatar helpers. Plain TypeScript with no JSX, so tests, server code
 * and elements that cannot be an <Avatar> (the profile photo button) can use it.
 */
export type AvatarSize = "sm" | "md" | "lg";

export type AvatarStyleProps = {
  /** `sm` for lists, menus and tables, `md` for cards, `lg` for the profile header. Defaults to `md`. */
  size?: AvatarSize;
  /** Round instead of the default rounded square. */
  shape?: "circle";
  className?: string;
};

/** Rendered size in pixels, for image width/height attributes. Matches app/globals.css. */
export const AVATAR_PIXELS: Record<AvatarSize, number> = {
  sm: 33,
  md: 42,
  lg: 62,
};

/** Class names for the shared avatar styles. */
export function avatarClassName({
  size = "md",
  shape,
  className,
}: AvatarStyleProps = {}) {
  return [
    "avatar",
    `avatar-${size}`,
    shape === "circle" ? "avatar-circle" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

function firstLetter(word: string) {
  const char =
    Array.from(word.normalize("NFC")).find((c) => LETTER_OR_DIGIT.test(c)) ??
    "";
  const upper = char.toUpperCase();
  // Some letters expand when uppercased (ß → SS); keep a single character.
  return Array.from(upper).length === 1 ? upper : char;
}

/**
 * Up to two uppercase initials: the first letters of the first and the last
 * word. Accepts a full name or its parts (`initials(firstName, lastName)`).
 * Empty or missing parts are skipped; words without letters are ignored.
 */
export function initials(...parts: Array<string | null | undefined>) {
  const letters = parts
    .flatMap((part) => (part ?? "").split(/\s+/))
    .map(firstLetter)
    .filter(Boolean);
  if (letters.length === 0) return "";
  const picked =
    letters.length === 1 ? letters : [letters[0], letters[letters.length - 1]];
  return picked.join("");
}
