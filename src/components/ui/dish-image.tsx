"use client";

import * as React from "react";
import Image from "next/image";

export function DishImage({
  src,
  alt,
  fill = true,
  sizes = "(max-width: 640px) 100vw, 33vw",
  className,
  priority = false,
}: {
  src: string;
  alt: string;
  fill?: boolean;
  sizes?: string;
  className?: string;
  priority?: boolean;
}) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const activeSrc = failedSrc === src ? "/images/hero-feast.jpg" : src;
  const unoptimized = activeSrc.startsWith("/api/") || activeSrc.startsWith("data:");

  return (
    <Image
      src={activeSrc}
      alt={alt}
      fill={fill}
      sizes={sizes}
      priority={priority}
      unoptimized={unoptimized}
      onError={() => {
        if (activeSrc !== "/images/hero-feast.jpg") {
          setFailedSrc(src);
        }
      }}
      className={className}
    />
  );
}
