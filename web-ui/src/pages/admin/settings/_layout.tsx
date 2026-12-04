import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  Database,
  Globe,
  Info,
  KeyRound,
  Palette,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { SURFACE_MOTION } from "@/lib/motion";

interface SettingsNavItem {
  labelKey: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
}

const SETTINGS_PRIMARY: SettingsNavItem[] = [
  {
    labelKey: "pulse.adminShell.settingsSite",
    to: "/admin/settings/site",
    icon: Globe,
    keywords: "site name description backup 站点 备份",
  },
  {
    labelKey: "pulse.adminShell.settingsGeneral",
    to: "/admin/settings/general",
    icon: SlidersHorizontal,
    keywords: "general geoip cors timezone 常规",
  },
  {
    labelKey: "pulse.adminShell.settingsSignOn",
    to: "/admin/settings/sign-on",
    icon: KeyRound,
    keywords: "sign on login oauth api key local password 登录 免登录",
  },
  {
    labelKey: "pulse.adminShell.settingsMetrics",
    to: "/admin/settings/metrics",
    icon: Database,
    keywords: "metrics database sqlite storage vacuum 指标 数据库 存储",
  },
  {
    labelKey: "pulse.adminShell.settingsCustom",
    to: "/admin/settings/custom",
    icon: Palette,
    keywords: "custom head body css 外观 自定义",
  },
];

const SETTINGS_ACCOUNT: SettingsNavItem[] = [
  {
    labelKey: "pulse.adminShell.itemAccount",
    to: "/admin/account",
    icon: ShieldCheck,
    keywords: "account password 2fa 账户 密码",
  },
  {
    labelKey: "pulse.adminShell.itemSessions",
    to: "/admin/sessions",
    icon: Users,
    keywords: "sessions login 会话",
  },
  {
    labelKey: "pulse.adminShell.itemAbout",
    to: "/admin/about",
    icon: Info,
    keywords: "about version license 关于 版本",
  },
];

export default function SettingLayout() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const routeKey = location.pathname;
  const mountedKey = useRef(routeKey);
  const [filter, setFilter] = useState("");
  const isZh = i18n.language.toLowerCase().startsWith("zh");

  const filteredPrimary = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return SETTINGS_PRIMARY;
    return SETTINGS_PRIMARY.filter(
      (item) =>
        t(item.labelKey).toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q),
    );
  }, [filter, t]);

  const filteredAccount = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return SETTINGS_ACCOUNT;
    return SETTINGS_ACCOUNT.filter(
      (item) =>
        t(item.labelKey).toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q),
    );
  }, [filter, t]);

  return (
    <div className="km-admin-settings-layout flex h-full min-h-full w-full flex-col md:flex-row">
      {/* Motty-style Secondary Settings Sidebar */}
      <aside className="w-full shrink-0 border-b border-[var(--mt-border)] bg-[var(--mt-card-subtle)] p-3 md:w-[216px] md:border-r md:border-b-0">
        <div className="mb-2.5 px-1 text-[15px] font-semibold tracking-tight text-[var(--mt-ink)]">
          {t("pulse.adminShell.itemSettings")}
        </div>

        <div className="relative mb-3 flex h-8 items-center rounded-[7px] border border-[var(--mt-border)] bg-[var(--mt-card)] px-2.5 focus-within:border-[var(--mt-border-strong)]">
          <Search className="mr-2 h-3.5 w-3.5 shrink-0 text-[var(--mt-subtle)]" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={isZh ? "搜索设置..." : "Search settings..."}
            className="w-full bg-transparent text-[12.5px] text-[var(--mt-ink)] placeholder:text-[var(--mt-subtle)] focus:outline-none"
          />
        </div>

        <nav className="flex flex-wrap gap-1 md:flex-col md:gap-0.5">
          {filteredPrimary.map((item) => {
            const active = location.pathname === item.to;
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className={`flex h-8 w-full items-center gap-2 rounded-[7px] px-2.5 text-left text-[12.5px] font-medium transition-colors ${
                  active
                    ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                    : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t(item.labelKey)}</span>
              </button>
            );
          })}

          {filteredAccount.length > 0 && (
            <div className="my-2 hidden h-px bg-[var(--mt-border)] md:block" />
          )}

          {filteredAccount.map((item) => {
            const active = location.pathname === item.to;
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className={`flex h-8 w-full items-center gap-2 rounded-[7px] px-2.5 text-left text-[12.5px] font-medium transition-colors ${
                  active
                    ? "bg-[var(--mt-sidebar-active)] text-[var(--mt-ink)]"
                    : "text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t(item.labelKey)}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Scrollable Settings Content */}
      <div className="km-admin-settings-content min-w-0 flex-1 overflow-y-auto px-5 py-4 sm:px-7 sm:py-5">
        <motion.div
          key={routeKey}
          className="km-admin-settings-page mx-auto flex w-full max-w-[860px] flex-col gap-3"
          style={{ minHeight: 0 }}
          initial={routeKey === mountedKey.current ? false : SURFACE_MOTION.routeFade.initial}
          animate={SURFACE_MOTION.routeFade.animate}
          transition={SURFACE_MOTION.routeFade.transition}
        >
          <Outlet />
        </motion.div>
      </div>
    </div>
  );
}
