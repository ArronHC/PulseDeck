import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
}

export function useDesktopContextMenu() {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);

  const openContextMenu = useCallback(
    (e: React.MouseEvent, items: ContextMenuItem[]) => {
      e.preventDefault();
      e.stopPropagation();
      if (items.length === 0) return;
      setMenu({ x: e.clientX, y: e.clientY, items });
    },
    [],
  );

  const closeContextMenu = useCallback(() => {
    setMenu(null);
  }, []);

  return { menu, openContextMenu, closeContextMenu };
}

export function DesktopContextMenu({
  menu,
  onClose,
}: {
  menu: ContextMenuState | null;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu) {
      setPos(null);
      return;
    }
    const el = menuRef.current;
    const width = el?.offsetWidth ?? 210;
    const height = el?.offsetHeight ?? menu.items.length * 32 + 12;
    const pad = 8;
    const left = Math.min(Math.max(pad, menu.x), Math.max(pad, window.innerWidth - width - pad));
    const top = Math.min(Math.max(pad, menu.y), Math.max(pad, window.innerHeight - height - pad));
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(ev.target as Node)) return;
      onClose();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    const onScroll = () => onClose();

    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("blur", onScroll);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("blur", onScroll);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        left: pos ? `${pos.left}px` : `${menu.x}px`,
        top: pos ? `${pos.top}px` : `${menu.y}px`,
        zIndex: 120000,
        opacity: pos ? 1 : 0,
      }}
      className="min-w-[196px] max-w-[260px] rounded-lg border border-[var(--mt-border-strong)] bg-[var(--mt-card)] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.28)] backdrop-blur-md"
    >
      {menu.items.map((item) => {
        const Icon = item.icon;
        return (
          <React.Fragment key={item.id}>
            {item.dividerBefore && (
              <div className="my-1 h-px bg-[var(--mt-border)]" />
            )}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onSelect();
              }}
              className={`flex w-full items-center justify-between gap-2.5 rounded-[6px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                item.danger
                  ? "text-rose-500 hover:bg-rose-500/12 dark:text-rose-400"
                  : "text-[var(--mt-ink)] hover:bg-[var(--mt-row-hover)]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />}
                <span className="truncate">{item.label}</span>
              </span>
              {item.shortcut && (
                <kbd className="shrink-0 font-mono text-[10.5px] text-[var(--mt-subtle)]">
                  {item.shortcut}
                </kbd>
              )}
            </button>
          </React.Fragment>
        );
      })}
    </div>,
    document.body,
  );
}
