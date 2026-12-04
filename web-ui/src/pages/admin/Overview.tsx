import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ArrowRight,
  Clock,
  Database,
  Globe,
  HardDrive,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  fetchOverview,
  fetchSubscriptionCapabilities,
  formatLatency,
  formatRelativeTime,
} from "@/lib/hubApi";
import { api } from "@/lib/http";
import type { OverviewData, SparklinePoint } from "@/types/hub";
import { formatBytes, formatSpeed } from "@/utils/unitHelper";
import {
  DesktopAccentRow,
  DesktopButton,
  DesktopTag,
} from "@/components/desktop/DesktopPrimitives";
import { PulseLogoMark } from "@/components/hub/PulseLogoMark";
import { countryCodeToFlagEmoji } from "@/utils/regionCode";

interface DatabaseSizePayload {
  main?: { driver?: string; location?: string; size?: number | null };
  monitoring?: { driver?: string; location?: string; size?: number | null };
  local_total?: number | null;
}

function MiniSparkline({
  points,
  stroke,
  id,
}: {
  points?: SparklinePoint[];
  stroke: string;
  id: string;
}) {
  if (!points || points.length < 2) return null;
  const vals = points.map((p) => (Number.isFinite(p.v) ? p.v : 0));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const w = 100;
  const h = 28;
  const coords = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * w;
    const y = h - 3 - ((v - min) / span) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const linePath = `M ${coords.join(" L ")}`;
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-24 shrink-0 overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${id})`} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function AdminOverviewPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.toLowerCase().startsWith("zh");
  const navigate = useNavigate();

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [dbSize, setDbSize] = useState<DatabaseSizePayload | null>(null);
  const [proxyCores, setProxyCores] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, dbRes, capRes] = await Promise.all([
        fetchOverview(24).catch(() => null),
        api.getData<DatabaseSizePayload>("/api/admin/database/size").catch(() => null),
        fetchSubscriptionCapabilities().catch(() => null),
      ]);
      if (ovRes) setOverview(ovRes);
      if (dbRes) setDbSize(dbRes);
      if (capRes?.proxy_cores) setProxyCores(capRes.proxy_cores);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const probes = overview?.probes;
  const uptime = overview?.uptime;
  const subs = overview?.subscriptions;
  const events = overview?.recent_events ?? [];

  const totalServers = probes?.total ?? 0;
  const totalMonitors = uptime?.total_monitors ?? 0;
  const totalSubs = subs?.total_subscriptions ?? 0;
  const totalSubNodes = subs?.total_nodes ?? 0;
  const isCompletelyEmpty =
    !loading && totalServers === 0 && totalMonitors === 0 && totalSubs === 0 && totalSubNodes === 0;

  // Linear / Raycast inspired serene Launchpad when no resources exist yet
  if (isCompletelyEmpty) {
    const quickActions = [
      {
        key: "subscriptions",
        title: isZh ? "导入代理订阅与节点" : "Import Proxy Subscriptions",
        desc: isZh
          ? "支持 Clash / Mihomo / Sing-box 与 URI，在本机网络下执行真实延迟、下载测速与 IPPure 纯净度检测。"
          : "Import Clash, Mihomo, Sing-box, or URI links for real local-network latency, speedtests, and IPPure checks.",
        cta: isZh ? "立即导入" : "Import Now",
        shortcut: "Ctrl+2",
        icon: Globe,
        accentBg: "bg-violet-500/12 text-violet-400 border-violet-500/20",
        to: "/admin/subscriptions",
      },
      {
        key: "uptime",
        title: isZh ? "添加服务可用性监控" : "Create Uptime Monitor",
        desc: isZh
          ? "本地持续探测 HTTP / 关键词 / TCP / Ping，60 格心跳色块与故障记录，支持同步 Uptime Kuma。"
          : "Monitor HTTP, Keyword, TCP, or Ping endpoints locally with 60-beat history and Uptime Kuma sync.",
        cta: isZh ? "新建监控" : "New Monitor",
        shortcut: "Ctrl+3",
        icon: Activity,
        accentBg: "bg-emerald-500/12 text-emerald-400 border-emerald-500/20",
        to: "/admin/uptime",
      },
      {
        key: "servers",
        title: isZh ? "接入服务器探针" : "Connect Server Probe",
        desc: isZh
          ? "一键生成探针安装命令，实时观测 CPU、内存、磁盘、网络带宽与账单到期状态。"
          : "Generate one-line agent scripts to track live CPU, memory, disk, traffic, and renewal cycles.",
        cta: isZh ? "添加节点" : "Add Host",
        shortcut: "Ctrl+4",
        icon: Server,
        accentBg: "bg-blue-500/12 text-blue-400 border-blue-500/20",
        to: "/admin/servers",
      },
    ];

    return (
      <div className="flex min-h-[calc(100vh-116px)] flex-col items-center justify-center py-8">
        <div className="w-full max-w-[820px] space-y-7">
          {/* Hero Header */}
          <div className="flex flex-col items-center text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[14px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] shadow-[0_8px_30px_rgba(0,0,0,0.28)]">
              <PulseLogoMark className="h-7 w-7" />
            </div>
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--mt-ink)]">
              {isZh ? "PulseDeck 本地工作台已就绪" : "PulseDeck Workspace Ready"}
            </h1>
            <p className="mt-1.5 max-w-[480px] text-[13px] leading-relaxed text-[var(--mt-muted)]">
              {isZh
                ? "所有订阅、凭证与监控数据均保存在本机目录，测速结果真实反映当前本地网络环境。"
                : "All subscriptions, credentials, and telemetry stay locally on this machine with true local-network probing."}
            </p>

            {/* Engine & Local Environment Status Pill */}
            <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-3 rounded-full border border-[var(--mt-border)] bg-[var(--mt-card)] px-3.5 py-1.5 text-[11.5px] text-[var(--mt-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    proxyCores.length > 0 ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                <span className="font-mono text-[var(--mt-ink)]">
                  {proxyCores.length > 0
                    ? isZh
                      ? `${proxyCores[0]} 测速核心就绪`
                      : `${proxyCores[0]} core ready`
                    : isZh
                      ? "未检测到代理核心"
                      : "No proxy core"}
                </span>
              </span>
              <span className="opacity-30">|</span>
              <span className="inline-flex items-center gap-1 font-mono">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                127.0.0.1
              </span>
              {dbSize?.local_total != null && (
                <>
                  <span className="opacity-30">|</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <HardDrive className="h-3 w-3" />
                    SQLite {formatBytes(dbSize.local_total)}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* 3 High-Craft Action Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="group flex flex-col justify-between rounded-[11px] border border-[var(--mt-border)] bg-[var(--mt-card)] p-4 text-left transition-all hover:border-[var(--mt-border-strong)] hover:bg-[var(--mt-row-hover)]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-[8px] border ${item.accentBg}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <kbd className="rounded border border-[var(--mt-border)] bg-[var(--mt-panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--mt-subtle)]">
                        {item.shortcut}
                      </kbd>
                    </div>
                    <h2 className="mt-3.5 text-[13.5px] font-semibold text-[var(--mt-ink)]">
                      {item.title}
                    </h2>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--mt-muted)]">
                      {item.desc}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[var(--mt-border)] pt-3 text-[12px] font-medium text-[var(--mt-ink)]">
                    <span>{item.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--mt-subtle)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--mt-ink)]" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Subtle keyboard hint footer */}
          <div className="flex items-center justify-center gap-4 text-[11.5px] text-[var(--mt-subtle)]">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3 w-3" />
              {isZh ? "按 Ctrl+K 随时呼出全局命令面板" : "Press Ctrl+K anytime to open Command Palette"}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Populated Dashboard: Vercel / Neon connected metric strip + only non-empty live modules
  const activeModuleCount =
    (totalServers > 0 ? 1 : 0) + (totalMonitors > 0 ? 1 : 0) + (totalSubs > 0 || totalSubNodes > 0 ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* Compact Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[16px] font-semibold tracking-tight text-[var(--mt-ink)]">
            {t("pulse.adminOverview.title")}
          </h1>
          <DesktopTag
            tone={
              overview?.health_status === "outage"
                ? "rose"
                : overview?.health_status === "degraded"
                  ? "amber"
                  : "green"
            }
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {overview?.health_status === "outage"
              ? t("pulse.health.outage")
              : overview?.health_status === "degraded"
                ? t("pulse.health.degraded")
                : t("pulse.health.operational")}
          </DesktopTag>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <DesktopButton size="xs" onClick={() => navigate("/admin/servers")}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t("pulse.adminOverview.addServer")}</span>
          </DesktopButton>
          <DesktopButton size="xs" onClick={() => navigate("/admin/uptime")}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t("pulse.adminOverview.newMonitor")}</span>
          </DesktopButton>
          <DesktopButton variant="primary" size="xs" onClick={() => navigate("/admin/subscriptions")}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t("pulse.adminOverview.importSub")}</span>
          </DesktopButton>
          <DesktopButton size="xs" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </DesktopButton>
        </div>
      </div>

      {/* Vercel-style Connected 4-Segment Metric Strip (single crisp container, zero card soup) */}
      <div className="grid grid-cols-1 divide-y divide-[var(--mt-border)] overflow-hidden rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-card)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {/* Segment 1: Subscriptions */}
        <button
          type="button"
          onClick={() => navigate("/admin/subscriptions")}
          className="group flex flex-col justify-between p-4 text-left transition-colors hover:bg-[var(--mt-row-hover)]"
        >
          <div className="flex items-center justify-between text-[11.5px] font-medium text-[var(--mt-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-violet-400" />
              {t("pulse.adminOverview.cardSubs")}
            </span>
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <div className="mt-2.5 flex items-end justify-between gap-2">
            <div>
              <div className="font-mono text-[22px] font-semibold leading-none tracking-tight tabular-nums text-[var(--mt-ink)]">
                {subs ? `${subs.available_nodes} / ${subs.total_nodes}` : "0 / 0"}
              </div>
              <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
                {subs
                  ? `${isZh ? "纯净" : "Pure"} ${subs.pure_nodes} · ${isZh ? "住宅" : "Res"} ${subs.residential_nodes}`
                  : "--"}
              </div>
            </div>
            <MiniSparkline points={subs?.sparkline} stroke="#8b5cf6" id="ov-sub-spark" />
          </div>
        </button>

        {/* Segment 2: Uptime */}
        <button
          type="button"
          onClick={() => navigate("/admin/uptime")}
          className="group flex flex-col justify-between p-4 text-left transition-colors hover:bg-[var(--mt-row-hover)] sm:border-l sm:border-[var(--mt-border)] lg:border-l-0"
        >
          <div className="flex items-center justify-between text-[11.5px] font-medium text-[var(--mt-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              {t("pulse.adminOverview.cardUptime")}
            </span>
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <div className="mt-2.5 flex items-end justify-between gap-2">
            <div>
              <div className="font-mono text-[22px] font-semibold leading-none tracking-tight tabular-nums text-[var(--mt-ink)]">
                {uptime && uptime.total_monitors > 0
                  ? `${uptime.overall_uptime_24h.toFixed(1)}%`
                  : "--"}
              </div>
              <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
                {uptime
                  ? `${uptime.up}/${uptime.total_monitors} up · ${formatLatency(uptime.avg_latency_ms)}`
                  : "--"}
              </div>
            </div>
            <MiniSparkline points={uptime?.sparkline} stroke="#10b981" id="ov-up-spark" />
          </div>
        </button>

        {/* Segment 3: Probes */}
        <button
          type="button"
          onClick={() => navigate("/admin/servers")}
          className="group flex flex-col justify-between border-t border-[var(--mt-border)] p-4 text-left transition-colors hover:bg-[var(--mt-row-hover)] lg:border-t-0"
        >
          <div className="flex items-center justify-between text-[11.5px] font-medium text-[var(--mt-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Server className="h-3.5 w-3.5 text-blue-400" />
              {t("pulse.adminOverview.cardProbes")}
            </span>
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <div className="mt-2.5 flex items-end justify-between gap-2">
            <div>
              <div className="font-mono text-[22px] font-semibold leading-none tracking-tight tabular-nums text-[var(--mt-ink)]">
                {probes ? `${probes.online} / ${probes.total}` : "0 / 0"}
              </div>
              <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
                {probes && probes.total > 0
                  ? `CPU ${probes.avg_cpu.toFixed(0)}% · ↓${formatSpeed(probes.total_net_in_bps)}`
                  : "--"}
              </div>
            </div>
            <MiniSparkline points={probes?.sparkline} stroke="#3b82f6" id="ov-srv-spark" />
          </div>
        </button>

        {/* Segment 4: Local Storage */}
        <button
          type="button"
          onClick={() => navigate("/admin/settings/metrics")}
          className="group flex flex-col justify-between border-t border-[var(--mt-border)] p-4 text-left transition-colors hover:bg-[var(--mt-row-hover)] sm:border-l lg:border-t-0 lg:border-l-0"
        >
          <div className="flex items-center justify-between text-[11.5px] font-medium text-[var(--mt-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-amber-400" />
              {t("pulse.adminOverview.storageTitle")}
            </span>
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <div className="mt-2.5">
            <div className="font-mono text-[22px] font-semibold leading-none tracking-tight tabular-nums text-[var(--mt-ink)]">
              {dbSize?.local_total != null ? formatBytes(dbSize.local_total) : "--"}
            </div>
            <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
              {dbSize?.main?.size != null ? `db ${formatBytes(dbSize.main.size)}` : "sqlite"}
              {dbSize?.monitoring?.size != null
                ? ` · metrics ${formatBytes(dbSize.monitoring.size)}`
                : ""}
            </div>
          </div>
        </button>
      </div>

      {/* Live Modules Grid: only render modules that actually have data */}
      {activeModuleCount > 0 && (
        <div
          className={`grid grid-cols-1 gap-3 ${
            activeModuleCount === 1
              ? "xl:grid-cols-1"
              : activeModuleCount === 2
                ? "xl:grid-cols-2"
                : "xl:grid-cols-3"
          }`}
        >
          {(subs?.items ?? []).length > 0 && (
            <section className="flex flex-col rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-card)]">
              <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
                <span className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
                  {isZh ? "订阅与节点健康" : "Subscription Sources"}
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/admin/subscriptions")}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--mt-muted)] hover:text-[var(--mt-ink)]"
                >
                  <span>{t("pulse.common.manage")}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="space-y-1.5 p-2.5">
                {subs!.items.slice(0, 6).map((sub) => (
                  <DesktopAccentRow
                    key={sub.id}
                    tone={sub.min_latency_ms > 0 ? "blue" : "purple"}
                    onClick={() => navigate("/admin/subscriptions")}
                    className="cursor-pointer px-3 py-2 pl-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-[var(--mt-ink)]">
                        {sub.name}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-[var(--mt-muted)]">
                        {sub.node_count} {isZh ? "节点" : "nodes"}
                        {sub.total > 0
                          ? ` · ${formatBytes(sub.upload + sub.download)} / ${formatBytes(sub.total)}`
                          : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums">
                      {sub.min_latency_ms > 0 && (
                        <DesktopTag tone="green">{sub.min_latency_ms}ms</DesktopTag>
                      )}
                      {sub.best_fraud_score >= 0 && (
                        <DesktopTag tone={sub.best_fraud_score <= 35 ? "blue" : "amber"}>
                          IP {sub.best_fraud_score}
                        </DesktopTag>
                      )}
                    </div>
                  </DesktopAccentRow>
                ))}
              </div>
            </section>
          )}

          {(uptime?.top_monitors ?? []).length > 0 && (
            <section className="flex flex-col rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-card)]">
              <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
                <span className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
                  {isZh ? "服务可用性" : "Uptime Monitors"}
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/admin/uptime")}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--mt-muted)] hover:text-[var(--mt-ink)]"
                >
                  <span>{t("pulse.common.manage")}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="space-y-1.5 p-2.5">
                {uptime!.top_monitors.slice(0, 6).map((mon) => (
                  <DesktopAccentRow
                    key={mon.id}
                    tone={mon.status === 1 ? "green" : mon.status === 0 ? "rose" : "amber"}
                    onClick={() => navigate("/admin/uptime")}
                    className="cursor-pointer flex-col items-stretch gap-1.5 px-3 py-2 pl-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12.5px] font-medium text-[var(--mt-ink)]">
                        {mon.name}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--mt-muted)]">
                        {formatLatency(mon.latency_ms)} ·{" "}
                        <span className="text-emerald-500">{mon.uptime_24h.toFixed(1)}%</span>
                      </span>
                    </div>
                    <div className="flex h-2 items-center gap-[2px]">
                      {(mon.recent_beats ?? []).slice(-32).map((b, i) => (
                        <span
                          key={i}
                          className={`h-full flex-1 rounded-[1.5px] ${
                            b === 1
                              ? "bg-emerald-500/85"
                              : b === 0
                                ? "bg-rose-500/85"
                                : "bg-amber-500/75"
                          }`}
                        />
                      ))}
                    </div>
                  </DesktopAccentRow>
                ))}
              </div>
            </section>
          )}

          {(probes?.top_nodes ?? []).length > 0 && (
            <section className="flex flex-col rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-card)]">
              <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
                <span className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
                  {isZh ? "探针节点" : "Server Probes"}
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/admin/servers")}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--mt-muted)] hover:text-[var(--mt-ink)]"
                >
                  <span>{t("pulse.common.manage")}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="space-y-1.5 p-2.5">
                {probes!.top_nodes.slice(0, 6).map((node) => (
                  <DesktopAccentRow
                    key={node.uuid}
                    tone={node.online ? "green" : "rose"}
                    onClick={() => navigate(`/instance/${node.uuid}`)}
                    className="cursor-pointer px-3 py-2 pl-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate text-[12.5px] font-medium text-[var(--mt-ink)]">
                        {node.region && <span>{countryCodeToFlagEmoji(node.region)}</span>}
                        <span className="truncate">{node.name}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--mt-muted)]">
                      <span>C {node.cpu.toFixed(0)}%</span>
                      <span>M {node.mem_percent.toFixed(0)}%</span>
                      <span className="hidden text-[var(--mt-subtle)] sm:inline">
                        ↓{formatSpeed(node.net_in)}
                      </span>
                    </div>
                  </DesktopAccentRow>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Recent Events (clean single panel, fixed duplicate arrow) */}
      {events.length > 0 && (
        <section className="rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-card)]">
          <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
            <h2 className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
              {t("pulse.adminOverview.recentEvents")}
            </h2>
            <button
              type="button"
              onClick={() => navigate("/admin/logs")}
              className="text-[11.5px] font-medium text-[var(--mt-muted)] hover:text-[var(--mt-ink)]"
            >
              {t("pulse.adminOverview.auditLogs")}
            </button>
          </div>
          <div className="divide-y divide-[var(--mt-border)] px-3.5">
            {events.slice(0, 6).map((evt) => {
              const dotColor =
                evt.severity === "error"
                  ? "bg-rose-500"
                  : evt.severity === "warning"
                    ? "bg-amber-500"
                    : "bg-emerald-500";
              return (
                <div key={evt.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
                    <span className="truncate text-[12.5px] font-medium text-[var(--mt-ink)]">
                      {evt.title}
                    </span>
                    <DesktopTag>{evt.source}</DesktopTag>
                    {evt.detail && (
                      <span className="hidden truncate text-[11.5px] text-[var(--mt-muted)] md:inline">
                        {evt.detail}
                      </span>
                    )}
                  </div>
                  <span className="flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
                    <Clock className="h-3 w-3" />
                    {formatRelativeTime(evt.created_at)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
