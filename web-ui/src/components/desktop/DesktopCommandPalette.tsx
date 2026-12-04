import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ArrowRight,
  Bell,
  ExternalLink,
  FileText,
  Globe,
  Info,
  Languages,
  LayoutDashboard,
  Moon,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  TerminalSquare,
  Users,
  X,
} from "lucide-react";
import { ThemeContext } from "@/contexts/ThemeContext";
import { useSystemTheme } from "@/hooks/useSystemTheme";
import { useNodeList } from "@/contexts/NodeListContext";
import { fetchSubscriptionNodes, fetchUptimeSummary, formatLatency } from "@/lib/hubApi";
import type { SubscriptionNode, UptimeMonitor } from "@/types/hub";
import { countryCodeToFlagEmoji } from "@/utils/regionCode";

interface PaletteItem {
  id: string;
  group: "navigation" | "action" | "server" | "monitor" | "node";
  title: string;
  subtitle?: string;
  shortcut?: string;
  badge?: string;
  tone?: "emerald" | "rose" | "amber" | "neutral";
  icon: React.ComponentType<{ className?: string }>;
  keywords?: string;
  onSelect: () => void;
}

export function DesktopCommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { appearance, setAppearance } = useContext(ThemeContext);
  const resolvedAppearance = useSystemTheme(appearance);
  const isDark = resolvedAppearance === "dark";
  const isZh = i18n.language.toLowerCase().startsWith("zh");

  const { nodeList } = useNodeList();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [monitors, setMonitors] = useState<UptimeMonitor[]>([]);
  const [subNodes, setSubNodes] = useState<SubscriptionNode[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 16);

    let cancelled = false;
    Promise.all([
      fetchUptimeSummary(24).catch(() => null),
      fetchSubscriptionNodes().catch(() => []),
    ]).then(([uptimeRes, nodesRes]) => {
      if (cancelled) return;
      setMonitors(uptimeRes?.monitors ?? []);
      setSubNodes(Array.isArray(nodesRes) ? nodesRes : []);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const go = (to: string) => () => {
      onOpenChange(false);
      navigate(to);
    };

    const navItems: PaletteItem[] = [
      {
        id: "nav-overview",
        group: "navigation",
        title: t("pulse.adminShell.itemOverview"),
        subtitle: "/admin/overview",
        shortcut: "Ctrl+1",
        icon: LayoutDashboard,
        keywords: "overview dashboard home 总览 控制台",
        onSelect: go("/admin/overview"),
      },
      {
        id: "nav-servers",
        group: "navigation",
        title: t("pulse.adminShell.itemServers"),
        subtitle: "/admin/servers",
        shortcut: "Ctrl+2",
        icon: Server,
        keywords: "servers hosts nodes probe monitor 服务器 探针 主机",
        onSelect: go("/admin/servers"),
      },
      {
        id: "nav-uptime",
        group: "navigation",
        title: t("pulse.adminShell.itemUptime"),
        subtitle: "/admin/uptime",
        shortcut: "Ctrl+3",
        icon: Activity,
        keywords: "uptime monitor heartbeat kuma 服务 监控 可用性",
        onSelect: go("/admin/uptime"),
      },
      {
        id: "nav-subscriptions",
        group: "navigation",
        title: t("pulse.adminShell.itemSubscriptions"),
        subtitle: "/admin/subscriptions",
        shortcut: "Ctrl+4",
        icon: Globe,
        keywords: "subscriptions proxy nodes speedtest ippure mihomo 订阅 节点 测速 纯净度",
        onSelect: go("/admin/subscriptions"),
      },
      {
        id: "nav-ping",
        group: "navigation",
        title: t("pulse.adminShell.itemPing"),
        subtitle: "/admin/ping",
        shortcut: "Ctrl+5",
        icon: Radio,
        keywords: "ping latency task 延迟 监测",
        onSelect: go("/admin/ping"),
      },
      {
        id: "nav-exec",
        group: "navigation",
        title: t("pulse.adminShell.itemExec"),
        subtitle: "/admin/exec",
        icon: TerminalSquare,
        keywords: "exec remote command script 远程 执行",
        onSelect: go("/admin/exec"),
      },
      {
        id: "nav-notification",
        group: "navigation",
        title: t("pulse.adminShell.itemNotification"),
        subtitle: "/admin/notification/channels",
        shortcut: "Ctrl+6",
        icon: Bell,
        keywords: "notification alert webhook 通知 告警",
        onSelect: go("/admin/notification/channels"),
      },
      {
        id: "nav-logs",
        group: "navigation",
        title: t("pulse.adminShell.itemLogs"),
        subtitle: "/admin/logs",
        icon: FileText,
        keywords: "logs audit 审计 日志",
        onSelect: go("/admin/logs"),
      },
      {
        id: "nav-settings",
        group: "navigation",
        title: t("pulse.adminShell.itemSettings"),
        subtitle: "/admin/settings/site",
        shortcut: "Ctrl+,",
        icon: Settings,
        keywords: "settings preferences config 设置 配置",
        onSelect: go("/admin/settings/site"),
      },
      {
        id: "nav-account",
        group: "navigation",
        title: t("pulse.adminShell.itemAccount"),
        subtitle: "/admin/account",
        icon: ShieldCheck,
        keywords: "account password security 2fa 账户 密码 安全",
        onSelect: go("/admin/account"),
      },
      {
        id: "nav-sessions",
        group: "navigation",
        title: t("pulse.adminShell.itemSessions"),
        subtitle: "/admin/sessions",
        icon: Users,
        keywords: "sessions login 会话",
        onSelect: go("/admin/sessions"),
      },
      {
        id: "nav-about",
        group: "navigation",
        title: t("pulse.adminShell.itemAbout"),
        subtitle: "/admin/about",
        icon: Info,
        keywords: "about version license 关于 版本",
        onSelect: go("/admin/about"),
      },
      {
        id: "nav-public",
        group: "navigation",
        title: isZh ? "切换到只读状态看板" : "Open Read-Only Status View",
        subtitle: "/",
        icon: ExternalLink,
        keywords: "public portal status 前台 状态页",
        onSelect: go("/"),
      },
    ];

    const actionItems: PaletteItem[] = [
      {
        id: "act-theme",
        group: "action",
        title: isDark
          ? isZh
            ? "切换为浅色外观"
            : "Switch to Light Appearance"
          : isZh
            ? "切换为深色外观"
            : "Switch to Dark Appearance",
        shortcut: "Ctrl+Shift+T",
        icon: isDark ? Sun : Moon,
        keywords: "theme appearance dark light 主题 外观 深色 浅色",
        onSelect: () => {
          setAppearance(isDark ? "light" : "dark");
          onOpenChange(false);
        },
      },
      {
        id: "act-lang",
        group: "action",
        title: isZh ? "Switch Language to English" : "切换界面语言为简体中文",
        icon: Languages,
        keywords: "language locale chinese english 语言 中文 英文",
        onSelect: () => {
          void i18n.changeLanguage(isZh ? "en" : "zh-CN");
          onOpenChange(false);
        },
      },
      {
        id: "act-reload",
        group: "action",
        title: isZh ? "重新加载当前工作区" : "Reload Workspace",
        icon: RefreshCw,
        keywords: "reload refresh 刷新 重载",
        onSelect: () => {
          onOpenChange(false);
          window.location.reload();
        },
      },
    ];

    const serverItems: PaletteItem[] = (nodeList ?? []).map((srv) => ({
      id: `srv-${srv.uuid}`,
      group: "server",
      title: srv.name,
      subtitle: `${srv.region || "--"} · ${srv.group || (isZh ? "默认分组" : "Default")} · ${srv.os || "Linux"}`,
      icon: Server,
      keywords: `${srv.name} ${srv.region} ${srv.group} ${srv.os}`,
      onSelect: go(`/instance/${srv.uuid}`),
    }));

    const monitorItems: PaletteItem[] = monitors.map((m) => ({
      id: `mon-${m.id}`,
      group: "monitor",
      title: m.name,
      subtitle: `${m.type.toUpperCase()} · ${m.target}`,
      badge: `${m.uptime_24h.toFixed(1)}% · ${formatLatency(m.last_latency_ms)}`,
      tone: m.status === 1 ? "emerald" : m.status === 0 ? "rose" : "amber",
      icon: Activity,
      keywords: `${m.name} ${m.target} ${m.group} ${m.type}`,
      onSelect: go("/admin/uptime"),
    }));

    const nodeItems: PaletteItem[] = subNodes.slice(0, 120).map((n) => {
      const flag = n.country_code ? countryCodeToFlagEmoji(n.country_code) : "";
      return {
        id: `node-${n.id}`,
        group: "node",
        title: n.name,
        subtitle: `${flag ? flag + " " : ""}${n.city || n.country_name || n.country_code || "--"} · ${n.protocol.toUpperCase()} · ${n.subscription_name || ""}`,
        badge: n.latency_ms > 0 ? `${n.latency_ms}ms` : n.protocol.toUpperCase(),
        tone: n.latency_ms > 0 ? "emerald" : n.latency_ms < 0 ? "rose" : "neutral",
        icon: Globe,
        keywords: `${n.name} ${n.country_code} ${n.country_name} ${n.city} ${n.protocol} ${n.subscription_name}`,
        onSelect: go("/admin/subscriptions"),
      };
    });

    const q = query.trim().toLowerCase();
    const pool = [...navItems, ...actionItems, ...serverItems, ...monitorItems, ...nodeItems];
    if (!q) {
      return [...navItems, ...actionItems, ...serverItems.slice(0, 6), ...monitorItems.slice(0, 4)];
    }
    return pool
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle ?? ""} ${item.keywords ?? ""}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 32);
  }, [i18n, isDark, isZh, monitors, navigate, nodeList, onOpenChange, query, setAppearance, subNodes, t]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, allItems.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onOpenChange(false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (allItems.length > 0 ? (prev + 1) % allItems.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          allItems.length > 0 ? (prev - 1 + allItems.length) % allItems.length : 0,
        );
      } else if (e.key === "Enter" && allItems[selectedIndex]) {
        e.preventDefault();
        allItems[selectedIndex].onSelect();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [allItems, onOpenChange, open, selectedIndex]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-idx="${selectedIndex}"]`);
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (!open) return null;

  const groupLabels: Record<PaletteItem["group"], string> = {
    navigation: isZh ? "工作区" : "Workspaces",
    action: isZh ? "快捷操作" : "Actions",
    server: isZh ? "服务器探针" : "Servers",
    monitor: isZh ? "服务监控" : "Monitors",
    node: isZh ? "代理节点" : "Proxy Nodes",
  };

  let lastGroup: PaletteItem["group"] | null = null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110000] flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <div className="w-full max-w-[560px] overflow-hidden rounded-[12px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] shadow-[0_24px_64px_rgba(0,0,0,0.42)]">
        <div className="flex h-11 items-center gap-2.5 border-b border-[var(--mt-border)] px-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--mt-subtle)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isZh
                ? "输入命令、页面名称、服务器、监控项或代理节点..."
                : "Type a command, workspace, server, monitor, or proxy node..."
            }
            className="w-full bg-transparent text-[13px] text-[var(--mt-ink)] placeholder:text-[var(--mt-subtle)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded p-1 text-[var(--mt-subtle)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="rounded border border-[var(--mt-border)] bg-[var(--mt-panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--mt-subtle)]">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[380px] overflow-y-auto p-1.5">
          {allItems.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-[var(--mt-muted)]">
              {isZh ? "未找到匹配的命令或资源" : "No matching commands or items"}
            </div>
          ) : (
            allItems.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === selectedIndex;
              const showGroupHeader = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <div className="mt-1.5 mb-1 px-2.5 text-[10.5px] font-semibold tracking-wider text-[var(--mt-subtle)] uppercase first:mt-0.5">
                      {groupLabels[item.group]}
                    </div>
                  )}
                  <button
                    type="button"
                    data-idx={idx}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={item.onSelect}
                    className={`flex w-full items-center justify-between gap-3 rounded-[7px] px-2.5 py-2 text-left transition-colors ${
                      selected
                        ? "bg-[var(--mt-row-selected)] text-[var(--mt-ink)]"
                        : "text-[var(--mt-ink)] hover:bg-[var(--mt-row-hover)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0 text-[var(--mt-muted)]" />
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium">{item.title}</div>
                        {item.subtitle && (
                          <div className="truncate font-mono text-[11px] text-[var(--mt-subtle)]">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.badge && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                            item.tone === "emerald"
                              ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                              : item.tone === "rose"
                                ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                                : item.tone === "amber"
                                  ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
                                  : "bg-[var(--mt-panel)] text-[var(--mt-muted)]"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {item.shortcut ? (
                        <kbd className="rounded border border-[var(--mt-border)] bg-[var(--mt-panel)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--mt-subtle)]">
                          {item.shortcut}
                        </kbd>
                      ) : selected ? (
                        <ArrowRight className="h-3.5 w-3.5 text-[var(--mt-muted)]" />
                      ) : null}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-3.5 py-1.5 text-[11px] text-[var(--mt-subtle)]">
          <span>↑↓ {isZh ? "选择" : "Navigate"} · ↵ {isZh ? "执行" : "Open"}</span>
          <span className="font-mono">Ctrl+K / Ctrl+Shift+P</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
