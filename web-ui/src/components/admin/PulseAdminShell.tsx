import React, { useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Bell,
  Copy,
  FileText,
  Globe,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings,
  Square,
  Sun,
  TerminalSquare,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useAccount } from "@/contexts/AccountContext";
import { usePublicInfo } from "@/contexts/PublicInfoContext";
import { ThemeContext } from "@/contexts/ThemeContext";
import { useSystemTheme } from "@/hooks/useSystemTheme";
import { SURFACE_MOTION } from "@/lib/motion";
import { RevealBoundary } from "@/components/motion/reveal";
import { PulseLogoMark } from "@/components/hub/PulseLogoMark";
import { DesktopCommandPalette } from "@/components/desktop/DesktopCommandPalette";
import { fetchSubscriptionCapabilities } from "@/lib/hubApi";
import { getDesktopAPI, type ResizeEdge } from "@/lib/desktopBridge";

interface NavItem {
  key: string;
  labelKey: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut?: string;
  match?: (pathname: string) => boolean;
}

interface NavGroup {
  id: string;
  labelZh: string;
  labelEn: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "workspace",
    labelZh: "工作台",
    labelEn: "WORKSPACE",
    items: [
      {
        key: "overview",
        labelKey: "pulse.adminShell.itemOverview",
        to: "/admin/overview",
        icon: LayoutDashboard,
        shortcut: "Ctrl+1",
        match: (p) => p === "/admin/overview" || p === "/admin",
      },
      {
        key: "subscriptions",
        labelKey: "pulse.adminShell.itemSubscriptions",
        to: "/admin/subscriptions",
        icon: Globe,
        shortcut: "Ctrl+2",
        match: (p) => p.startsWith("/admin/subscriptions"),
      },
      {
        key: "uptime",
        labelKey: "pulse.adminShell.itemUptime",
        to: "/admin/uptime",
        icon: Activity,
        shortcut: "Ctrl+3",
        match: (p) => p.startsWith("/admin/uptime"),
      },
      {
        key: "servers",
        labelKey: "pulse.adminShell.itemServers",
        to: "/admin/servers",
        icon: Server,
        shortcut: "Ctrl+4",
        match: (p) => p.startsWith("/admin/servers"),
      },
    ],
  },
  {
    id: "ops",
    labelZh: "运维工具",
    labelEn: "OPERATIONS",
    items: [
      {
        key: "ping",
        labelKey: "pulse.adminShell.itemPing",
        to: "/admin/ping",
        icon: Radio,
        shortcut: "Ctrl+5",
        match: (p) => p.startsWith("/admin/ping"),
      },
      {
        key: "exec",
        labelKey: "pulse.adminShell.itemExec",
        to: "/admin/exec",
        icon: TerminalSquare,
        match: (p) => p.startsWith("/admin/exec"),
      },
      {
        key: "notification",
        labelKey: "pulse.adminShell.itemNotification",
        to: "/admin/notification/channels",
        icon: Bell,
        shortcut: "Ctrl+6",
        match: (p) => p.startsWith("/admin/notification"),
      },
      {
        key: "logs",
        labelKey: "pulse.adminShell.itemLogs",
        to: "/admin/logs",
        icon: FileText,
        match: (p) => p.startsWith("/admin/logs"),
      },
    ],
  },
];

const NOTIFICATION_TABS = [
  { labelKey: "pulse.adminShell.notifChannels", to: "/admin/notification/channels" },
  { labelKey: "pulse.adminShell.notifOffline", to: "/admin/notification/offline" },
  { labelKey: "pulse.adminShell.notifGeneral", to: "/admin/notification/general" },
];

export const PULSE_ONBOARDING_EVENT = "pulsedeck:open-onboarding";

const contentSectionKey = (pathname: string) => {
  if (pathname.startsWith("/admin/settings/")) return "/admin/settings/";
  if (pathname.startsWith("/admin/notification/")) return "/admin/notification/";
  return pathname;
};

const hasOwnStatusBar = (pathname: string) =>
  pathname.startsWith("/admin/servers") ||
  pathname.startsWith("/admin/subscriptions") ||
  pathname.startsWith("/admin/uptime");

const isFullBleedWorkspace = (pathname: string) =>
  pathname.startsWith("/admin/settings") || hasOwnStatusBar(pathname);

const RESIZE_HANDLES: Array<{ edge: ResizeEdge; className: string }> = [
  { edge: "top", className: "top-0 right-2 left-2 h-[4px] cursor-ns-resize" },
  { edge: "bottom", className: "right-2 bottom-0 left-2 h-[4px] cursor-ns-resize" },
  { edge: "left", className: "top-2 bottom-2 left-0 w-[4px] cursor-ew-resize" },
  { edge: "right", className: "top-2 right-0 bottom-2 w-[4px] cursor-ew-resize" },
  { edge: "top-left", className: "top-0 left-0 h-[8px] w-[8px] cursor-nwse-resize" },
  { edge: "top-right", className: "top-0 right-0 h-[8px] w-[8px] cursor-nesw-resize" },
  { edge: "bottom-left", className: "bottom-0 left-0 h-[8px] w-[8px] cursor-nesw-resize" },
  { edge: "bottom-right", className: "right-0 bottom-0 h-[8px] w-[8px] cursor-nwse-resize" },
];

export default function PulseAdminShell({ content }: { content: ReactNode }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { account } = useAccount();
  const { publicInfo } = usePublicInfo();
  const { appearance, setAppearance } = useContext(ThemeContext);
  const resolvedAppearance = useSystemTheme(appearance);
  const isDark = resolvedAppearance === "dark";
  const isZh = i18n.language.toLowerCase().startsWith("zh");

  const desktop = getDesktopAPI();
  const isFrameless = Boolean(desktop?.isFrameless);
  const [maximized, setMaximized] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [proxyCores, setProxyCores] = useState<string[]>([]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onWinState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ maximized?: boolean }>).detail;
      if (detail && typeof detail.maximized === "boolean") {
        setMaximized(detail.maximized);
      }
    };
    window.addEventListener("pulsedeck:window-state", onWinState);
    return () => window.removeEventListener("pulsedeck:window-state", onWinState);
  }, []);

  useEffect(() => {
    let active = true;
    fetchSubscriptionCapabilities()
      .then((cap) => {
        if (active && cap?.proxy_cores) setProxyCores(cap.proxy_cores);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Keyboard-first global shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === "k" || (e.shiftKey && key === "p")) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (key === "b" && !e.shiftKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
          setSidebarCollapsed((v) => !v);
        }
        return;
      }
      if (e.shiftKey && key === "t") {
        e.preventDefault();
        setAppearance(isDark ? "light" : "dark");
        return;
      }
      if (key === ",") {
        e.preventDefault();
        navigate("/admin/settings/site");
        return;
      }
      if (!e.shiftKey && !e.altKey) {
        const shortcutRoutes: Record<string, string> = {
          "1": "/admin/overview",
          "2": "/admin/subscriptions",
          "3": "/admin/uptime",
          "4": "/admin/servers",
          "5": "/admin/ping",
          "6": "/admin/notification/channels",
        };
        if (shortcutRoutes[key]) {
          const tag = (e.target as HTMLElement | null)?.tagName;
          if (tag !== "INPUT" && tag !== "TEXTAREA") {
            e.preventDefault();
            navigate(shortcutRoutes[key]);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDark, navigate, setAppearance]);

  const isNotificationPage = location.pathname.startsWith("/admin/notification/");
  const isSettingsGroup =
    location.pathname.startsWith("/admin/settings") ||
    location.pathname.startsWith("/admin/account") ||
    location.pathname.startsWith("/admin/sessions") ||
    location.pathname.startsWith("/admin/about");
  const fullBleed = isFullBleedWorkspace(location.pathname);
  const siteName = publicInfo?.sitename || "PulseDeck";
  const isLocalAutoAuth = Boolean(account?.local_auto_auth);
  const isLocalMode = Boolean(account?.local_mode);

  const handleShellContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest("input, textarea, [contenteditable='true'], .mt-allow-native-menu") ||
      (window.getSelection()?.toString().trim().length ?? 0) > 0
    ) {
      return;
    }
    e.preventDefault();
  };

  const handleTitlebarMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!desktop || !isFrameless || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, a, [data-no-drag]")) return;
    if (e.detail === 2) {
      desktop.toggleMaximize?.();
      return;
    }
    desktop.startDrag?.();
  };

  const renderSidebarNav = (collapsed: boolean) => (
    <div className="flex h-full flex-col justify-between px-2 pt-1 pb-2.5">
      <nav aria-label={t("pulse.adminShell.sidebarAria")} className="space-y-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-[0.08em] text-[var(--mt-subtle)] uppercase">
                {isZh ? group.labelZh : group.labelEn}
              </div>
            )}
            {group.items.map((item) => {
              const active = item.match
                ? item.match(location.pathname)
                : location.pathname === item.to;
              const Icon = item.icon;
              const label = t(item.labelKey);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigate(item.to)}
                  title={collapsed ? `${label}${item.shortcut ? ` (${item.shortcut})` : ""}` : undefined}
                  className={`group relative flex h-8 w-full items-center rounded-[7px] px-2.5 text-left text-[12.5px] font-medium transition-colors ${
                    collapsed ? "justify-center px-0" : "gap-2.5"
                  } ${
                    active
                      ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                      : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                  }`}
                >
                  {active && !collapsed && (
                    <span className="absolute top-1.5 bottom-1.5 left-0 w-[2.5px] rounded-r-full bg-emerald-500" />
                  )}
                  <Icon
                    className={`h-[15px] w-[15px] shrink-0 transition-colors ${
                      active
                        ? "text-[var(--mt-ink)]"
                        : "text-[var(--mt-muted)] group-hover:text-[var(--mt-ink)]"
                    }`}
                  />
                  {!collapsed && <span className="truncate">{label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom anchored Settings & core indicator */}
      <div className="space-y-1 border-t border-[var(--mt-border)] pt-2">
        <button
          type="button"
          onClick={() => navigate("/admin/settings/site")}
          title={collapsed ? `${t("pulse.adminShell.itemSettings")} (Ctrl+,)` : undefined}
          className={`flex h-8 w-full items-center rounded-[7px] px-2.5 text-left text-[12.5px] font-medium transition-colors ${
            collapsed ? "justify-center px-0" : "gap-2.5"
          } ${
            isSettingsGroup
              ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
              : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
          }`}
        >
          <Settings className="h-[15px] w-[15px] shrink-0" />
          {!collapsed && (
            <span className="truncate">{t("pulse.adminShell.itemSettings")}</span>
          )}
        </button>

        {!collapsed && (
          <div className="flex items-center justify-between px-2.5 pt-1 text-[11px] text-[var(--mt-subtle)]">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  proxyCores.length > 0 ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className="truncate font-mono text-[var(--mt-muted)]">
                {proxyCores.length > 0
                  ? proxyCores[0]
                  : isZh
                    ? "无代理核心"
                    : "no core"}
              </span>
            </span>
            <span className="font-mono text-[10px] tracking-wider uppercase">
              {isLocalMode ? "LOCAL" : "SERVER"}
            </span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      onContextMenu={handleShellContextMenu}
      className="mt-desktop-app relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--mt-shell)] text-[var(--mt-ink)]"
    >
      {/* Frameless native resize handles on desktop host when not maximized */}
      {desktop && isFrameless && !maximized &&
        RESIZE_HANDLES.map((h) => (
          <div
            key={h.edge}
            onMouseDown={(e) => {
              if (e.button === 0) desktop.startResize?.(h.edge);
            }}
            className={`fixed z-[90000] ${h.className}`}
          />
        ))}

      {/* Unified Top Toolbar (38px, seamlessly matches native dark titlebar or acts as frameless titlebar) */}
      <header
        onMouseDown={handleTitlebarMouseDown}
        className={`z-30 flex h-[38px] shrink-0 items-center justify-between gap-2 bg-[var(--mt-shell)] pl-2.5 select-none ${
          isFrameless ? "pr-0" : "pr-2.5"
        }`}
      >
        {/* Left: Brand + Sidebar Toggle */}
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)] lg:hidden"
            aria-label={t("pulse.adminShell.toggleMenu")}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => navigate("/admin/overview")}
            className="flex items-center gap-2 rounded-[6px] px-1.5 py-1 text-[var(--mt-ink)] hover:bg-[var(--mt-row-hover)]"
          >
            <PulseLogoMark className="h-[18px] w-[18px] shrink-0" />
            <span className="text-[13px] font-semibold tracking-tight">{siteName}</span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="hidden h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)] lg:inline-flex"
            title={isZh ? "折叠/展开侧栏 (Ctrl+B)" : "Toggle Sidebar (Ctrl+B)"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-3.5 w-3.5" />
            ) : (
              <PanelLeftClose className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Center: Raycast/Linear/VS Code style unified command trigger */}
        <div className="hidden flex-1 justify-center px-4 md:flex">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-[26px] w-full max-w-[360px] items-center justify-between gap-2 rounded-[7px] border border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-2.5 text-[11.5px] text-[var(--mt-muted)] transition-colors hover:border-[var(--mt-border-strong)] hover:text-[var(--mt-ink)]"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="h-3 w-3 shrink-0 text-[var(--mt-subtle)]" />
              <span className="truncate">
                {isZh ? "搜索节点、监控或执行命令..." : "Search nodes, monitors, or commands..."}
              </span>
            </span>
            <kbd className="shrink-0 rounded bg-[var(--mt-panel)] px-1.5 py-0.2 font-mono text-[10px] text-[var(--mt-subtle)]">
              Ctrl+K
            </kbd>
          </button>
        </div>

        {/* Right: Minimal Utility Icons + Native Windows Caption Controls */}
        <div className="flex h-full shrink-0 items-center">
          <div className="flex items-center gap-0.5 pr-1.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)] md:hidden"
              title="Ctrl+K"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
              title={isZh ? "刷新" : "Reload"}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void i18n.changeLanguage(isZh ? "en" : "zh-CN")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
              title={isZh ? "Switch to English" : "切换为简体中文"}
            >
              <Languages className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setAppearance(isDark ? "light" : "dark")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
              title={isDark ? t("pulse.nav.switchToLight") : t("pulse.nav.switchToDark")}
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            {!isLocalAutoAuth && (
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/api/logout";
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] transition-colors hover:bg-rose-500/12 hover:text-rose-500"
                title={t("pulse.adminShell.logout")}
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Native Windows Minimize / Maximize / Close caption buttons (only in frameless Desktop mode) */}
          {desktop && isFrameless && (
            <div className="flex h-full items-stretch border-l border-[var(--mt-border)]">
              <button
                type="button"
                onClick={() => desktop.minimize?.()}
                className="inline-flex w-[42px] items-center justify-center text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                aria-label="Minimize"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => desktop.toggleMaximize?.()}
                className="inline-flex w-[42px] items-center justify-center text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                aria-label={maximized ? "Restore" : "Maximize"}
              >
                {maximized ? (
                  <Copy className="h-3 w-3 -scale-x-100" />
                ) : (
                  <Square className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => desktop.close?.()}
                className="inline-flex w-[44px] items-center justify-center text-[var(--mt-muted)] transition-colors hover:bg-rose-600 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Body: Left Sidebar + Right Inset Rounded Workspace Panel */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <aside
          className={`hidden shrink-0 flex-col bg-[var(--mt-shell)] transition-[width] duration-150 lg:flex ${
            sidebarCollapsed ? "w-[52px]" : "w-[196px]"
          }`}
        >
          {renderSidebarNav(sidebarCollapsed)}
        </aside>

        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <aside
              className="h-full w-56 border-r border-[var(--mt-border)] bg-[var(--mt-shell)] pt-2"
              onClick={(e) => e.stopPropagation()}
            >
              {renderSidebarNav(false)}
            </aside>
          </div>
        )}

        {/* Inset Rounded Workspace Surface */}
        <div className="mr-2 mb-2 ml-2 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-panel)] shadow-[0_1px_0_rgba(255,255,255,0.03)_inset] lg:ml-0">
          {isNotificationPage && (
            <div className="flex shrink-0 items-center gap-1 border-b border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-4 py-2">
              {NOTIFICATION_TABS.map((tab) => {
                const active = location.pathname === tab.to;
                return (
                  <button
                    key={tab.to}
                    type="button"
                    onClick={() => navigate(tab.to)}
                    className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                      active
                        ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                        : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                    }`}
                  >
                    {t(tab.labelKey)}
                  </button>
                );
              })}
            </div>
          )}

          <main
            className={
              fullBleed
                ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                : "min-h-0 flex-1 overflow-y-auto"
            }
          >
            <motion.div
              key={contentSectionKey(location.pathname)}
              initial={SURFACE_MOTION.route.initial}
              animate={SURFACE_MOTION.route.animate}
              transition={SURFACE_MOTION.route.transition}
              className={
                fullBleed
                  ? "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden"
                  : "mx-auto w-full max-w-[1440px] px-5 py-4 sm:px-6"
              }
            >
              <RevealBoundary
                className={
                  fullBleed
                    ? "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden"
                    : undefined
                }
              >
                {content}
              </RevealBoundary>
            </motion.div>
          </main>

          {/* Clean single bottom bar (no duplicate status strings) */}
          {!hasOwnStatusBar(location.pathname) && (
            <footer className="flex h-[26px] shrink-0 items-center justify-between gap-3 border-t border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-3.5 text-[11px] text-[var(--mt-subtle)]">
              <div className="flex min-w-0 items-center gap-2.5 truncate">
                <span className="font-mono text-[var(--mt-muted)]">PulseDeck</span>
                <span className="opacity-40">·</span>
                <span className="truncate">
                  {isLocalMode
                    ? isZh
                      ? "本机隔离运行 (127.0.0.1)"
                      : "Isolated Local Mode (127.0.0.1)"
                    : isZh
                      ? "服务运行中"
                      : "Server Online"}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-3 font-mono">
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="hover:text-[var(--mt-ink)]"
                >
                  Ctrl+K
                </button>
                <span className="hidden md:inline">Ctrl+1~6</span>
                <span className="hidden sm:inline">Ctrl+,</span>
              </div>
            </footer>
          )}
        </div>
      </div>

      <DesktopCommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
