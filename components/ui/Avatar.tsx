import Image from "next/image";
import { UserRound } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import {
  AVATAR_PIXELS,
  avatarClassName,
  initials,
  type AvatarStyleProps,
} from "@/components/ui/avatar-styles";

export {
  avatarClassName,
  initials,
  type AvatarSize,
} from "@/components/ui/avatar-styles";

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
