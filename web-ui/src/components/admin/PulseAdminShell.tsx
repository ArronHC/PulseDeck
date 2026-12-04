import React, { useContext, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Bell,
  Compass,
  ExternalLink,
  FileText,
  Globe,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings,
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

interface NavItem {
  key: string;
  labelKey: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut?: string;
  match?: (pathname: string) => boolean;
}

const PRIMARY_NAV: NavItem[] = [
  {
    key: "overview",
    labelKey: "pulse.adminShell.itemOverview",
    to: "/admin/overview",
    icon: LayoutDashboard,
    shortcut: "Ctrl+1",
    match: (p) => p === "/admin/overview" || p === "/admin",
  },
  {
    key: "servers",
    labelKey: "pulse.adminShell.itemServers",
    to: "/admin/servers",
    icon: Server,
    shortcut: "Ctrl+2",
    match: (p) => p.startsWith("/admin/servers"),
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
    key: "subscriptions",
    labelKey: "pulse.adminShell.itemSubscriptions",
    to: "/admin/subscriptions",
    icon: Globe,
    shortcut: "Ctrl+4",
    match: (p) => p.startsWith("/admin/subscriptions"),
  },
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

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [proxyCores, setProxyCores] = useState<string[]>([]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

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

  // Motty keyboard-first global shortcuts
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
          "2": "/admin/servers",
          "3": "/admin/uptime",
          "4": "/admin/subscriptions",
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

  const openOnboardingGuide = () => {
    if (location.pathname !== "/admin/overview") {
      navigate("/admin/overview?guide=1");
    } else {
      window.dispatchEvent(new CustomEvent(PULSE_ONBOARDING_EVENT));
    }
  };

  // Suppress browser context menu on non-editable desktop chrome to eliminate web feel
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

  const renderSidebarNav = (collapsed: boolean) => (
    <div className="flex h-full flex-col justify-between px-2 py-2">
      <nav aria-label={t("pulse.adminShell.sidebarAria")} className="space-y-0.5">
        {PRIMARY_NAV.map((item) => {
          const active = item.match
            ? item.match(location.pathname)
            : location.pathname === item.to;
          const Icon = item.icon;
          const label = t(item.labelKey);
          return (
            <Link
              key={item.key}
              to={item.to}
              title={collapsed ? `${label}${item.shortcut ? ` (${item.shortcut})` : ""}` : undefined}
              className={`group flex h-8 items-center rounded-[7px] px-2.5 text-[13px] font-medium no-underline transition-colors ${
                collapsed ? "justify-center px-0" : "gap-2.5"
              } ${
                active
                  ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                  : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  active ? "text-[var(--mt-ink)]" : "text-[var(--mt-muted)] group-hover:text-[var(--mt-ink)]"
                }`}
              />
              {!collapsed && <span className="truncate">{label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Bottom fixed Motty-style utility links */}
      <div className="space-y-0.5 border-t border-[var(--mt-border)] pt-2">
        <Link
          to="/"
          title={collapsed ? (isZh ? "只读状态看板" : "Status View") : undefined}
          className={`flex h-8 items-center rounded-[7px] px-2.5 text-[13px] font-medium text-[var(--mt-muted)] no-underline transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)] ${
            collapsed ? "justify-center px-0" : "gap-2.5"
          }`}
        >
          <ExternalLink className="h-4 w-4 shrink-0" />
          {!collapsed && (
            <span className="truncate">{isZh ? "状态总览页" : "Status View"}</span>
          )}
        </Link>

        <Link
          to="/admin/settings/site"
          title={collapsed ? `${t("pulse.adminShell.itemSettings")} (Ctrl+,)` : undefined}
          className={`flex h-8 items-center rounded-[7px] px-2.5 text-[13px] font-medium no-underline transition-colors ${
            collapsed ? "justify-center px-0" : "gap-2.5"
          } ${
            isSettingsGroup
              ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
              : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
          }`}
        >
          <Settings className="h-4 w-4 shrink-0" />
          {!collapsed && (
            <span className="truncate">{t("pulse.adminShell.itemSettings")}</span>
          )}
        </Link>

        {!collapsed && (
          <div className="mt-2 flex items-center justify-between rounded-[7px] bg-[var(--mt-panel)]/65 px-2.5 py-1.5 text-[11px] text-[var(--mt-muted)]">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  proxyCores.length > 0 ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className="truncate font-mono">
                {proxyCores.length > 0
                  ? `${proxyCores[0]} ready`
                  : isZh
                    ? "无代理核心"
                    : "no proxy core"}
              </span>
            </span>
            {isLocalMode && (
              <span className="shrink-0 font-mono text-[10px] text-[var(--mt-subtle)]">
                LOCAL
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      onContextMenu={handleShellContextMenu}
      className="mt-desktop-app flex h-screen w-screen flex-col overflow-hidden bg-[var(--mt-shell)] text-[var(--mt-ink)]"
    >
      {/* Motty-style ultra-clean 40px desktop top utility bar */}
      <header className="z-30 flex h-10 shrink-0 items-center justify-between gap-2 bg-[var(--mt-shell)] px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)] lg:hidden"
            aria-label={t("pulse.adminShell.toggleMenu")}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <Link
            to="/admin/overview"
            className="flex items-center gap-2 rounded-[6px] px-1.5 py-1 text-[var(--mt-ink)] no-underline hover:bg-[var(--mt-row-hover)]"
          >
            <PulseLogoMark className="h-5 w-5 shrink-0" />
            <span className="text-[13.5px] font-semibold tracking-tight">{siteName}</span>
          </Link>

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

        {/* Right compact Motty icon tool strip */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="mr-1 inline-flex h-7 items-center gap-2 rounded-[6px] border border-[var(--mt-border)] bg-[var(--mt-panel)] px-2 text-[11.5px] text-[var(--mt-muted)] transition-colors hover:border-[var(--mt-border-strong)] hover:text-[var(--mt-ink)]"
            title={isZh ? "命令面板 (Ctrl+K)" : "Command Palette (Ctrl+K)"}
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isZh ? "命令面板" : "Command"}</span>
            <kbd className="hidden rounded bg-[var(--mt-card)] px-1 py-0.2 font-mono text-[10px] text-[var(--mt-subtle)] sm:inline">
              Ctrl+K
            </kbd>
          </button>

          <button
            type="button"
            onClick={openOnboardingGuide}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
            title={t("pulse.adminShell.onboardingGuide")}
          >
            <Compass className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--mt-muted)] transition-colors hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
            title={isZh ? "刷新工作区" : "Reload"}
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

          <button
            type="button"
            onClick={() => navigate("/admin/settings/site")}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-[6px] transition-colors ${
              isSettingsGroup
                ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
            }`}
            title={`${t("pulse.adminShell.itemSettings")} (Ctrl+,)`}
          >
            <Settings className="h-3.5 w-3.5" />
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
      </header>

      {/* Main Desktop Body: Left Shell Sidebar + Right Inset Rounded Workspace Panel */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <aside
          className={`hidden shrink-0 flex-col bg-[var(--mt-shell)] transition-[width] duration-150 lg:flex ${
            sidebarCollapsed ? "w-[54px]" : "w-[202px]"
          }`}
        >
          {renderSidebarNav(sidebarCollapsed)}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/45 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <aside
              className="h-full w-60 border-r border-[var(--mt-border)] bg-[var(--mt-shell)] pt-2"
              onClick={(e) => e.stopPropagation()}
            >
              {renderSidebarNav(false)}
            </aside>
          </div>
        )}

        {/* Inset Rounded Workspace Surface (Motty's signature container) */}
        <div className="mr-2 mb-2 ml-2 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-panel)] lg:ml-0">
          {isNotificationPage && (
            <div className="flex shrink-0 items-center gap-1 border-b border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-4 py-2">
              {NOTIFICATION_TABS.map((tab) => {
                const active = location.pathname === tab.to;
                return (
                  <Link
                    key={tab.to}
                    to={tab.to}
                    className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium no-underline transition-colors ${
                      active
                        ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                        : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                    }`}
                  >
                    {t(tab.labelKey)}
                  </Link>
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
                  : "mx-auto w-full max-w-[1440px] px-4 py-4 sm:px-5"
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

          {/* Compact Desktop Bottom Status Bar (shown on views without their own footer status bar) */}
          {!hasOwnStatusBar(location.pathname) && (
            <footer className="flex h-[26px] shrink-0 items-center justify-between gap-3 border-t border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-3.5 text-[11px] text-[var(--mt-subtle)]">
              <div className="flex min-w-0 items-center gap-3 truncate">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span className="text-[var(--mt-muted)]">
                    {isLocalMode
                      ? isZh
                        ? "本地桌面模式"
                        : "Local Desktop"
                      : isZh
                        ? "服务在线"
                        : "Connected"}
                  </span>
                </span>
                {proxyCores.length > 0 && (
                  <span className="hidden font-mono text-[var(--mt-muted)] sm:inline">
                    core: {proxyCores.join(", ")}
                  </span>
                )}
                {account?.username && (
                  <span className="hidden font-mono sm:inline">
                    {account.username}
                    {isLocalAutoAuth ? (isZh ? " (本机免密)" : " (loopback)") : ""}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3 font-mono">
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="hover:text-[var(--mt-ink)]"
                >
                  Ctrl+K {isZh ? "命令" : "Palette"}
                </button>
                <span className="hidden md:inline">Ctrl+1~6 {isZh ? "切换" : "Views"}</span>
                <span className="hidden sm:inline">Ctrl+, {isZh ? "设置" : "Settings"}</span>
              </div>
            </footer>
          )}
        </div>
      </div>

      <DesktopCommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
