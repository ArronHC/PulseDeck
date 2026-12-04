import React, { useContext, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Globe,
  Languages,
  LayoutGrid,
  LogIn,
  Moon,
  Search,
  Server,
  Settings,
  Sun,
} from "lucide-react";
import { usePublicInfo } from "@/contexts/PublicInfoContext";
import { AccountProvider, useAccount } from "@/contexts/AccountContext";
import { ThemeContext } from "@/contexts/ThemeContext";
import { useSystemTheme } from "@/hooks/useSystemTheme";
import { fetchOverview } from "@/lib/hubApi";
import { loginPath } from "@/utils/loginRedirect";
import type { HealthStatus } from "@/types/hub";
import { HealthPill } from "./HubUi";
import { PulseLogoMark } from "./PulseLogoMark";
import { CommandSearchDialog } from "./CommandSearchDialog";

interface NavTab {
  key: string;
  labelKey: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  match: (pathname: string) => boolean;
}

const NAV_TABS: NavTab[] = [
  {
    key: "overview",
    labelKey: "pulse.nav.overview",
    to: "/",
    icon: LayoutGrid,
    match: (p) => p === "/",
  },
  {
    key: "servers",
    labelKey: "pulse.nav.servers",
    to: "/servers",
    icon: Server,
    match: (p) => p.startsWith("/servers") || p.startsWith("/instance/"),
  },
  {
    key: "uptime",
    labelKey: "pulse.nav.uptime",
    to: "/uptime",
    icon: Activity,
    match: (p) => p.startsWith("/uptime"),
  },
  {
    key: "subscriptions",
    labelKey: "pulse.nav.subscriptions",
    to: "/subscriptions",
    icon: Globe,
    match: (p) => p.startsWith("/subscriptions"),
  },
  {
    key: "admin",
    labelKey: "pulse.nav.admin",
    to: "/admin/overview",
    icon: Settings,
    match: (p) => p.startsWith("/admin"),
  },
];

const TopHeaderInner: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.toLowerCase().startsWith("zh");
  const { publicInfo } = usePublicInfo();
  const { account } = useAccount();
  const { appearance, setAppearance } = useContext(ThemeContext);
  const resolvedAppearance = useSystemTheme(appearance);
  const isDark = resolvedAppearance === "dark";

  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [healthStatus, setHealthStatus] = useState<HealthStatus>("operational");
  const [activeAlerts, setActiveAlerts] = useState(0);

  useEffect(() => {
    let active = true;
    const loadHealth = () => {
      fetchOverview(24)
        .then((res) => {
          if (!active || !res) return;
          setHealthStatus(res.health_status ?? "operational");
          setActiveAlerts(res.active_alerts ?? 0);
        })
        .catch(() => {
          // Overview endpoint may not be populated yet; keep neutral operational state
        });
    };
    loadHealth();
    const timer = window.setInterval(loadHealth, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const loginRedirect = useMemo(
    () => loginPath(location.pathname, location.search),
    [location.pathname, location.search],
  );

  const siteName = publicInfo?.sitename || "PulseDeck";

  return (
    <>
      <header className="z-30 flex h-10 w-full shrink-0 items-center justify-between gap-2 bg-[var(--mt-shell)] px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex shrink-0 items-center gap-2 rounded-[6px] px-1.5 py-1 text-[var(--mt-ink)] hover:bg-[var(--mt-row-hover)]"
          >
            <PulseLogoMark className="h-5 w-5 shrink-0" />
            <span className="truncate text-[13.5px] font-semibold tracking-tight">
              {siteName}
            </span>
          </button>

          <nav
            aria-label={t("pulse.nav.mainNavLabel")}
            className="hub-no-scrollbar flex items-center gap-0.5 overflow-x-auto"
          >
            {NAV_TABS.filter(
              (tab) => tab.key !== "admin" || Boolean(account?.logged_in),
            ).map((tab) => {
              const active = tab.match(location.pathname);
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => navigate(tab.to)}
                  className={`flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors ${
                    active
                      ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                      : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t(tab.labelKey)}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <div className="hidden md:flex items-center mr-1">
            <HealthPill
              compact
              status={healthStatus}
              alerts={activeAlerts}
              onClick={() => navigate("/uptime")}
            />
          </div>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-7 items-center gap-1.5 rounded-[6px] border border-[var(--mt-border)] bg-[var(--mt-panel)] px-2 text-[11.5px] text-[var(--mt-muted)] transition-colors hover:border-[var(--mt-border-strong)] hover:text-[var(--mt-ink)]"
            title={t("pulse.nav.searchShortcut")}
          >
            <Search className="h-3.5 w-3.5" />
            <kbd className="hidden sm:inline font-mono text-[10px] text-[var(--mt-subtle)]">
              Ctrl+K
            </kbd>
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
            aria-label={t("pulse.nav.toggleTheme")}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          {!account?.logged_in && (
            <button
              type="button"
              onClick={() => navigate(loginRedirect)}
              className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-[var(--mt-border)] bg-[var(--mt-panel)] px-2 text-[12px] font-medium text-[var(--mt-ink)] transition-colors hover:bg-[var(--mt-row-hover)]"
            >
              <LogIn className="h-3.5 w-3.5 text-[var(--mt-muted)]" />
              <span>{t("pulse.nav.login")}</span>
            </button>
          )}
        </div>
      </header>

      <CommandSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
};

export const TopHeaderShell: React.FC = () => (
  <AccountProvider>
    <TopHeaderInner />
  </AccountProvider>
);

export default TopHeaderShell;
