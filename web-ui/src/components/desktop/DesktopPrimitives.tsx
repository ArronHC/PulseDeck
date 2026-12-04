import React from "react";
import { ChevronDown, ChevronRight, Search, X } from "lucide-react";

/**
 * Motty-inspired shared desktop UI primitives.
 * Used across Overview, Servers/Monitor, Subscriptions, Uptime, and Settings
 * to maintain a unified native-app look and feel.
 */

export function DesktopToolbar({
  left,
  right,
  className = "",
}: {
  left?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--mt-border)] px-4 py-2.5 ${className}`}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{left}</div>
      {right && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{right}</div>}
    </div>
  );
}

export function DesktopSearchInput({
  value,
  onChange,
  placeholder,
  inputRef,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  return (
    <div
      className={`relative flex h-8 items-center rounded-[7px] border border-[var(--mt-border)] bg-[var(--mt-card)] px-2.5 transition-colors focus-within:border-[var(--mt-border-strong)] ${className}`}
    >
      <Search className="mr-2 h-3.5 w-3.5 shrink-0 text-[var(--mt-subtle)]" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--mt-ink)] placeholder:text-[var(--mt-subtle)] focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="ml-1 rounded p-0.5 text-[var(--mt-subtle)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
          aria-label="Clear search"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

export function DesktopButton({
  children,
  variant = "default",
  size = "sm",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost" | "danger";
  size?: "xs" | "sm";
}) {
  const sizeCls =
    size === "xs"
      ? "h-7 px-2 text-[12px] gap-1.5 rounded-[6px]"
      : "h-8 px-2.5 text-[12.5px] gap-1.5 rounded-[7px]";

  const variantCls =
    variant === "primary"
      ? "bg-[var(--mt-primary-bg)] text-[var(--mt-primary-fg)] hover:opacity-90 border border-transparent font-medium"
      : variant === "danger"
        ? "border border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/18 dark:text-rose-400"
        : variant === "ghost"
          ? "border border-transparent bg-transparent text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
          : "border border-[var(--mt-border)] bg-[var(--mt-card)] text-[var(--mt-ink)] hover:border-[var(--mt-border-strong)] hover:bg-[var(--mt-row-hover)]";

  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium transition-colors disabled:pointer-events-none disabled:opacity-45 ${sizeCls} ${variantCls} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
}

export function DesktopSegmented<T extends string>({
  options,
  value,
  onChange,
  className = "",
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      className={`inline-flex h-8 items-center rounded-[7px] border border-[var(--mt-border)] bg-[var(--mt-card-subtle)] p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`inline-flex h-full items-center gap-1.5 rounded-[5px] px-2.5 text-[12px] font-medium transition-colors ${
              active
                ? "bg-[var(--mt-card)] text-[var(--mt-ink)] shadow-xs"
                : "text-[var(--mt-muted)] hover:text-[var(--mt-ink)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface FilterPillItem {
  key: string;
  label: string;
  count?: number;
}

export function DesktopFilterPills({
  items,
  activeKey,
  onChange,
  right,
  className = "",
}: {
  items: FilterPillItem[];
  activeKey: string;
  onChange: (key: string) => void;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 ${className}`}>
      <div className="flex flex-wrap items-center gap-1">
        {items.map((item) => {
          const active = item.key === activeKey;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.key)}
              className={`inline-flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors ${
                active
                  ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                  : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
              }`}
            >
              <span>{item.label}</span>
              {typeof item.count === "number" && (
                <span className="font-mono text-[11px] tabular-nums opacity-70">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {right && <div className="flex items-center gap-1.5">{right}</div>}
    </div>
  );
}

export function DesktopGroupHeader({
  title,
  count,
  collapsed,
  onToggle,
  right,
}: {
  title: string;
  count?: number;
  collapsed: boolean;
  onToggle: () => void;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-1 py-1.5">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--mt-muted)] hover:text-[var(--mt-ink)]"
      >
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5 opacity-75" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 opacity-75" />
        )}
        <span>{title}</span>
        {typeof count === "number" && (
          <span className="font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
            ({count})
          </span>
        )}
      </button>
      {right}
    </div>
  );
}

export type AccentStripTone = "blue" | "green" | "amber" | "purple" | "rose" | "neutral";

const ACCENT_STRIP_BAR: Record<AccentStripTone, string> = {
  blue: "bg-blue-500",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  purple: "bg-violet-500",
  rose: "bg-rose-500",
  neutral: "bg-zinc-400 dark:bg-zinc-600",
};

const ACCENT_STRIP_TINT: Record<AccentStripTone, string> = {
  blue: "mt-row-tint-blue",
  green: "mt-row-tint-green",
  amber: "mt-row-tint-amber",
  purple: "mt-row-tint-purple",
  rose: "mt-row-tint-rose",
  neutral: "bg-[var(--mt-card)]",
};

export function DesktopAccentRow({
  tone = "neutral",
  selected = false,
  onClick,
  onDoubleClick,
  onContextMenu,
  className = "",
  children,
}: {
  tone?: AccentStripTone;
  selected?: boolean;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onDoubleClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLDivElement>) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className={`group relative flex items-center gap-3 overflow-hidden rounded-[8px] border transition-colors ${
        selected
          ? "border-blue-500/45 bg-[var(--mt-row-selected)]"
          : `border-[var(--mt-border)] ${ACCENT_STRIP_TINT[tone]} hover:border-[var(--mt-border-strong)]`
      } ${className}`}
    >
      <span
        aria-hidden
        className={`absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full ${ACCENT_STRIP_BAR[tone]}`}
      />
      {children}
    </div>
  );
}

export function DesktopTag({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "green" | "blue" | "amber" | "rose";
  className?: string;
}) {
  const toneCls =
    tone === "green"
      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
      : tone === "blue"
        ? "bg-blue-500/12 text-blue-700 dark:text-blue-300"
        : tone === "amber"
          ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
          : tone === "rose"
            ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
            : "bg-[var(--mt-sidebar-active)]/75 text-[var(--mt-muted)]";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium leading-none ${toneCls} ${className}`}
    >
      {children}
    </span>
  );
}

export function DesktopFooterStatus({
  left,
  right,
  className = "",
}: {
  left?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex h-7 shrink-0 items-center justify-between gap-3 border-t border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-4 text-[11.5px] text-[var(--mt-muted)] ${className}`}
    >
      <div className="flex min-w-0 items-center gap-3 truncate">{left}</div>
      <div className="flex shrink-0 items-center gap-3">{right}</div>
    </div>
  );
}
