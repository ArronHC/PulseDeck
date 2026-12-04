import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ChevronRight,
  Ellipsis,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  checkUptimeMonitor,
  createKumaSource,
  createUptimeMonitor,
  deleteKumaSource,
  deleteUptimeMonitor,
  fetchUptimeIncidents,
  fetchUptimeSummary,
  formatLatency,
  formatRelativeTime,
  listKumaSources,
  syncKumaSource,
  updateUptimeMonitor,
} from "@/lib/hubApi";
import type {
  KumaSource,
  UptimeIncident,
  UptimeMonitor,
  UptimeMonitorPayload,
  UptimeSummaryData,
} from "@/types/hub";
import { HeartbeatStrip } from "@/components/hub/HubUi";
import { DesktopAccentRow, DesktopButton, DesktopFilterPills, DesktopFooterStatus, DesktopGroupHeader, DesktopSearchInput, DesktopTag, DesktopToolbar } from "@/components/desktop/DesktopPrimitives";
import { DesktopContextMenu, useDesktopContextMenu, type ContextMenuItem } from "@/components/desktop/DesktopContextMenu";
import { toast } from "sonner";

const DEFAULT_FORM: UptimeMonitorPayload = {
  name: "",
  group: "默认分组",
  type: "http",
  target: "",
  keyword: "",
  interval_sec: 60,
  timeout_sec: 10,
  enabled: true,
};

function monitorStatus(monitor: UptimeMonitor) {
  if (!monitor.enabled) return "paused";
  if (monitor.status === 1) return "up";
  if (monitor.status === 0) return "down";
  return "pending";
}

export default function UptimeManagePage() {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const { menu, openContextMenu, closeContextMenu } = useDesktopContextMenu();
  const [summary, setSummary] = useState<UptimeSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [incidents, setIncidents] = useState<UptimeIncident[] | null>(null);
  const [selectedMonitor, setSelectedMonitor] = useState<number | null>(null);
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selectedGroup, setSelectedGroup] = useState("all");
  const [busyActionId, setBusyActionId] = useState<number | null>(null);

  // Create / Edit Monitor Modal
  const [monitorModalOpen, setMonitorModalOpen] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState<UptimeMonitor | null>(null);
  const [form, setForm] = useState<UptimeMonitorPayload>(DEFAULT_FORM);
  const [savingMonitor, setSavingMonitor] = useState(false);

  // Kuma Sync Modal
  const [kumaModalOpen, setKumaModalOpen] = useState(false);
  const [kumaSources, setKumaSources] = useState<KumaSource[]>([]);
  const [kumaForm, setKumaForm] = useState({
    name: "",
    base_url: "",
    slug: "",
    enabled: true,
  });
  const [kumaBusy, setKumaBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, incidentsRes] = await Promise.all([
        fetchUptimeSummary(24),
        fetchUptimeIncidents(15).catch(() => null),
      ]);
      setSummary(sumRes);
      setIncidents(incidentsRes);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminUptime.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const groupName = useCallback((monitor: UptimeMonitor) => monitor.group?.trim() || t("pulse.common.defaultGroup"), [t]);
  const { groups, statusCounts } = useMemo(() => {
    const names = new Set<string>();
    const counts = { up: 0, down: 0, paused: 0, pending: 0 };
    for (const monitor of summary?.monitors ?? []) {
      names.add(groupName(monitor));
      counts[monitorStatus(monitor)]++;
    }
    return { groups: [...names].sort(), statusCounts: counts };
  }, [summary?.monitors, groupName]);

  const currentGroup = groups.some((group) => `group:${group}` === selectedGroup) ? selectedGroup : "all";
  const groupedMonitors = useMemo(() => {
    const query = search.trim().toLowerCase();
    const result = new Map<string, UptimeMonitor[]>();
    for (const monitor of summary?.monitors ?? []) {
      const group = groupName(monitor);
      if (currentGroup !== "all" && currentGroup !== `group:${group}`) continue;
      if (selectedStatus !== "all" && selectedStatus !== monitorStatus(monitor)) continue;
      if (query && !`${monitor.name} ${monitor.target} ${group} ${monitor.type} ${monitor.source}`.toLowerCase().includes(query)) continue;
      const members = result.get(group);
      if (members) members.push(monitor);
      else result.set(group, [monitor]);
    }
    return result;
  }, [summary?.monitors, groupName, currentGroup, selectedStatus, search]);

  const openCreateModal = () => {
    setEditingMonitor(null);
    setForm({ ...DEFAULT_FORM, group: t("pulse.common.defaultGroup") });
    setMonitorModalOpen(true);
  };

  const openEditModal = (mon: UptimeMonitor) => {
    setEditingMonitor(mon);
    setForm({
      name: mon.name,
      group: mon.group || t("pulse.common.defaultGroup"),
      type: mon.type || "http",
      target: mon.target,
      keyword: mon.keyword || "",
      interval_sec: mon.interval_sec || 60,
      timeout_sec: mon.timeout_sec || 10,
      enabled: mon.enabled,
    });
    setMonitorModalOpen(true);
  };

  const handleSaveMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.target.trim()) {
      toast.error(t("pulse.adminUptime.nameTargetRequired"));
      return;
    }
    setSavingMonitor(true);
    try {
      if (editingMonitor) {
        await updateUptimeMonitor(editingMonitor.id, form);
        toast.success(t("pulse.adminUptime.updated"));
      } else {
        await createUptimeMonitor(form);
        toast.success(t("pulse.adminUptime.created"));
      }
      setMonitorModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.common.saveFailed"));
    } finally {
      setSavingMonitor(false);
    }
  };

  const handleCheckNow = async (id: number) => {
    setBusyActionId(id);
    try {
      await checkUptimeMonitor(id);
      toast.success(t("pulse.adminUptime.checkedNow"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminUptime.checkFailed"));
    } finally {
      setBusyActionId(null);
    }
  };

  const handleToggleEnabled = async (mon: UptimeMonitor) => {
    setBusyActionId(mon.id);
    try {
      await updateUptimeMonitor(mon.id, {
        name: mon.name,
        group: mon.group || t("pulse.common.defaultGroup"),
        type: mon.type || "http",
        target: mon.target,
        keyword: mon.keyword || "",
        interval_sec: mon.interval_sec || 60,
        timeout_sec: mon.timeout_sec || 10,
        enabled: !mon.enabled,
      });
      toast.success(mon.enabled ? t("pulse.adminUptime.paused") : t("pulse.adminUptime.resumed"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminUptime.toggleFailed"));
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteMonitor = async (mon: UptimeMonitor) => {
    if (!window.confirm(t("pulse.adminUptime.confirmDelete", { name: mon.name }))) return;
    setBusyActionId(mon.id);
    try {
      await deleteUptimeMonitor(mon.id);
      toast.success(t("pulse.adminUptime.deleted"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.common.deleteFailed"));
    } finally {
      setBusyActionId(null);
    }
  };

  const openKumaModal = async () => {
    setKumaModalOpen(true);
    setKumaBusy(true);
    try {
      const list = await listKumaSources();
      setKumaSources(Array.isArray(list) ? list : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminUptime.kumaLoadFailed"));
    } finally {
      setKumaBusy(false);
    }
  };

  const handleAddKuma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kumaForm.name.trim() || !kumaForm.base_url.trim() || !kumaForm.slug.trim()) {
      toast.error(t("pulse.adminUptime.kumaFormRequired"));
      return;
    }
    setKumaBusy(true);
    try {
      await createKumaSource(kumaForm);
      setKumaForm({ name: "", base_url: "", slug: "", enabled: true });
      const list = await listKumaSources();
      setKumaSources(Array.isArray(list) ? list : []);
      toast.success(t("pulse.adminUptime.kumaAdded"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.common.addFailed"));
    } finally {
      setKumaBusy(false);
    }
  };

  const handleSyncKuma = async (id: number) => {
    setKumaBusy(true);
    try {
      await syncKumaSource(id);
      const list = await listKumaSources();
      setKumaSources(Array.isArray(list) ? list : []);
      await loadAll();
      toast.success(t("pulse.adminUptime.kumaSynced"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminUptime.syncFailed"));
    } finally {
      setKumaBusy(false);
    }
  };

  const handleDeleteKuma = async (id: number) => {
    setKumaBusy(true);
    try {
      await deleteKumaSource(id);
      setKumaSources((prev) => prev.filter((item) => item.id !== id));
      await loadAll();
      toast.success(t("pulse.adminUptime.kumaDeleted"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminUptime.removeFailed"));
    } finally {
      setKumaBusy(false);
    }
  };

  const toggleGroup = (name: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    return next;
  });

  const monitorActions = (mon: UptimeMonitor): ContextMenuItem[] => {
    const busy = busyActionId !== null;
    return [
      { id: "check", label: t("pulse.adminUptime.checkNowTitle"), icon: Play, disabled: busy, onSelect: () => void handleCheckNow(mon.id) },
      ...(mon.source === "kuma" ? [] : [
        {
          id: "toggle",
          label: t(mon.enabled ? "pulse.adminUptime.pauseTitle" : "pulse.adminUptime.resumeTitle"),
          icon: mon.enabled ? Pause : Play,
          disabled: busy,
          onSelect: () => void handleToggleEnabled(mon),
        },
        { id: "edit", label: t("pulse.common.edit"), icon: Pencil, disabled: busy, onSelect: () => openEditModal(mon) },
      ]),
      { id: "delete", label: t("pulse.common.delete"), icon: Trash2, dividerBefore: true, danger: true, disabled: busy, onSelect: () => void handleDeleteMonitor(mon) },
    ];
  };

  const columnLayout = "grid grid-cols-[minmax(12rem,1.15fr)_4rem_9rem_minmax(18rem,1fr)_7.5rem] items-center gap-x-3";
  const total = summary?.monitors.length ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <DesktopToolbar
        className="shrink-0"
        left={<DesktopSearchInput value={search} onChange={setSearch} placeholder={t("pulse.adminUptime.searchPlaceholder")} className="min-w-40 max-w-md flex-1" />}
        right={
          <>
            <DesktopButton onClick={() => void loadAll()} disabled={loading} title={t("pulse.common.refresh")} aria-label={t("pulse.common.refresh")}>
              <RefreshCw size={14} className={loading ? "animate-spin" : undefined} />
            </DesktopButton>
            <DesktopButton onClick={() => void openKumaModal()}>
              <Activity size={14} />
              {t("pulse.adminUptime.kumaSourcesBtn")}
            </DesktopButton>
            <DesktopButton variant="primary" onClick={openCreateModal}>
              <Plus size={14} />
              {t("pulse.adminUptime.newMonitorBtn")}
            </DesktopButton>
          </>
        }
      />
      <DesktopFilterPills
        className="shrink-0"
        activeKey={selectedStatus}
        onChange={setSelectedStatus}
        items={[
          { key: "all", label: t("common.all"), count: total },
          { key: "up", label: t("pulse.adminUptime.up", zh ? "在线" : "Up"), count: statusCounts.up },
          { key: "down", label: t("pulse.adminUptime.statDown"), count: statusCounts.down },
          { key: "paused", label: t("pulse.adminUptime.statPaused"), count: statusCounts.paused },
        ]}
        right={groups.length > 1 && (
          <select
            aria-label={t("common.group")}
            value={currentGroup}
            onChange={(event) => setSelectedGroup(event.target.value)}
            className="h-7 max-w-44 rounded-md border border-[var(--mt-border)] bg-[var(--mt-card)] px-2 text-xs"
          >
            <option value="all">{t("pulse.adminUptime.allGroups", zh ? "所有分组" : "All groups")}</option>
            {groups.map((group) => <option key={group} value={`group:${group}`}>{group}</option>)}
          </select>
        )}
      />

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-3" aria-busy={loading}>
        <details className="group mb-2 rounded-md border border-[var(--mt-border)] bg-[var(--mt-card-subtle)] text-xs">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-1.5 font-medium text-[var(--mt-muted)] hover:text-[var(--mt-ink)]">
            <ChevronRight size={14} className="transition-transform group-open:rotate-90" />
            {t("pulse.uptime.incidentsTitle")}
            <span className="font-mono tabular-nums">{incidents?.length ?? "—"}</span>
          </summary>
          {incidents?.length ? (
            <ol className="max-h-44 divide-y divide-[var(--mt-border)] overflow-auto border-t border-[var(--mt-border)]">
              {incidents.map((incident) => (
                <li key={incident.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                  <DesktopTag tone={incident.status === "resolved" ? "green" : "rose"}>
                    {t(incident.status === "resolved" ? "pulse.uptime.resolved" : "pulse.uptime.ongoing")}
                  </DesktopTag>
                  <span className="font-medium">{incident.monitor_name}</span>
                  <time dateTime={incident.started_at} className="font-mono text-[11px] tabular-nums text-[var(--mt-muted)]" title={incident.started_at}>
                    {formatRelativeTime(incident.started_at)}
                  </time>
                  {incident.message && <span className="min-w-0 flex-1 truncate text-[var(--mt-muted)]" title={incident.message}>{incident.message}</span>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="border-t border-[var(--mt-border)] px-3 py-2 text-[var(--mt-muted)]">
              {incidents ? t("pulse.uptime.noIncidents") : loading ? t("pulse.uptime.connecting") : t("pulse.uptime.incidentsFailed", zh ? "无法加载事件" : "Incident history unavailable")}
            </p>
          )}
        </details>

        {total === 0 && !loading ? (
          <div className="flex max-w-md items-start gap-3 py-6">
            <Activity size={18} className="shrink-0 text-[var(--mt-muted)]" />
            <div>
              <h2 className="text-sm font-semibold">{t("pulse.adminUptime.emptyTitle")}</h2>
              <p className="mt-1 text-xs text-[var(--mt-muted)]">{t("pulse.adminUptime.emptyDesc")}</p>
            </div>
          </div>
        ) : groupedMonitors.size === 0 && !loading ? (
          <p className="py-6 text-xs text-[var(--mt-muted)]">{t("pulse.adminUptime.noMatches", zh ? "没有符合条件的监控项" : "No monitors match your filters")}</p>
        ) : groupedMonitors.size > 0 && (
          <div className="min-w-[55rem]">
            <div className={`${columnLayout} border-b border-[var(--mt-border)] px-3 py-1.5 text-[11px] font-medium uppercase text-[var(--mt-muted)]`}>
              <span>{t("pulse.adminUptime.colNameTarget")}</span>
              <span>{t("pulse.adminUptime.colInterval")}</span>
              <span>{t("pulse.adminUptime.colUptimeLatency")}</span>
              <span>{t("pulse.adminUptime.colRecentBeats")}</span>
              <span className="text-right">{t("pulse.adminUptime.colActions")}</span>
            </div>
            {[...groupedMonitors].map(([group, monitors]) => (
              <section key={group} className="mb-2">
                <DesktopGroupHeader title={group} count={monitors.length} collapsed={collapsed.has(group)} onToggle={() => toggleGroup(group)} />
                {!collapsed.has(group) && (
                  <div className="space-y-1">
                    {monitors.map((mon) => {
                      const status = monitorStatus(mon);
                      const tone = status === "up" ? "green" : status === "down" ? "rose" : "amber";
                      const statusLabel = status === "pending" ? t("pulse.adminUptime.pending", zh ? "待检测" : "Pending") :
                        status === "up" ? t("pulse.adminUptime.up", zh ? "在线" : "Up") :
                        t(status === "down" ? "pulse.adminUptime.statDown" : "pulse.adminUptime.statPaused");
                      return (
                        <DesktopAccentRow
                          key={mon.id}
                          tone={tone}
                          selected={selectedMonitor === mon.id}
                          onClick={() => setSelectedMonitor(mon.id)}
                          onContextMenu={(event) => {
                            setSelectedMonitor(mon.id);
                            openContextMenu(event, monitorActions(mon));
                          }}
                          className="min-h-11 cursor-default px-3 py-1"
                        >
                          <div className={`${columnLayout} w-full`}>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[13px] font-semibold" title={mon.name}>{mon.name}</span>
                                <DesktopTag className="shrink-0 font-mono uppercase">{mon.type}</DesktopTag>
                                {mon.source === "kuma" && <DesktopTag tone="blue" className="shrink-0">Kuma</DesktopTag>}
                              </div>
                              <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--mt-muted)]" title={mon.target}>{mon.target || "—"}</div>
                            </div>
                            <div className="font-mono text-[11px] tabular-nums text-[var(--mt-muted)]">{mon.interval_sec}s</div>
                            <div className="min-w-0 whitespace-nowrap font-mono text-[11px] tabular-nums">
                              <div className="flex gap-2">
                                <span className="font-semibold">{mon.uptime_24h.toFixed(2)}%</span>
                                <span className="text-[var(--mt-muted)]">{formatLatency(mon.last_latency_ms)}</span>
                              </div>
                              <div className="truncate text-[10px] text-[var(--mt-muted)]" title={mon.last_message || undefined}>{formatRelativeTime(mon.last_checked_at)}</div>
                            </div>
                            <HeartbeatStrip heartbeats={mon.heartbeats} slots={60} heightClass="h-3.5" />
                            <div className="flex shrink-0 items-center justify-end gap-1" onClick={(event) => event.stopPropagation()}>
                              <DesktopTag tone={tone} className="shrink-0">{statusLabel}</DesktopTag>
                              <DesktopButton variant="ghost" size="xs" title={t("pulse.adminUptime.checkNowTitle")} aria-label={t("pulse.adminUptime.checkNowTitle")}
                                disabled={busyActionId !== null}
                                onClick={() => void handleCheckNow(mon.id)}
                                className="px-1! opacity-100 pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                                <Play size={13} />
                              </DesktopButton>
                              <DesktopButton variant="ghost" size="xs" title={t("pulse.adminUptime.colActions")} aria-label={t("pulse.adminUptime.colActions")} aria-haspopup="menu"
                                className="px-1!"
                                onClick={(event) => {
                                  setSelectedMonitor(mon.id);
                                  openContextMenu(event, monitorActions(mon));
                                }}>
                                <Ellipsis size={14} />
                              </DesktopButton>
                            </div>
                          </div>
                        </DesktopAccentRow>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>

      <DesktopFooterStatus
        left={<span className="truncate font-mono tabular-nums">
          {t("pulse.adminUptime.statTotal")} {total} · {t("pulse.uptime.upCount", { count: statusCounts.up })} · {t("pulse.uptime.downCount", { count: statusCounts.down })} · {t("pulse.uptime.pausedCount", { count: statusCounts.paused })}
        </span>}
        right={<span className="whitespace-nowrap">{t("pulse.adminUptime.statUptime24h")} <b className="font-mono tabular-nums">{summary ? `${summary.overall_uptime.toFixed(2)}%` : "—"}</b></span>}
      />
      <DesktopContextMenu menu={menu} onClose={closeContextMenu} />

      {/* Create / Edit Monitor Modal */}
      {monitorModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-[2px]"
          onClick={() => setMonitorModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[var(--hub-border)] bg-[var(--hub-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--hub-border)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--hub-ink)]">
                {editingMonitor ? t("pulse.adminUptime.modalEditTitle") : t("pulse.adminUptime.modalNewTitle")}
              </h3>
              <button
                type="button"
                onClick={() => setMonitorModalOpen(false)}
                className="rounded p-1 text-[var(--hub-muted)] hover:text-[var(--hub-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMonitor} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                  {t("pulse.adminUptime.fieldName")}
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder={t("pulse.adminUptime.fieldNamePlaceholder")}
                  className="w-full rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-3 py-2 text-sm text-[var(--hub-ink)] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminUptime.fieldProtocol")}
                  </label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-3 py-2 text-sm text-[var(--hub-ink)]"
                  >
                    <option value="http">{t("pulse.adminUptime.protocolHttp")}</option>
                    <option value="keyword">{t("pulse.adminUptime.protocolKeyword")}</option>
                    <option value="tcp">{t("pulse.adminUptime.protocolTcp")}</option>
                    <option value="ping">{t("pulse.adminUptime.protocolPing")}</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminUptime.fieldGroup")}
                  </label>
                  <input
                    value={form.group}
                    onChange={(e) => setForm((f) => ({ ...f, group: e.target.value }))}
                    placeholder={t("pulse.adminUptime.fieldGroupPlaceholder")}
                    className="w-full rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-3 py-2 text-sm text-[var(--hub-ink)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                  {t("pulse.adminUptime.fieldTarget")}
                </label>
                <input
                  required
                  value={form.target}
                  onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))}
                  placeholder={
                    form.type === "tcp"
                      ? "1.2.3.4:443"
                      : form.type === "ping"
                        ? "1.1.1.1"
                        : "https://example.com"
                  }
                  className="w-full rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-3 py-2 font-mono text-sm text-[var(--hub-ink)]"
                />
              </div>

              {form.type === "keyword" && (
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminUptime.fieldKeyword")}
                  </label>
                  <input
                    value={form.keyword || ""}
                    onChange={(e) => setForm((f) => ({ ...f, keyword: e.target.value }))}
                    placeholder={t("pulse.adminUptime.fieldKeywordPlaceholder")}
                    className="w-full rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-3 py-2 text-sm text-[var(--hub-ink)]"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminUptime.fieldInterval")}
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={form.interval_sec}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        interval_sec: Number(e.target.value) || 60,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-3 py-2 font-mono text-sm text-[var(--hub-ink)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminUptime.fieldTimeout")}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.timeout_sec}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        timeout_sec: Number(e.target.value) || 10,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-3 py-2 font-mono text-sm text-[var(--hub-ink)]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                />
                <span className="text-[var(--hub-ink)]">{t("pulse.adminUptime.fieldEnabled")}</span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setMonitorModalOpen(false)}
                  className="rounded-lg border border-[var(--hub-border)] px-3 py-1.5 text-xs font-medium text-[var(--hub-ink)]"
                >
                  {t("pulse.common.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingMonitor}
                  className="rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {savingMonitor ? t("pulse.common.saving") : t("pulse.common.save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* External Uptime Kuma Sync Modal */}
      {kumaModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-[2px]"
          onClick={() => setKumaModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-[var(--hub-border)] bg-[var(--hub-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--hub-border)] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--hub-ink)]">
                  {t("pulse.adminUptime.kumaModalTitle")}
                </h3>
                <p className="text-xs text-[var(--hub-muted)]">
                  {t("pulse.adminUptime.kumaModalDesc")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKumaModalOpen(false)}
                className="rounded p-1 text-[var(--hub-muted)] hover:text-[var(--hub-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleAddKuma}
              className="mt-4 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3"
            >
              <input
                required
                placeholder={t("pulse.adminUptime.kumaNamePlaceholder")}
                value={kumaForm.name}
                onChange={(e) => setKumaForm((f) => ({ ...f, name: e.target.value }))}
                className="rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-2.5 py-2 text-[var(--hub-ink)]"
              />
              <input
                required
                placeholder="https://status.example.com"
                value={kumaForm.base_url}
                onChange={(e) =>
                  setKumaForm((f) => ({ ...f, base_url: e.target.value }))
                }
                className="rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-2.5 py-2 font-mono text-[var(--hub-ink)]"
              />
              <div className="flex gap-2">
                <input
                  required
                  placeholder={t("pulse.adminUptime.kumaSlugPlaceholder")}
                  value={kumaForm.slug}
                  onChange={(e) => setKumaForm((f) => ({ ...f, slug: e.target.value }))}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] px-2.5 py-2 font-mono text-[var(--hub-ink)]"
                />
                <button
                  type="submit"
                  disabled={kumaBusy}
                  className="shrink-0 rounded-lg bg-zinc-900 px-3 py-2 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {t("pulse.common.add")}
                </button>
              </div>
            </form>

            <div className="mt-4 max-h-60 divide-y divide-[var(--hub-border)] overflow-y-auto rounded-lg border border-[var(--hub-border)]">
              {kumaSources.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--hub-muted)]">
                  {t("pulse.adminUptime.kumaEmpty")}
                </div>
              ) : (
                kumaSources.map((src) => (
                  <div
                    key={src.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--hub-ink)]">{src.name}</div>
                      <div className="truncate font-mono text-[11px] text-[var(--hub-muted)]">
                        {src.base_url}/status/{src.slug}
                      </div>
                      {src.last_error && (
                        <div className="text-[11px] text-rose-500">{src.last_error}</div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={kumaBusy}
                        onClick={() => void handleSyncKuma(src.id)}
                        className="rounded-md border border-[var(--hub-border)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--hub-canvas)]"
                      >
                        {t("pulse.common.sync")}
                      </button>
                      <button
                        type="button"
                        disabled={kumaBusy}
                        onClick={() => void handleDeleteKuma(src.id)}
                        className="rounded-md p-1 text-[var(--hub-muted)] hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
