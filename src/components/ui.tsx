import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cn(...c: Array<string | false | null | undefined>) {
  return c.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-coral-deep text-white hover:bg-coral-600 shadow-sm",
  secondary: "bg-plum text-white hover:bg-plum-700",
  ghost: "bg-transparent text-plum hover:bg-plum-100 ring-1 ring-plum-100",
  danger: "bg-white text-red-700 ring-1 ring-red-200 hover:bg-red-50",
};
const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60";

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={cn(base, variants[variant], className)} {...props} />;
}

export function ButtonLink({ variant = "primary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cn(base, variants[variant], className)} {...props} />;
}

export function Field({
  label, name, error, hint, children,
}: { label: string; name: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-sm font-semibold text-plum">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-ink-muted">{hint}</p>}
      {error && <p id={`${name}-error`} role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "success" | "error" | "warn"; children: ReactNode }) {
  const tones = {
    info: "bg-plum-100 text-plum",
    success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    error: "bg-red-50 text-red-800 ring-red-200",
    warn: "bg-amber-50 text-amber-900 ring-amber-200",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-xl px-4 py-3 text-sm ring-1 ring-transparent", tones[tone])}>
      {children}
    </div>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: "good" | "warn" | "bad" | "neutral"; children: ReactNode }) {
  const tones = {
    good: "bg-emerald-50 text-emerald-800",
    warn: "bg-amber-50 text-amber-900",
    bad: "bg-red-50 text-red-800",
    neutral: "bg-plum-100 text-plum",
  };
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone])}>{children}</span>;
}

export function Progress({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}
      className="h-2.5 w-full overflow-hidden rounded-full bg-cream-200">
      <div className="h-full rounded-full bg-gradient-to-r from-coral to-apricot transition-all" style={{ width: `${percent}%` }} />
    </div>
  );
}

export function EmptyState({ emoji, title, children, action }: { emoji: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 py-10 text-center">
      <span aria-hidden className="text-4xl">{emoji}</span>
      <h3 className="text-lg font-bold text-plum">{title}</h3>
      {children && <div className="max-w-sm text-sm text-ink-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2 font-extrabold tracking-tight text-plum", className)}>
      <svg aria-hidden width="28" height="28" viewBox="0 0 32 32">
        <rect x="4" y="12" width="24" height="16" rx="4" fill="#F2675A" />
        <rect x="2" y="9" width="28" height="6" rx="3" fill="#4A1D4F" />
        <rect x="14.5" y="9" width="3" height="19" fill="#F79A57" />
        <path d="M16 9c-3-6-9-5-8-1 1 3 8 1 8 1zm0 0c3-6 9-5 8-1-1 3-8 1-8 1z" fill="#F79A57" />
      </svg>
      <span>Little<span className="text-coral-deep">Something</span></span>
    </Link>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-ink-muted">
      <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-coral border-t-transparent" />
      {label}
    </span>
  );
}
