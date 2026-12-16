import clsx from "clsx";

/** Logo Mizan : une balance stylisée (ميزان = « balance » en arabe). */
export function Logo({ light = false, size = 28 }: { light?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" className={light ? "fill-brand-500" : "fill-brand-600"} />
        <path d="M16 7v17M10 24h12M8 11h16" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <path d="M8 11l-3 7h6zM24 11l-3 7h6z" fill="none" stroke="#f5b544" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <span className={clsx("text-lg font-semibold tracking-tight", light ? "text-white" : "text-slate-900")}>
        Mizan<span className="text-accent-400"> ERP</span>
      </span>
    </span>
  );
}
