import Image from "next/image";
import { UserRound } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/**
 * Avatar helpers for elements that cannot be an <Avatar> (the profile photo
 * button).
 */
export type AvatarSize = "sm" | "md" | "lg" | "xl";

export type AvatarStyleProps = {
  /** `sm` for lists, menus and tables, `md` for cards, `lg` for the home greeting, `xl` for the profile header. Defaults to `md`. */
  size?: AvatarSize;
  /** Round instead of the default rounded square. */
  shape?: "circle";
  className?: string;
};

/** Rendered size in pixels, for image width/height attributes. Matches Avatar.css. */
export const AVATAR_PIXELS: Record<AvatarSize, number> = {
  sm: 33,
  md: 40,
  lg: 62,
  xl: 148,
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

export type AvatarProps = Omit<ComponentProps<"span">, "children"> &
  AvatarStyleProps & {
    /** Full name. Use it or `firstName`/`lastName` for the initials. */
    name?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    /** Photo URL. Without it the avatar shows the initials. */
    src?: string | null;
    /** Alternative text for the photo. Empty by default: the name is usually next to it. */
    alt?: string;
    /** Shown when there are no initials (no name). Defaults to a person icon. */
    fallback?: ReactNode;
  };

/** Person photo, or initials on the soft yellow tile when there is no photo. */
export function Avatar({
  name,
  firstName,
  lastName,
  src,
  alt = "",
  fallback,
  size = "md",
  shape,
  className,
  ...props
}: AvatarProps) {
  const pixels = AVATAR_PIXELS[size];
  return (
    <span {...props} className={avatarClassName({ size, shape, className })}>
      {src ? (
        <Image src={src} alt={alt} width={pixels} height={pixels} unoptimized />
      ) : (
        initials(name, firstName, lastName) ||
        (fallback ?? (
          <UserRound size={Math.round(pixels * 0.45)} aria-hidden="true" />
        ))
      )}
    </span>
  );
}
