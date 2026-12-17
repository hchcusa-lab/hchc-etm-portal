import { cn } from "@/lib/utils";

type BrandLogoVariant = "mark" | "badge" | "hero";

interface BrandLogoProps {
  variant?: BrandLogoVariant;
  className?: string;
}

const variantStyles: Record<BrandLogoVariant, { frame: string; image: string }> = {
  mark: {
    frame: "h-10 w-10 rounded-lg",
    image: "object-cover object-[50%_22%]",
  },
  badge: {
    frame: "h-12 w-12 rounded-2xl",
    image: "object-cover object-[50%_22%]",
  },
  hero: {
    frame: "h-28 w-28 rounded-3xl p-2 shadow-xl sm:h-32 sm:w-32 md:h-36 md:w-36",
    image: "object-contain",
  },
};

export function BrandLogo({ variant = "mark", className }: BrandLogoProps) {
  const styles = variantStyles[variant];

  return (
    <div
      className={cn(
        "shrink-0 overflow-hidden border border-black/80 bg-black",
        styles.frame,
        className,
      )}
    >
      <img
        src={`${import.meta.env.BASE_URL}hchc-inc-logo.jpg`}
        alt="HCHC Inc."
        className={cn("h-full w-full", styles.image)}
      />
    </div>
  );
}