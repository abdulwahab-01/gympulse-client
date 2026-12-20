import Link from "next/link";

export function BrandLogo({
  size = "md",
  href = "/",
}: {
  size?: "sm" | "md" | "lg";
  href?: string;
}) {
  const iconSize = size === "sm" ? 26 : size === "lg" ? 40 : 32;
  const textSize =
    size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg";

  return (
    <Link href={href} className="inline-flex items-center gap-2.5 group">
      <div className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 group-hover:bg-emerald-500/25 transition-colors">
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect x="3" y="10" width="3.5" height="16" rx="1.5" fill="#10B981" />
          <rect x="7.5" y="12.5" width="3" height="11" rx="1" fill="#34D399" />
          <path
            d="M10.5 18H14L16 12L19.5 24L22 16L23.5 18H25.5"
            stroke="#10B981"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="25.5" y="12.5" width="3" height="11" rx="1" fill="#34D399" />
          <rect x="29.5" y="10" width="3.5" height="16" rx="1.5" fill="#10B981" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span className={`font-extrabold tracking-tight ${textSize}`}>
          Gym<span className="text-emerald-500">Pulse</span>
        </span>
        <span className="text-[10px] uppercase tracking-widest text-muted-foreground mt-0.5">
          Gym & Club OS
        </span>
      </div>
    </Link>
  );
}
