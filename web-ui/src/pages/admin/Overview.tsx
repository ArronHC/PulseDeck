import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Database,
  Globe,
  HardDrive,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  fetchAdminOnboarding,
  fetchOverview,
  formatLatency,
  formatRelativeTime,
  updateAdminOnboarding,
} from "@/lib/hubApi";
import { api } from "@/lib/http";
import type { AdminOnboardingState, OverviewData } from "@/types/hub";
import { formatBytes, formatSpeed } from "@/utils/unitHelper";
import { PULSE_ONBOARDING_EVENT } from "@/components/admin/PulseAdminShell";
import {
  DesktopAccentRow,
  DesktopButton,
  DesktopTag,
} from "@/components/desktop/DesktopPrimitives";
import { countryCodeToFlagEmoji } from "@/utils/regionCode";
import { toast } from "sonner";

interface DatabaseSizePayload {
  main?: { driver?: string; location?: string; size?: number | null };
  monitoring?: { driver?: string; location?: string; size?: number | null };
  local_total?: number | null;
}

const WALKTHROUGH_STEP_DEFS = [
  {
    titleKey: "pulse.adminOverview.step1Title",
    subtitleKey: "pulse.adminOverview.step1Subtitle",
    descKey: "pulse.adminOverview.step1Desc",
    highlightKeys: [
      "pulse.adminOverview.step1Highlight1",
      "pulse.adminOverview.step1Highlight2",
      "pulse.adminOverview.step1Highlight3",
    ],
    ctaKey: "pulse.adminOverview.step1Cta",
    ctaTo: "/admin/settings/site",
    icon: Sparkles,
  },
  {
    titleKey: "pulse.adminOverview.step2Title",
    subtitleKey: "pulse.adminOverview.step2Subtitle",
    descKey: "pulse.adminOverview.step2Desc",
    highlightKeys: [
      "pulse.adminOverview.step2Highlight1",
      "pulse.adminOverview.step2Highlight2",
      "pulse.adminOverview.step2Highlight3",
    ],
    ctaKey: "pulse.adminOverview.step2Cta",
    ctaTo: "/admin/servers",
    icon: Server,
  },
  {
    titleKey: "pulse.adminOverview.step3Title",
    subtitleKey: "pulse.adminOverview.step3Subtitle",
    descKey: "pulse.adminOverview.step3Desc",
    highlightKeys: [
      "pulse.adminOverview.step3Highlight1",
      "pulse.adminOverview.step3Highlight2",
      "pulse.adminOverview.step3Highlight3",
    ],
    ctaKey: "pulse.adminOverview.step3Cta",
    ctaTo: "/admin/uptime",
    icon: Activity,
  },
  {
    titleKey: "pulse.adminOverview.step4Title",
    subtitleKey: "pulse.adminOverview.step4Subtitle",
    descKey: "pulse.adminOverview.step4Desc",
    highlightKeys: [
      "pulse.adminOverview.step4Highlight1",
      "pulse.adminOverview.step4Highlight2",
      "pulse.adminOverview.step4Highlight3",
    ],
    ctaKey: "pulse.adminOverview.step4Cta",
    ctaTo: "/admin/subscriptions",
    icon: Globe,
  },
];

export default function AdminOverviewPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.toLowerCase().startsWith("zh");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [onboarding, setOnboarding] = useState<AdminOnboardingState | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [dbSize, setDbSize] = useState<DatabaseSizePayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [guideOpen, setGuideOpen] = useState(false);
  const [guideStep, setGuideStep] = useState(0);
  const [savingGuide, setSavingGuide] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [obRes, ovRes, dbRes] = await Promise.all([
        fetchAdminOnboarding().catch(() => null),
        fetchOverview(24).catch(() => null),
        api.getData<DatabaseSizePayload>("/api/admin/database/size").catch(() => null),
      ]);
      if (obRes) {
        setOnboarding(obRes);
        setGuideStep(
          Math.max(0, Math.min(WALKTHROUGH_STEP_DEFS.length - 1, obRes.current_step || 0)),
        );
      }
      if (ovRes) setOverview(ovRes);
      if (dbRes) setDbSize(dbRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get("guide") === "1") {
      setGuideOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("guide");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const handler = () => {
      setGuideStep(0);
      setGuideOpen(true);
    };
    window.addEventListener(PULSE_ONBOARDING_EVENT, handler);
    return () => window.removeEventListener(PULSE_ONBOARDING_EVENT, handler);
  }, []);

  const persistOnboarding = async (
    payload: { completed?: boolean; dismissed?: boolean; current_step?: number; reset?: boolean },
    silent = false,
  ) => {
    setSavingGuide(true);
    try {
      const updated = await updateAdminOnboarding(payload);
      setOnboarding(updated);
      return updated;
    } catch (err) {
      if (!silent) {
        toast.error(err instanceof Error ? err.message : t("pulse.common.saveFailed"));
      }
      return null;
    } finally {
      setSavingGuide(false);
    }
  };

  const handleStepChange = (nextStep: number) => {
    const bounded = Math.max(0, Math.min(WALKTHROUGH_STEP_DEFS.length - 1, nextStep));
    setGuideStep(bounded);
    void persistOnboarding({ current_step: bounded }, true);
  };

  const handleCompleteGuide = async () => {
    const updated = await persistOnboarding({ completed: true, dismissed: true });
    if (updated) {
      setGuideOpen(false);
      toast.success(t("pulse.adminOverview.guideCompleted"));
    }
  };

  const handleDismissGuide = async () => {
    const updated = await persistOnboarding({ dismissed: true });
    if (updated) setGuideOpen(false);
  };

  const checklistItems = useMemo(() => {
    const counts = onboarding?.counts;
    const steps = onboarding?.steps;
    return [
      {
        key: "add_server",
        title: t("pulse.adminOverview.checkServerTitle"),
        detail:
          counts && counts.servers > 0
            ? t("pulse.adminOverview.checkServerDone", { count: counts.servers })
            : t("pulse.adminOverview.checkServerTodo"),
        done: Boolean(steps?.add_server),
        to: "/admin/servers",
        icon: Server,
      },
      {
        key: "add_uptime",
        title: t("pulse.adminOverview.checkUptimeTitle"),
        detail:
          counts && counts.uptime_monitors > 0
            ? t("pulse.adminOverview.checkUptimeDone", { count: counts.uptime_monitors })
            : t("pulse.adminOverview.checkUptimeTodo"),
        done: Boolean(steps?.add_uptime),
        to: "/admin/uptime",
        icon: Activity,
      },
      {
        key: "add_subscription",
        title: t("pulse.adminOverview.checkSubTitle"),
        detail:
          counts && counts.subscriptions > 0
            ? t("pulse.adminOverview.checkSubDone", {
                subs: counts.subscriptions,
                nodes: counts.subscription_nodes,
              })
            : t("pulse.adminOverview.checkSubTodo"),
        done: Boolean(steps?.add_subscription),
        to: "/admin/subscriptions",
        icon: Globe,
      },
      {
        key: "configure_alerts",
        title: t("pulse.adminOverview.checkAlertTitle"),
        detail: steps?.configure_alerts
          ? t("pulse.adminOverview.checkAlertDone")
          : t("pulse.adminOverview.checkAlertTodo"),
        done: Boolean(steps?.configure_alerts),
        to: "/admin/notification/channels",
        icon: Bell,
      },
    ];
  }, [onboarding, t]);

  const completedChecklistCount = checklistItems.filter((item) => item.done).length;
  const showChecklist =
    onboarding && !onboarding.completed && !onboarding.dismissed && completedChecklistCount < checklistItems.length;

  const probes = overview?.probes;
  const uptime = overview?.uptime;
  const subs = overview?.subscriptions;
  const events = overview?.recent_events ?? [];

  const activeWalkthrough = WALKTHROUGH_STEP_DEFS[guideStep] ?? WALKTHROUGH_STEP_DEFS[0];
  const WalkthroughIcon = activeWalkthrough.icon;

  return (
    <div className="space-y-4">
      {/* Motty Compact Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--mt-border)] pb-3">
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

      {/* Compact Quick-Start Strip (only when not yet completed/dismissed) */}
      {showChecklist && (
        <div className="rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-[13px] font-semibold text-[var(--mt-ink)]">
                {t("pulse.adminOverview.checklistTitle")}
              </span>
              <DesktopTag tone="neutral">
                {completedChecklistCount}/{checklistItems.length}
              </DesktopTag>
            </div>
            <div className="flex items-center gap-1.5">
              <DesktopButton
                size="xs"
                variant="ghost"
                onClick={() => void handleDismissGuide()}
                disabled={savingGuide}
              >
                {t("pulse.adminOverview.later")}
              </DesktopButton>
              <DesktopButton
                size="xs"
                onClick={() => void handleCompleteGuide()}
                disabled={savingGuide}
              >
                <Check className="h-3 w-3" />
                <span>{t("pulse.adminOverview.completeGuide")}</span>
              </DesktopButton>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {checklistItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className="group flex items-center justify-between gap-2 rounded-[7px] border border-[var(--mt-border)] bg-[var(--mt-panel)] px-3 py-2 no-underline transition-colors hover:border-[var(--mt-border-strong)] hover:bg-[var(--mt-row-hover)]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                        item.done
                          ? "bg-emerald-500 text-white"
                          : "bg-[var(--mt-card)] text-[var(--mt-muted)]"
                      }`}
                    >
                      {item.done ? <Check className="h-3 w-3" /> : <Icon className="h-3 w-3" />}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`truncate text-[12px] font-medium ${
                          item.done
                            ? "text-[var(--mt-subtle)] line-through"
                            : "text-[var(--mt-ink)]"
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="truncate text-[11px] text-[var(--mt-muted)]">
                        {item.detail}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-3 w-3 shrink-0 text-[var(--mt-subtle)] group-hover:translate-x-0.5" />
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 3-Domain Motty Summary Strips */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* 1. Server Probes */}
        <div
          onClick={() => navigate("/admin/servers")}
          className="group relative cursor-pointer overflow-hidden rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)] p-4 pl-5 transition-colors hover:border-[var(--mt-border-strong)]"
        >
          <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-blue-500" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--mt-muted)]">
              <Server className="h-3.5 w-3.5 text-blue-500" />
              {t("pulse.adminOverview.cardProbes")}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--mt-subtle)] transition-transform group-hover:translate-x-0.5" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <div className="font-mono text-[22px] font-semibold tracking-tight tabular-nums text-[var(--mt-ink)]">
              {probes ? `${probes.online} / ${probes.total}` : `${onboarding?.counts.servers ?? 0}`}
            </div>
            <div className="font-mono text-[12.5px] font-medium tabular-nums text-[var(--mt-muted)]">
              {probes ? `CPU ${probes.avg_cpu.toFixed(0)}% · RAM ${probes.avg_mem_percent.toFixed(0)}%` : "--"}
            </div>
          </div>
          <div className="mt-2 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
            {probes
              ? `↓ ${formatSpeed(probes.total_net_in_bps)}  ↑ ${formatSpeed(probes.total_net_out_bps)}`
              : t("pulse.adminOverview.waitingProbeData")}
          </div>
        </div>

        {/* 2. Uptime Monitors */}
        <div
          onClick={() => navigate("/admin/uptime")}
          className="group relative cursor-pointer overflow-hidden rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)] p-4 pl-5 transition-colors hover:border-[var(--mt-border-strong)]"
        >
          <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-emerald-500" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--mt-muted)]">
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              {t("pulse.adminOverview.cardUptime")}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--mt-subtle)] transition-transform group-hover:translate-x-0.5" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <div className="font-mono text-[22px] font-semibold tracking-tight tabular-nums text-[var(--mt-ink)]">
              {uptime
                ? `${uptime.up} / ${uptime.total_monitors}`
                : `${onboarding?.counts.uptime_monitors ?? 0}`}
            </div>
            <div className="font-mono text-[13px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {uptime ? `${uptime.overall_uptime_24h.toFixed(2)}%` : "--%"}
            </div>
          </div>
          <div className="mt-2 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
            {t("pulse.adminOverview.avgLatencyDown", {
              latency: uptime ? formatLatency(uptime.avg_latency_ms) : "--",
              down: uptime?.down ?? 0,
            })}
          </div>
        </div>

        {/* 3. Proxy Subscriptions */}
        <div
          onClick={() => navigate("/admin/subscriptions")}
          className="group relative cursor-pointer overflow-hidden rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)] p-4 pl-5 transition-colors hover:border-[var(--mt-border-strong)]"
        >
          <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-violet-500" />
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--mt-muted)]">
              <Globe className="h-3.5 w-3.5 text-violet-500" />
              {t("pulse.adminOverview.cardSubs")}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--mt-subtle)] transition-transform group-hover:translate-x-0.5" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <div className="font-mono text-[22px] font-semibold tracking-tight tabular-nums text-[var(--mt-ink)]">
              {subs
                ? `${subs.available_nodes} / ${subs.total_nodes}`
                : `${onboarding?.counts.subscription_nodes ?? 0}`}
            </div>
            <div className="font-mono text-[12.5px] font-medium tabular-nums text-[var(--mt-muted)]">
              {subs
                ? `${isZh ? "纯净" : "Pure"} ${subs.pure_nodes} · ${isZh ? "住宅" : "Res"} ${subs.residential_nodes}`
                : "--"}
            </div>
          </div>
          <div className="mt-2 font-mono text-[11px] tabular-nums text-[var(--mt-subtle)]">
            {t("pulse.adminOverview.subSourceCount", {
              count: subs?.total_subscriptions ?? onboarding?.counts.subscriptions ?? 0,
            })}
            {subs && subs.avg_latency_ms > 0 ? ` · avg ${Math.round(subs.avg_latency_ms)}ms` : ""}
          </div>
        </div>
      </div>

      {/* Live Dense Workspace Previews (fills the workbench with actionable live data) */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        {/* Live Probes List */}
        <section className="flex flex-col rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)]">
          <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
            <span className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
              {isZh ? "探针节点速览" : "Active Hosts"}
            </span>
            <Link
              to="/admin/servers"
              className="text-[11.5px] font-medium text-[var(--mt-muted)] no-underline hover:text-[var(--mt-ink)]"
            >
              {t("pulse.common.manage")} →
            </Link>
          </div>
          <div className="space-y-1.5 p-2.5">
            {(probes?.top_nodes ?? []).length > 0 ? (
              probes!.top_nodes.slice(0, 5).map((node) => (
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
              ))
            ) : (
              <div className="py-7 text-center text-[12px] text-[var(--mt-subtle)]">
                {isZh ? "暂无服务器探针节点" : "No server probes yet"}
              </div>
            )}
          </div>
        </section>

        {/* Live Uptime Monitors List */}
        <section className="flex flex-col rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)]">
          <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
            <span className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
              {isZh ? "服务可用性速览" : "Uptime Monitors"}
            </span>
            <Link
              to="/admin/uptime"
              className="text-[11.5px] font-medium text-[var(--mt-muted)] no-underline hover:text-[var(--mt-ink)]"
            >
              {t("pulse.common.manage")} →
            </Link>
          </div>
          <div className="space-y-1.5 p-2.5">
            {(uptime?.top_monitors ?? []).length > 0 ? (
              uptime!.top_monitors.slice(0, 5).map((mon) => (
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
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {mon.uptime_24h.toFixed(1)}%
                      </span>
                    </span>
                  </div>
                  <div className="flex h-2 items-center gap-[2px]">
                    {(mon.recent_beats ?? []).slice(-28).map((b, i) => (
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
              ))
            ) : (
              <div className="py-7 text-center text-[12px] text-[var(--mt-subtle)]">
                {isZh ? "暂无服务监控项" : "No uptime monitors yet"}
              </div>
            )}
          </div>
        </section>

        {/* Subscriptions Health List */}
        <section className="flex flex-col rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)]">
          <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
            <span className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
              {isZh ? "订阅与节点健康" : "Subscription Sources"}
            </span>
            <Link
              to="/admin/subscriptions"
              className="text-[11.5px] font-medium text-[var(--mt-muted)] no-underline hover:text-[var(--mt-ink)]"
            >
              {t("pulse.common.manage")} →
            </Link>
          </div>
          <div className="space-y-1.5 p-2.5">
            {(subs?.items ?? []).length > 0 ? (
              subs!.items.slice(0, 5).map((sub) => (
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
              ))
            ) : (
              <div className="py-7 text-center text-[12px] text-[var(--mt-subtle)]">
                {isZh ? "暂无代理订阅源" : "No proxy subscriptions yet"}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Row: Events & Local Storage */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
            <h2 className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
              {t("pulse.adminOverview.recentEvents")}
            </h2>
            <Link
              to="/admin/logs"
              className="text-[11.5px] font-medium text-[var(--mt-muted)] no-underline hover:text-[var(--mt-ink)]"
            >
              {t("pulse.adminOverview.auditLogs")} →
            </Link>
          </div>

          <div className="divide-y divide-[var(--mt-border)] px-3.5">
            {events.length > 0 ? (
              events.slice(0, 6).map((evt) => {
                const dotColor =
                  evt.severity === "error"
                    ? "bg-rose-500"
                    : evt.severity === "warning"
                      ? "bg-amber-500"
                      : "bg-emerald-500";
                return (
                  <div
                    key={evt.id}
                    className="flex items-center justify-between gap-3 py-2"
                  >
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
              })
            ) : (
              <div className="py-7 text-center text-[12px] text-[var(--mt-subtle)]">
                {t("pulse.overview.noEvents")}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-[9px] border border-[var(--mt-border)] bg-[var(--mt-card)] lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-3.5 py-2.5">
            <div className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-[var(--mt-muted)]" />
              <h2 className="text-[12.5px] font-semibold text-[var(--mt-ink)]">
                {t("pulse.adminOverview.storageTitle")}
              </h2>
            </div>
            <Link
              to="/admin/settings/metrics"
              className="text-[11.5px] font-medium text-blue-600 no-underline hover:underline dark:text-blue-400"
            >
              {t("pulse.adminOverview.maintenanceLink")}
            </Link>
          </div>

          <div className="space-y-2 p-3.5 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="text-[var(--mt-muted)]">{t("pulse.adminOverview.mainDb")}</span>
              <span className="font-mono tabular-nums text-[var(--mt-ink)]">
                {dbSize?.main?.driver || "sqlite"} ·{" "}
                {dbSize?.main?.size != null ? formatBytes(dbSize.main.size) : "--"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--mt-muted)]">{t("pulse.adminOverview.metricDb")}</span>
              <span className="font-mono tabular-nums text-[var(--mt-ink)]">
                {dbSize?.monitoring?.driver || "sqlite"} ·{" "}
                {dbSize?.monitoring?.size != null ? formatBytes(dbSize.monitoring.size) : "--"}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--mt-border)] pt-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--mt-ink)]">
                <HardDrive className="h-3.5 w-3.5 text-[var(--mt-muted)]" />
                {t("pulse.adminOverview.localTotal")}
              </span>
              <span className="font-mono font-semibold tabular-nums text-[var(--mt-ink)]">
                {dbSize?.local_total != null ? formatBytes(dbSize.local_total) : "--"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* On-demand Interactive Walkthrough Modal (triggered from top toolbar) */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-[2px]"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-[12px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--mt-border)] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <Compass className="h-4 w-4 text-emerald-500" />
                <div>
                  <div className="text-[13.5px] font-semibold text-[var(--mt-ink)]">
                    {t("pulse.adminOverview.modalTitle")}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--mt-muted)]">
                    {t("pulse.adminOverview.modalStep", {
                      current: guideStep + 1,
                      total: WALKTHROUGH_STEP_DEFS.length,
                    })}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="rounded p-1 text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] hover:text-[var(--mt-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5 border-b border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-5 py-2">
              {WALKTHROUGH_STEP_DEFS.map((s, idx) => (
                <button
                  key={s.titleKey}
                  type="button"
                  onClick={() => handleStepChange(idx)}
                  className={`h-1 rounded-full transition-colors ${
                    idx === guideStep
                      ? "bg-[var(--mt-ink)]"
                      : idx < guideStep
                        ? "bg-emerald-500"
                        : "bg-[var(--mt-border-strong)]"
                  }`}
                />
              ))}
            </div>

            <div className="space-y-3.5 px-5 py-5">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--mt-border)] bg-[var(--mt-panel)]">
                  <WalkthroughIcon className="h-4 w-4 text-[var(--mt-ink)]" />
                </div>
                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--mt-ink)]">
                    {t(activeWalkthrough.titleKey)}
                  </h3>
                  <p className="text-[12px] text-[var(--mt-muted)]">
                    {t(activeWalkthrough.subtitleKey)}
                  </p>
                </div>
              </div>

              <p className="text-[12.5px] leading-relaxed text-[var(--mt-ink)]/90">
                {t(activeWalkthrough.descKey)}
              </p>

              <div className="space-y-1.5 rounded-[8px] border border-[var(--mt-border)] bg-[var(--mt-panel)] p-3">
                {activeWalkthrough.highlightKeys.map((ptKey) => (
                  <div key={ptKey} className="flex items-start gap-2 text-[12px]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="text-[var(--mt-ink)]">{t(ptKey)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mt-border)] bg-[var(--mt-card-subtle)] px-5 py-3">
              <DesktopButton
                size="xs"
                variant="ghost"
                onClick={() => void handleDismissGuide()}
                disabled={savingGuide}
              >
                {t("pulse.adminOverview.later")}
              </DesktopButton>

              <div className="flex items-center gap-1.5">
                {guideStep > 0 && (
                  <DesktopButton size="xs" onClick={() => handleStepChange(guideStep - 1)}>
                    {t("pulse.adminOverview.prevStep")}
                  </DesktopButton>
                )}
                <DesktopButton
                  size="xs"
                  onClick={() => {
                    void persistOnboarding({ current_step: guideStep }, true);
                    setGuideOpen(false);
                    navigate(activeWalkthrough.ctaTo);
                  }}
                >
                  <span>{t(activeWalkthrough.ctaKey)}</span>
                  <ArrowRight className="h-3 w-3" />
                </DesktopButton>
                {guideStep < WALKTHROUGH_STEP_DEFS.length - 1 ? (
                  <DesktopButton
                    size="xs"
                    variant="primary"
                    onClick={() => handleStepChange(guideStep + 1)}
                  >
                    <span>{t("pulse.adminOverview.nextStep")}</span>
                    <ArrowRight className="h-3 w-3" />
                  </DesktopButton>
                ) : (
                  <DesktopButton
                    size="xs"
                    variant="primary"
                    disabled={savingGuide}
                    onClick={() => void handleCompleteGuide()}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{t("pulse.adminOverview.completeGuide")}</span>
                  </DesktopButton>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
