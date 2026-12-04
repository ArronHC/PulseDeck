import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  AlertTriangle,
  ChevronRight,
  Download,
  Ellipsis,
  Power,
  Gauge,
  Globe,
  Info,
  LoaderCircle,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  checkIPPureNow,
  createSubscription,
  deleteSubscription,
  fetchAdminIPPureSelf,
  fetchAdminSubscriptionNodes,
  fetchAdminSubscriptions,
  fetchSubscriptionCapabilities,
  formatExpiryCountdown,
  formatLatency,
  formatRelativeTime,
  formatTestMethod,
  getFraudTier,
  getLatencyBadgeClass,
  patchSubscriptionNode,
  refreshSubscription,
  reportSpeedResults,
  streamTestSubscriptionSpeed,
  testSubscriptionPurity,
  updateSubscription,
} from "@/lib/hubApi";
import type {
  IPPureInfo,
  SubscriptionCapabilities,
  SubscriptionItem,
  SubscriptionNode,
} from "@/types/hub";
import { formatBytes } from "@/utils/unitHelper";
import { countryCodeToFlagEmoji } from "@/utils/regionCode";
import { runBrowserSpeedTests } from "@/lib/browserSpeedTest";
import { DesktopButton, DesktopFooterStatus, DesktopSearchInput, DesktopTag, DesktopToolbar } from "@/components/desktop/DesktopPrimitives";
import { DesktopContextMenu, useDesktopContextMenu, type ContextMenuItem } from "@/components/desktop/DesktopContextMenu";
import {
  defaultDirForField,
  type NodeSortField,
  NodeSortSelect,
  SortableTableHeader,
  type SortDirection,
  sortSubscriptionNodes,
} from "@/components/hub/NodeSortControls";
import { toast } from "sonner";

type SpeedTestModeOption =
  | "server_http"
  | "server_download"
  | "server_tcp"
  | "browser";

const SPEED_TEST_MODES: Array<{ value: SpeedTestModeOption; labelKey: string }> = [
  { value: "server_http", labelKey: "pulse.adminSubs.modeServerHttp" },
  { value: "server_tcp", labelKey: "pulse.adminSubs.modeServerTcp" },
  { value: "server_download", labelKey: "pulse.adminSubs.modeServerDownload" },
  { value: "browser", labelKey: "pulse.adminSubs.modeClient" },
];

const formFieldClass = "w-full rounded-[7px] border border-[var(--mt-border-strong)] bg-[var(--mt-panel)] px-3 py-2 text-[var(--mt-ink)] placeholder:text-[var(--mt-muted)] focus:border-[var(--mt-muted)] focus:outline-none";

interface SpeedTestProgress {
  completed: number;
  total: number;
  ok: number;
  unknown: number;
  failed: number;
  modeLabel: string;
}

export default function SubscriptionsManagePage() {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const { menu, openContextMenu, closeContextMenu } = useDesktopContextMenu();
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [nodes, setNodes] = useState<SubscriptionNode[]>([]);
  const [ippureSelf, setIppureSelf] = useState<IPPureInfo | null>(null);
  const [capabilities, setCapabilities] = useState<SubscriptionCapabilities | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyGlobal, setBusyGlobal] = useState<string | null>(null);
  const [busyNodeId, setBusyNodeId] = useState<number | null>(null);

  // Speedtest state (default to real server proxy latency test)
  const [speedMode, setSpeedMode] = useState<SpeedTestModeOption>("server_http");
  const [testingNodeIds, setTestingNodeIds] = useState<Set<number>>(() => new Set());
  const [speedProgress, setSpeedProgress] = useState<SpeedTestProgress | null>(null);
  const speedAbortRef = useRef<AbortController | null>(null);

  // Filters & sorting
  const [selectedSubId, setSelectedSubId] = useState<string>("all");
  const [selectedProtocol, setSelectedProtocol] = useState<string>("all");
  const [selectedCountry, setSelectedCountry] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");
  const [sortBy, setSortBy] = useState<NodeSortField>("default");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");

  // IPPure live check
  const [proxyCheckUrl, setProxyCheckUrl] = useState<string>("");
  const [checkingPurity, setCheckingPurity] = useState<boolean>(false);
  const [liveCheckResult, setLiveCheckResult] = useState<IPPureInfo | null>(null);

  // IPPure node detail modal
  const [inspectedNode, setInspectedNode] = useState<SubscriptionNode | null>(null);

  // Add / Edit Subscription Modal
  const [subModalOpen, setSubModalOpen] = useState<boolean>(false);
  const [editingSub, setEditingSub] = useState<SubscriptionItem | null>(null);
  const [subMode, setSubMode] = useState<"url" | "manual">("url");
  const [subForm, setSubForm] = useState({
    name: "",
    url: "",
    raw_content: "",
    auto_update_hours: 12,
    auto_speed_hours: 6,
    auto_purity_hours: 24,
    expire_alert_days: 7,
    enabled: true,
  });
  const [savingSub, setSavingSub] = useState<boolean>(false);

  // Edit Node Geo Modal
  const [editingNode, setEditingNode] = useState<SubscriptionNode | null>(null);
  const [nodeGeoForm, setNodeGeoForm] = useState({
    country_code: "",
    city: "",
    lat: "",
    lng: "",
  });
  const [savingNodeGeo, setSavingNodeGeo] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [subsRes, nodesRes, selfRes, capRes] = await Promise.all([
        fetchAdminSubscriptions().catch(() => []),
        fetchAdminSubscriptionNodes().catch(() => []),
        fetchAdminIPPureSelf().catch(() => null),
        fetchSubscriptionCapabilities().catch(() => null),
      ]);
      setSubscriptions(Array.isArray(subsRes) ? subsRes : []);
      setNodes(Array.isArray(nodesRes) ? nodesRes : []);
      setIppureSelf(selfRes);
      setCapabilities(capRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    return () => {
      speedAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || event.isComposing) return;
      if (!searchRef.current || subModalOpen || inspectedNode || editingNode || menu) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [subModalOpen, inspectedNode, editingNode, menu]);

  const speedTesting = speedProgress !== null;

  const updateNodesAndSyncCounts = useCallback(
    (updater: (prev: SubscriptionNode[]) => SubscriptionNode[]) => {
      setNodes((prev) => {
        const next = updater(prev);
        const counts = new Map<number, number>();
        for (const node of next) {
          if (node.enabled && node.test_status === "ok") {
            counts.set(node.subscription_id, (counts.get(node.subscription_id) || 0) + 1);
          }
        }
        setSubscriptions((subs) =>
          subs.map((s) => ({
            ...s,
            available_count: (s.enabled && counts.get(s.id)) || 0,
          })),
        );
        return next;
      });
    },
    [],
  );

  const handleToggleSort = (column: NodeSortField) => {
    if (sortBy === column) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir(defaultDirForField(column));
    }
  };

  const protocols = useMemo(() => {
    const set = new Set<string>();
    for (const n of nodes) {
      if (n.protocol) set.add(n.protocol.toLowerCase());
    }
    return Array.from(set).sort();
  }, [nodes]);

  const countries = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of nodes) {
      if (n.country_code) {
        map.set(n.country_code.toUpperCase(), n.country_name || n.country_code);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [nodes]);

  const filteredNodes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const filtered = nodes.filter((n) => {
      if (selectedSubId !== "all" && String(n.subscription_id) !== selectedSubId) {
        return false;
      }
      if (
        selectedCountry !== "all" &&
        (n.country_code || "").toUpperCase() !== selectedCountry
      ) {
        return false;
      }
      if (
        selectedProtocol !== "all" &&
        (n.protocol || "").toLowerCase() !== selectedProtocol
      ) {
        return false;
      }
      if (q) {
        const hay = `${n.name} ${n.host} ${n.city} ${n.country_name} ${n.country_code} ${n.protocol} ${n.subscription_name} ${n.ippure?.ip || ""} ${n.ippure?.as_organization || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortSubscriptionNodes(filtered, sortBy, sortDir);
  }, [nodes, selectedSubId, selectedCountry, selectedProtocol, searchText, sortBy, sortDir]);

  const openAddModal = () => {
    setEditingSub(null);
    setSubMode("url");
    setSubForm({
      name: "",
      url: "",
      raw_content: "",
      auto_update_hours: 12,
      auto_speed_hours: 6,
      auto_purity_hours: 24,
      expire_alert_days: 7,
      enabled: true,
    });
    setSubModalOpen(true);
  };

  const openEditSubModal = (sub: SubscriptionItem) => {
    setEditingSub(sub);
    setSubMode(sub.source_type === "manual" ? "manual" : "url");
    setSubForm({
      name: sub.name,
      url: sub.url || "",
      raw_content: sub.raw_content || "",
      auto_update_hours: sub.auto_update_hours ?? 12,
      auto_speed_hours: sub.auto_speed_hours ?? 6,
      auto_purity_hours: sub.auto_purity_hours ?? 24,
      expire_alert_days: sub.expire_alert_days ?? 7,
      enabled: sub.enabled,
    });
    setSubModalOpen(true);
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subForm.name.trim()) {
      toast.error(t("pulse.adminSubs.nameRequired"));
      return;
    }
    if (!editingSub && subMode === "url" && !subForm.url.trim()) {
      toast.error(t("pulse.adminSubs.urlRequired"));
      return;
    }
    if (!editingSub && subMode === "manual" && !subForm.raw_content.trim()) {
      toast.error(t("pulse.adminSubs.nodesRequired"));
      return;
    }
    setSavingSub(true);
    try {
      if (editingSub) {
        await updateSubscription(editingSub.id, {
          name: subForm.name.trim(),
          url: subMode === "url" && subForm.url.trim() ? subForm.url.trim() : undefined,
          raw_content:
            subMode === "manual" && subForm.raw_content.trim()
              ? subForm.raw_content.trim()
              : undefined,
          auto_update_hours: subForm.auto_update_hours,
          auto_speed_hours: subForm.auto_speed_hours,
          auto_purity_hours: subForm.auto_purity_hours,
          expire_alert_days: subForm.expire_alert_days,
          enabled: subForm.enabled,
        });
        toast.success(t("pulse.adminSubs.subUpdated"));
      } else {
        await createSubscription({
          name: subForm.name.trim(),
          url: subMode === "url" ? subForm.url.trim() : undefined,
          raw_content: subMode === "manual" ? subForm.raw_content.trim() : undefined,
          auto_update_hours: subForm.auto_update_hours,
          auto_speed_hours: subForm.auto_speed_hours,
          auto_purity_hours: subForm.auto_purity_hours,
          expire_alert_days: subForm.expire_alert_days,
        });
        toast.success(t("pulse.adminSubs.subAdded"));
      }
      setSubModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.common.saveFailed"));
    } finally {
      setSavingSub(false);
    }
  };

  const handleRefreshAll = async () => {
    setBusyGlobal("refresh");
    try {
      const urlSubs = subscriptions.filter((s) => s.source_type === "url" && s.enabled);
      await Promise.all(urlSubs.map((s) => refreshSubscription(s.id)));
      toast.success(t("pulse.adminSubs.refreshedAll", { count: urlSubs.length }));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminSubs.refreshAllFailed"));
    } finally {
      setBusyGlobal(null);
    }
  };

  const handleStopSpeedtest = () => {
    speedAbortRef.current?.abort();
  };

  const handleStartSpeedtest = async ({
    subscriptionId,
    nodeIds,
    mode = speedMode,
  }: {
    subscriptionId?: number;
    nodeIds?: number[];
    mode?: SpeedTestModeOption;
  } = {}) => {
    if (speedAbortRef.current) return;
    const explicitIds = nodeIds && nodeIds.length > 0 ? new Set(nodeIds) : null;
    const enabledSubIds = new Set(
      subscriptions.filter((s) => s.enabled).map((s) => s.id),
    );
    const targets = nodes.filter((node) => {
      if (explicitIds) return explicitIds.has(node.id);
      if (subscriptionId !== undefined && node.subscription_id !== subscriptionId) {
        return false;
      }
      return node.enabled && enabledSubIds.has(node.subscription_id);
    });
    if (targets.length === 0) {
      toast.info(t("pulse.adminSubs.noNodesToTest"));
      return;
    }

    const controller = new AbortController();
    speedAbortRef.current = controller;
    const matchedMode = SPEED_TEST_MODES.find((m) => m.value === mode);
    const modeLabel = matchedMode ? t(matchedMode.labelKey) : t("pulse.adminSubs.speedtestLabel");

    setSpeedProgress({
      completed: 0,
      total: targets.length,
      ok: 0,
      unknown: 0,
      failed: 0,
      modeLabel,
    });

    let completed = 0;
    let okCount = 0;
    let unknownCount = 0;
    let failedCount = 0;
    let totalCount = targets.length;

    const recordResult = (id: number, status: string, current: number) => {
      setTestingNodeIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      completed = current;
      if (status === "ok") okCount += 1;
      else if (status === "unknown") unknownCount += 1;
      else failedCount += 1;
      setSpeedProgress({ completed, total: totalCount, ok: okCount, unknown: unknownCount, failed: failedCount, modeLabel });
    };

    try {
      setTestingNodeIds(new Set(targets.map((node) => node.id)));
      if (mode === "browser") {
        const results = await runBrowserSpeedTests(targets, {
          signal: controller.signal,
          onNodeResult: (result) => recordResult(result.node_id, result.test_status, completed + 1),
        });
        for (let index = 0; index < results.length; index += 1000) {
          try {
            const persisted = await reportSpeedResults(results.slice(index, index + 1000));
            const byId = new Map(persisted.map((node) => [node.id, node]));
            updateNodesAndSyncCounts((prev) => prev.map((node) => byId.get(node.id) ?? node));
          } catch {
            toast.warning(t("pulse.adminSubs.speedPartialSaveWarn"));
            break;
          }
        }
      } else {
        const serverMode = mode === "server_download" ? "download" : mode === "server_tcp" ? "tcp" : "http";
        await streamTestSubscriptionSpeed(
          { subscription_id: subscriptionId, node_ids: nodeIds, mode: serverMode, concurrency: 8 },
          {
            onStart: (ev) => {
              if (typeof ev.total === "number" && ev.total > 0) {
                totalCount = ev.total;
                setSpeedProgress((prev) => prev ? { ...prev, total: ev.total } : prev);
              }
            },
            onNode: (ev) => {
              const tested = ev.node;
              updateNodesAndSyncCounts((prev) => prev.map((node) => node.id === tested.id ? tested : node));
              if (ev.total > 0) totalCount = ev.total;
              recordResult(tested.id, tested.test_status, ev.completed);
            },
            onError: (ev) => toast.error(ev.message || t("pulse.adminSubs.streamError")),
            onDone: (ev) => {
              completed = ev.completed ?? completed;
              totalCount = ev.total ?? totalCount;
            },
          },
          controller.signal,
        );
      }

      if (controller.signal.aborted) {
        toast.info(
          unknownCount > 0
            ? t("pulse.adminSubs.speedStoppedWithUnknown", {
                completed,
                total: totalCount,
                ok: okCount,
                unknown: unknownCount,
              })
            : t("pulse.adminSubs.speedStopped", { completed, total: totalCount, ok: okCount }),
        );
      } else {
        toast.success(
          unknownCount > 0
            ? t("pulse.adminSubs.speedDoneWithUnknown", {
                ok: okCount,
                unknown: unknownCount,
                total: totalCount,
              })
            : t("pulse.adminSubs.speedDone", { ok: okCount, total: totalCount }),
        );
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        toast.info(
          unknownCount > 0
            ? t("pulse.adminSubs.speedStoppedWithUnknown", {
                completed,
                total: totalCount,
                ok: okCount,
                unknown: unknownCount,
              })
            : t("pulse.adminSubs.speedStopped", { completed, total: totalCount, ok: okCount }),
        );
      } else {
        toast.error(err instanceof Error ? err.message : t("pulse.adminSubs.speedFailed"));
      }
    } finally {
      speedAbortRef.current = null;
      setTestingNodeIds(new Set());
      setSpeedProgress(null);
    }
  };

  const handleGlobalPurity = async (subscriptionId?: number) => {
    setBusyGlobal("purity");
    try {
      await testSubscriptionPurity({
        subscription_id: subscriptionId,
      });
      toast.success(t("pulse.adminSubs.purityBatchDone"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminSubs.purityBatchFailed"));
    } finally {
      setBusyGlobal(null);
    }
  };

  const handleCheckSelfOrProxy = async () => {
    setCheckingPurity(true);
    try {
      const res = await checkIPPureNow({
        proxy_url: proxyCheckUrl.trim() || undefined,
      });
      setLiveCheckResult(res);
      if (!proxyCheckUrl.trim()) {
        setIppureSelf(res);
      }
      toast.success(t("pulse.adminSubs.purityCheckDone"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.adminSubs.purityCheckFailed"));
    } finally {
      setCheckingPurity(false);
    }
  };

  const openNodeGeoModal = (node: SubscriptionNode) => {
    setEditingNode(node);
    setNodeGeoForm({
      country_code: node.country_code || "",
      city: node.city || "",
      lat: node.lat ? String(node.lat) : "",
      lng: node.lng ? String(node.lng) : "",
    });
  };

  const handleSaveNodeGeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNode) return;
    setSavingNodeGeo(true);
    try {
      const latNum = nodeGeoForm.lat.trim() ? Number(nodeGeoForm.lat) : undefined;
      const lngNum = nodeGeoForm.lng.trim() ? Number(nodeGeoForm.lng) : undefined;
      await patchSubscriptionNode(editingNode.id, {
        country_code: nodeGeoForm.country_code.trim().toUpperCase(),
        city: nodeGeoForm.city.trim(),
        ...(latNum !== undefined && !Number.isNaN(latNum) ? { lat: latNum } : {}),
        ...(lngNum !== undefined && !Number.isNaN(lngNum) ? { lng: lngNum } : {}),
      });
      toast.success(t("pulse.adminSubs.geoUpdated"));
      setEditingNode(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("pulse.common.updateFailed"));
    } finally {
      setSavingNodeGeo(false);
    }
  };

  const activePurityCard = liveCheckResult || ippureSelf;
  const batchBusy = busyGlobal !== null || busyNodeId !== null || speedTesting;
  const latencyMode = speedMode === "server_download" ? "server_http" : speedMode;
  const isEmpty = !loading && nodes.length === 0;
  const EmptyIcon = isEmpty ? Globe : Search;
  const selectClass = "h-8 max-w-full rounded-[7px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] px-2 text-xs text-[var(--mt-ink)] hover:bg-[var(--mt-row-hover)] disabled:opacity-50";
  const quickActionClass = "px-1.5! opacity-100 pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100";
  const latencyLabel = t("pulse.adminSubs.latencyTest", zh ? "测延迟" : "Test latency");
  const downloadLabel = t("pulse.adminSubs.downloadTest", zh ? "测下载" : "Test download");
  const actionsLabel = t("pulse.subscriptions.colActions");

  const syncSource = async (sub: SubscriptionItem) => {
    setBusyGlobal("sync-source");
    try {
      await refreshSubscription(sub.id);
      toast.success(t("pulse.adminSubs.refreshSubSuccess"));
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("pulse.adminSubs.refreshSubFailed"));
    } finally {
      setBusyGlobal(null);
    }
  };

  const deleteSource = async (sub: SubscriptionItem) => {
    if (!window.confirm(t("pulse.adminSubs.confirmDeleteSub", { name: sub.name }))) return;
    setBusyGlobal("delete-source");
    try {
      await deleteSubscription(sub.id);
      setSelectedSubId((current) => current === String(sub.id) ? "all" : current);
      toast.success(t("pulse.adminSubs.subDeleted"));
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("pulse.common.deleteFailed"));
    } finally {
      setBusyGlobal(null);
    }
  };

  const sourceActions = (sub: SubscriptionItem): ContextMenuItem[] => [
    { id: "edit", label: t("pulse.adminSubs.editSubTitle"), icon: Pencil, onSelect: () => openEditSubModal(sub) },
    ...(sub.source_type === "url" ? [{
      id: "sync", label: t("pulse.adminSubs.refreshSubTitle"), icon: RefreshCw, disabled: batchBusy,
      onSelect: () => void syncSource(sub),
    }] : []),
    { id: "test", label: t("pulse.adminSubs.testSubTitle"), icon: Zap, disabled: !sub.enabled || batchBusy, onSelect: () => void handleStartSpeedtest({ subscriptionId: sub.id }) },
    { id: "purity", label: t("pulse.adminSubs.puritySubTitle"), icon: ShieldCheck, disabled: batchBusy, onSelect: () => void handleGlobalPurity(sub.id) },
    { id: "delete", label: t("pulse.adminSubs.deleteSubTitle"), icon: Trash2, danger: true, dividerBefore: true, disabled: batchBusy, onSelect: () => void deleteSource(sub) },
  ];

  const checkNodePurity = async (node: SubscriptionNode) => {
    setBusyNodeId(node.id);
    try {
      await testSubscriptionPurity({ node_ids: [node.id] });
      await loadAll();
      toast.success(t("pulse.adminSubs.nodePurityDone"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("pulse.adminSubs.purityBatchFailed"));
    } finally {
      setBusyNodeId(null);
    }
  };

  const toggleNode = async (node: SubscriptionNode) => {
    setBusyNodeId(node.id);
    try {
      await patchSubscriptionNode(node.id, { enabled: !node.enabled });
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("pulse.common.updateFailed"));
    } finally {
      setBusyNodeId(null);
    }
  };

  const nodeActions = (node: SubscriptionNode): ContextMenuItem[] => {
    const busy = batchBusy;
    return [
      { id: "latency", label: latencyLabel, icon: Zap, disabled: busy, onSelect: () => void handleStartSpeedtest({ nodeIds: [node.id], mode: latencyMode }) },
      { id: "download", label: downloadLabel, icon: Download, disabled: busy, onSelect: () => void handleStartSpeedtest({ nodeIds: [node.id], mode: "server_download" }) },
      { id: "purity", label: t("pulse.adminSubs.testPurityTitle"), icon: ShieldCheck, disabled: busy, onSelect: () => void checkNodePurity(node) },
      { id: "region", label: t("pulse.adminSubs.editGeoTitle"), icon: MapPin, dividerBefore: true, disabled: busy, onSelect: () => openNodeGeoModal(node) },
      { id: "toggle", label: t(node.enabled ? "pulse.adminSubs.disableNodeTitle" : "pulse.adminSubs.enableNodeTitle"), icon: Power, disabled: busy, onSelect: () => void toggleNode(node) },
      { id: "delete", label: t("pulse.adminSubs.deleteNodeUnavailable", zh ? "删除节点（不支持）" : "Delete node (unavailable)"), icon: Trash2, danger: true, disabled: true, onSelect: () => {} },
    ];
  };

  const tableColumns: Array<[NodeSortField, string]> = [
    ["name", "pulse.subscriptions.colNodeProtocol"],
    ["country", "pulse.subscriptions.colRegionCoords"],
    ["latency", "pulse.subscriptions.colLatency"],
    ["download", "pulse.subscriptions.colDownload"],
    ["fraud_score", "pulse.subscriptions.colPurity"],
  ];

  return (
    <div className="flex h-full min-h-0 flex-col [&_option]:bg-[var(--mt-card)] [&_option]:text-[var(--mt-ink)] dark:[&_select]:[color-scheme:dark]">
      <DesktopToolbar
        className="shrink-0"
        left={!isEmpty && (
          <>
            <DesktopSearchInput
              inputRef={searchRef}
              value={searchText}
              onChange={setSearchText}
              placeholder={t("pulse.subscriptions.searchPlaceholder")}
              className="min-w-40 max-w-md flex-1 [&_input]:placeholder:text-[var(--mt-muted)]"
            />
            <select
              aria-label={t("pulse.adminSubs.speedModeAria")}
              title={speedMode === "browser" ? t("pulse.adminSubs.browserModeNotice") : t("pulse.adminSubs.speedModeAria")}
              value={speedMode}
              disabled={speedTesting}
              onChange={(event) => setSpeedMode(event.target.value as SpeedTestModeOption)}
              className={`${selectClass} max-w-48`}
            >
              {SPEED_TEST_MODES.map(({ value, labelKey }) => <option key={value} value={value}>{t(labelKey)}</option>)}
            </select>
            {speedTesting ? (
              <DesktopButton variant="danger" onClick={handleStopSpeedtest}>
                <Square size={12} fill="currentColor" />
                {t("pulse.adminSubs.stopTestBtn")}
              </DesktopButton>
            ) : (
              <>
                <DesktopButton disabled={batchBusy} onClick={() => void handleStartSpeedtest()}>
                  {speedMode === "server_download" ? <Download size={14} /> : <Zap size={14} />}
                  {speedMode === "server_download" ? downloadLabel : latencyLabel}
                </DesktopButton>
                {speedMode !== "server_download" && <DesktopButton disabled={batchBusy} onClick={() => void handleStartSpeedtest({ mode: "server_download" })}>
                  <Download size={14} />
                  {downloadLabel}
                </DesktopButton>}
                {speedMode === "server_download" && <DesktopButton disabled={batchBusy} onClick={() => void handleStartSpeedtest({ mode: latencyMode })}>
                  <Zap size={14} />
                  {latencyLabel}
                </DesktopButton>}
              </>
            )}
            <DesktopButton disabled={batchBusy} onClick={() => void handleGlobalPurity()}>
              <ShieldCheck size={14} />
              {busyGlobal === "purity" ? t("pulse.adminSubs.checking") : t("pulse.adminSubs.batchPurityBtn")}
            </DesktopButton>
          </>
        )}
        right={
          <>
            <DesktopButton disabled={loading || batchBusy} onClick={() => void loadAll()} title={t("pulse.common.refresh")} aria-label={t("pulse.common.refresh")}>
              <RefreshCw size={14} className={loading ? "animate-spin" : undefined} />
            </DesktopButton>
            {subscriptions.length > 0 && (
              <DesktopButton disabled={batchBusy} onClick={() => void handleRefreshAll()}>
                <RefreshCw size={14} className={busyGlobal === "refresh" ? "animate-spin" : undefined} />
                {t("pulse.adminSubs.refreshAllBtn")}
              </DesktopButton>
            )}
            {!isEmpty && (
              <DesktopButton variant="primary" onClick={openAddModal}>
                <Plus size={14} aria-hidden />
                {t("pulse.adminSubs.addSubBtn")}
              </DesktopButton>
            )}
          </>
        }
      />

      <div aria-label={t("pulse.subscriptions.allSubs")} className="flex shrink-0 items-stretch gap-1.5 overflow-x-auto border-b border-[var(--mt-border)] px-4 py-1.5" hidden={subscriptions.length === 0 && nodes.length === 0}>
        <DesktopButton
          size="xs"
          aria-pressed={selectedSubId === "all"}
          className={`h-auto! self-stretch ${selectedSubId === "all" ? "bg-[var(--mt-sidebar-active)]!" : ""}`}
          onClick={() => setSelectedSubId("all")}
        >
          {t("common.all")}
          <span className="font-mono text-[11px] tabular-nums text-[var(--mt-muted)]">{nodes.length}</span>
        </DesktopButton>
        {subscriptions.map((sub) => {
          const expiry = formatExpiryCountdown(sub.expire);
          const used = (sub.upload || 0) + (sub.download || 0);
          const selected = selectedSubId === String(sub.id);
          const traffic = sub.total > 0 ? `${formatBytes(used)} / ${formatBytes(sub.total)}` : t("pulse.subscriptions.manualPool");
          const tooltip = [
            sub.name,
            sub.masked_url || sub.url,
            traffic,
            expiry.text,
            t("pulse.subscriptions.syncedAt", { time: formatRelativeTime(sub.last_synced_at) }),
            sub.auto_speed_hours && t("pulse.adminSubs.autoSpeedBadge", { hours: sub.auto_speed_hours }),
            sub.auto_purity_hours && t("pulse.adminSubs.autoPurityBadge", { hours: sub.auto_purity_hours }),
            sub.expire_alert_days && t("pulse.adminSubs.expireAlertBadge", { days: sub.expire_alert_days }),
            sub.last_error && t("pulse.subscriptions.syncError", { error: sub.last_error }),
          ].filter(Boolean).join("\n");
          return (
            <div
              key={sub.id}
              title={tooltip}
              onContextMenu={(event) => openContextMenu(event, sourceActions(sub))}
              className={`flex shrink-0 items-center rounded-md border border-[var(--mt-border)] ${selected ? "bg-[var(--mt-sidebar-active)]" : "bg-[var(--mt-card)] hover:bg-[var(--mt-row-hover)]"}`}
            >
              <button type="button" aria-pressed={selected} onClick={() => setSelectedSubId(String(sub.id))}
                className="flex max-w-52 min-w-0 cursor-pointer flex-col items-start px-2 py-1 text-left">
                <span className="flex max-w-full items-center gap-1.5 text-xs font-semibold">
                  <span className="truncate">{sub.name}</span>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--mt-muted)]">{sub.available_count}/{sub.node_count}</span>
                  {!sub.enabled && <DesktopTag className="shrink-0">{t("pulse.common.disabledShort")}</DesktopTag>}
                  {sub.last_error && <AlertTriangle size={12} className="shrink-0 text-rose-600 dark:text-rose-400" />}
                </span>
                <span className="max-w-full truncate font-mono text-[10px] tabular-nums text-[var(--mt-muted)]">
                  {traffic} · <span className={expiry.urgent ? "text-rose-600 dark:text-rose-400" : undefined}>{expiry.text}</span>
                </span>
              </button>
              <DesktopButton variant="ghost" size="xs" aria-label={`${sub.name} · ${actionsLabel}`} aria-haspopup="menu"
                className="mr-0.5 px-1!" onClick={(event) => openContextMenu(event, sourceActions(sub))}>
                <Ellipsis size={14} />
              </DesktopButton>
            </div>
          );
        })}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[var(--mt-border)] px-4 py-1.5 [&_select]:border-[var(--mt-border-strong)] [&_select]:bg-[var(--mt-card)] [&_select:hover]:bg-[var(--mt-row-hover)]" hidden={nodes.length === 0}>
        <select aria-label={t("pulse.subscriptions.allProtocols")} value={selectedProtocol} onChange={(event) => setSelectedProtocol(event.target.value)} className={selectClass}>
          <option value="all">{t("pulse.subscriptions.allProtocols")}</option>
          {protocols.map((protocol) => <option key={protocol} value={protocol}>{protocol.toUpperCase()}</option>)}
        </select>
        <select aria-label={t("pulse.subscriptions.allCountries")} value={selectedCountry} onChange={(event) => setSelectedCountry(event.target.value)} className={selectClass}>
          <option value="all">{t("pulse.subscriptions.allCountries")}</option>
          {countries.map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}
        </select>
        <NodeSortSelect sortBy={sortBy} sortDir={sortDir} onChange={(field, direction) => { setSortBy(field); setSortDir(direction); }} />
        {speedMode === "browser" && <span className="text-[11px] text-[var(--mt-muted)]" title={t("pulse.adminSubs.browserModeNotice")}>
          {t("pulse.speedMethod.browserProbeLabel")}
        </span>}
      </div>

      <details className="group shrink-0 border-b border-[var(--mt-border)] bg-[var(--mt-card-subtle)]">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-1.5 text-xs font-medium hover:bg-[var(--mt-row-hover)] [&::-webkit-details-marker]:hidden">
          <ChevronRight size={14} aria-hidden className="text-[var(--mt-muted)] transition-transform group-open:rotate-90" />
          <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
          {t("pulse.adminSubs.ippureConsoleTitle")}
          {activePurityCard && !activePurityCard.error && <span className="font-mono text-[11px] tabular-nums text-[var(--mt-muted)]">{activePurityCard.ip}</span>}
        </summary>
        <div className="flex flex-wrap items-center gap-2 px-4 pb-2">
          <form className="flex min-w-56 flex-1 flex-wrap items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); if (!checkingPurity) void handleCheckSelfOrProxy(); }}>
            <input
              value={proxyCheckUrl}
              onChange={(event) => setProxyCheckUrl(event.target.value)}
              placeholder={t("pulse.adminSubs.proxyPlaceholder")}
              aria-label={t("pulse.adminSubs.proxyPlaceholder")}
              className="h-8 min-w-44 flex-1 rounded-[7px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] px-2 font-mono text-[11px] text-[var(--mt-ink)] placeholder:text-[var(--mt-muted)] focus:border-[var(--mt-muted)] focus:outline-none"
            />
            <DesktopButton type="submit" disabled={checkingPurity}>
              <Gauge size={14} />
              {t(checkingPurity ? "pulse.adminSubs.checking" : proxyCheckUrl.trim() ? "pulse.adminSubs.checkProxyBtn" : "pulse.adminSubs.checkSelfBtn")}
            </DesktopButton>
          </form>
          {activePurityCard?.error ? (
            <span className="text-xs text-rose-600 dark:text-rose-400">{t("pulse.adminSubs.checkError", { error: activePurityCard.error })}</span>
          ) : activePurityCard ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--mt-muted)]">
              <span className={`rounded border px-1.5 font-mono tabular-nums ${getFraudTier(activePurityCard.fraud_score).badgeClass}`}>{activePurityCard.fraud_score}</span>
              <span title={`AS${activePurityCard.asn} · ${activePurityCard.as_organization}`}>
                {countryCodeToFlagEmoji(activePurityCard.country_code || "")} {activePurityCard.city || activePurityCard.region || activePurityCard.country}
              </span>
              <DesktopTag tone={activePurityCard.is_residential ? "green" : "neutral"}>{t(activePurityCard.is_residential ? "pulse.purity.residentialIp" : "pulse.purity.datacenterIp")}</DesktopTag>
              <DesktopTag tone={activePurityCard.is_broadcast ? "amber" : "green"}>{t(activePurityCard.is_broadcast ? "pulse.purity.broadcastIp" : "pulse.purity.nativeIp")}</DesktopTag>
              <span>{formatRelativeTime(activePurityCard.checked_at)}</span>
            </div>
          ) : (
            <span className="text-[11px] text-[var(--mt-muted)]">{t("pulse.adminSubs.noCheckRecord")}</span>
          )}
        </div>
      </details>

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-2" aria-busy={loading}>
        {filteredNodes.length === 0 ? (
          <div className="flex min-h-full flex-col items-center justify-center py-10 text-center">
            {loading ? (
              <LoaderCircle role="img" aria-label={t("loading")} size={18} className="animate-spin text-[var(--mt-muted)]" />
            ) : (
              <>
                <div className="grid h-11 w-11 place-items-center rounded-[12px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] text-[var(--mt-muted)]">
                  <EmptyIcon size={20} aria-hidden />
                </div>
                <h2 className="mt-3 text-sm font-semibold text-[var(--mt-ink)]">
                  {isEmpty ? t("pulse.subscriptions.emptyTitle") : t("pulse.adminSubs.noMatches", zh ? "没有符合条件的节点" : "No nodes match your filters")}
                </h2>
                {isEmpty ? (
                  <>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--mt-muted)]">
                      {t("pulse.adminSubs.importHint", zh ? "导入订阅地址，或直接粘贴节点链接。" : "Import a subscription URL or paste node links.")}
                    </p>
                    <DesktopButton variant="primary" className="mt-4" onClick={openAddModal}>
                      <Plus size={14} aria-hidden />
                      {t("pulse.adminSubs.addSubBtn")}
                    </DesktopButton>
                  </>
                ) : (
                  <DesktopButton className="mt-4" onClick={() => {
                    setSearchText("");
                    setSelectedSubId("all");
                    setSelectedProtocol("all");
                    setSelectedCountry("all");
                  }}>
                    {t("pulse.common.clearFilters", zh ? "清除筛选" : "Clear filters")}
                  </DesktopButton>
                )}
              </>
            )}
          </div>
        ) : (
          <table className="w-full min-w-[49rem] border-separate border-spacing-0 text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[var(--mt-panel)] text-[11px] uppercase text-[var(--mt-muted)]">
              <tr>
                {tableColumns.map(([column, key]) => (
                  <SortableTableHeader key={column} label={t(key)} column={column} sortBy={sortBy} sortDir={sortDir}
                    onSort={handleToggleSort} className="border-b border-[var(--mt-border)] px-2 py-2 [&_button]:uppercase" />
                ))}
                <th className="border-b border-[var(--mt-border)] px-2 py-2 text-right font-medium">{actionsLabel}</th>
              </tr>
            </thead>
            <tbody>
              {filteredNodes.map((node) => {
                const tier = getFraudTier(node.ippure?.fraud_score);
                const isTestingNode = testingNodeIds.has(node.id);
                const isTested = node.test_status !== "untested" || node.latency_ms !== 0;
                const methodBadge = isTested ? formatTestMethod(node.test_method) : null;
                const tone = !node.enabled ? "bg-zinc-400" : node.test_status === "ok" ? "bg-emerald-500"
                  : node.test_status === "untested" || node.test_status === "unknown" ? "bg-amber-500" : "bg-rose-500";
                return (
                  <tr
                    key={node.id}
                    aria-selected={selectedNodeId === node.id}
                    onClick={() => setSelectedNodeId(node.id)}
                    onContextMenu={(event) => { setSelectedNodeId(node.id); openContextMenu(event, nodeActions(node)); }}
                    className={`group cursor-default transition-colors [&>td]:border-b [&>td]:border-[var(--mt-border)] [&>td]:px-2 [&>td]:py-1.5 ${selectedNodeId === node.id ? "bg-[var(--mt-row-selected)]" : "hover:bg-[var(--mt-row-hover)]"}`}
                  >
                    <td className="relative">
                      <span aria-hidden className={`absolute inset-y-1.5 left-0 w-[3px] rounded-sm ${tone}`} />
                      <div className="max-w-[24rem] pl-1">
                        <div className="flex items-center gap-1.5">
                          <span className="min-w-0 truncate font-semibold" title={node.name}>{node.name}</span>
                          <DesktopTag className="shrink-0 font-mono uppercase">{node.protocol}</DesktopTag>
                          {!node.enabled && <DesktopTag>{t("pulse.common.disabledShort")}</DesktopTag>}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--mt-muted)]" title={`${node.host}:${node.port} · ${node.subscription_name}`}>
                          {node.host}:{node.port} · {node.subscription_name}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap" title={node.lat || node.lng ? `${node.lat}, ${node.lng}` : undefined}>
                      {countryCodeToFlagEmoji(node.country_code || "")} {node.city || node.country_name || node.country_code || "—"}
                    </td>
                    <td className="whitespace-nowrap font-mono tabular-nums">
                      <div className="flex flex-wrap items-center gap-1">
                        <span title={node.test_message || undefined}
                          className={`inline-flex rounded border px-1.5 text-[11px] ${node.test_status === "unknown" ? "border-amber-500/30 text-amber-700 dark:text-amber-300" : getLatencyBadgeClass(node.latency_ms)}`}>
                          {node.test_status === "unknown" ? t("pulse.common.unknownConnectivity")
                            : node.latency_ms < 0 && node.test_status === "error" ? t("pulse.common.failed") : formatLatency(node.latency_ms)}
                        </span>
                        {methodBadge && <span title={methodBadge.title} className={`inline-flex rounded border px-1 text-[10px] font-sans ${methodBadge.badgeClass}`}>{methodBadge.label}</span>}
                        {isTestingNode && <LoaderCircle aria-label={t("pulse.adminSubs.testingAria")} size={13} className="animate-spin text-blue-500" />}
                      </div>
                    </td>
                    <td className="whitespace-nowrap font-mono tabular-nums">{node.download_mbps > 0 ? `${node.download_mbps.toFixed(1)} Mbps` : "—"}</td>
                    <td>
                      {!node.ippure ? (
                        <span className="text-[11px] text-[var(--mt-muted)]">{t("pulse.common.untested")}</span>
                      ) : node.ippure.error ? (
                        <span className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400" title={node.ippure.error}>
                          <Info size={13} className="shrink-0" />
                          <span className="max-w-28 truncate">{node.ippure.error}</span>
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1">
                          <button type="button" onClick={() => setInspectedNode(node)} className={`inline-flex gap-1 rounded border px-1.5 font-mono text-[11px] tabular-nums ${tier.badgeClass}`}>
                            {node.ippure.fraud_score} {tier.shortLabel}
                          </button>
                          <DesktopTag tone={node.ippure.is_residential ? "green" : "neutral"}>{t(node.ippure.is_residential ? "pulse.purity.residentialShort" : "pulse.purity.datacenterShort")}</DesktopTag>
                          <DesktopTag tone={node.ippure.is_broadcast ? "amber" : "neutral"}>{t(node.ippure.is_broadcast ? "pulse.purity.broadcastShort" : "pulse.purity.nativeShort")}</DesktopTag>
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-0.5">
                        <DesktopButton variant="ghost" size="xs" disabled={batchBusy} className={quickActionClass}
                          title={latencyLabel} aria-label={latencyLabel}
                          onClick={() => void handleStartSpeedtest({ nodeIds: [node.id], mode: latencyMode })}><Zap size={13} /></DesktopButton>
                        <DesktopButton variant="ghost" size="xs" disabled={batchBusy} className={quickActionClass}
                          title={t("pulse.adminSubs.testPurityTitle")} aria-label={t("pulse.adminSubs.testPurityTitle")}
                          onClick={() => void checkNodePurity(node)}><ShieldCheck size={13} /></DesktopButton>
                        <DesktopButton variant="ghost" size="xs" className="px-1.5!" title={actionsLabel} aria-label={`${node.name} · ${actionsLabel}`} aria-haspopup="menu"
                          onClick={(event) => { setSelectedNodeId(node.id); openContextMenu(event, nodeActions(node)); }}><Ellipsis size={14} /></DesktopButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <DesktopFooterStatus
        left={
          <>
            <span className="shrink-0 font-mono tabular-nums">{t("pulse.subscriptions.showingCount", { shown: filteredNodes.length, total: nodes.length })}</span>
            {speedProgress && <span aria-live="polite" className="flex min-w-0 items-center gap-1.5">
              <LoaderCircle size={12} className="shrink-0 animate-spin text-blue-500" />
              <span className="truncate font-mono tabular-nums" title={speedProgress.modeLabel}>
                {t("pulse.adminSubs.progressTesting", { completed: speedProgress.completed, total: speedProgress.total })}
                <span className="hidden lg:inline"> {t("pulse.adminSubs.progressOk", { count: speedProgress.ok })} {t("pulse.adminSubs.progressFailed", { count: speedProgress.failed })}</span>
                {!!speedProgress.unknown && <span className="hidden xl:inline"> {t("pulse.adminSubs.progressUnknown", { count: speedProgress.unknown })}</span>}
              </span>
              <progress className="hidden h-1 w-20 accent-blue-500 xl:block" max={speedProgress.total} value={speedProgress.completed} aria-label={speedProgress.modeLabel} />
            </span>}
          </>
        }
        right={capabilities && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap"
            title={capabilities.has_proxy_core ? `${t("pulse.adminSubs.proxyCoreReady")}${capabilities.proxy_cores?.join(", ") || t("pulse.adminSubs.installed")}` : t("pulse.adminSubs.proxyCoreMissing")}>
            <span aria-hidden className={`size-1.5 rounded-full ${capabilities.has_proxy_core ? "bg-emerald-500" : "bg-amber-500"}`} />
            {capabilities.has_proxy_core
              ? `${capabilities.proxy_cores?.join(", ") || "mihomo"} · ${t("pulse.adminSubs.coreReady", zh ? "就绪" : "Ready")}`
              : t("pulse.adminSubs.coreMissing", zh ? "缺少代理核心" : "Proxy core missing")}
          </span>
        )}
      />
      <DesktopContextMenu menu={menu} onClose={closeContextMenu} />

      {/* IPPure Detail Popover Modal */}
      {inspectedNode && inspectedNode.ippure && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setInspectedNode(null)}
        >
          <div
            className="w-full max-w-md max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-xl border border-[var(--mt-border-strong)] bg-[var(--mt-card)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--hub-border)] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--hub-ink)]">
                  {t("pulse.subscriptions.ippureDetailTitle", { name: inspectedNode.name })}
                </h3>
                <p className="font-mono text-xs text-[var(--hub-muted)]">
                  {inspectedNode.ippure.ip}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedNode(null)}
                className="rounded p-1 text-[var(--hub-muted)] hover:text-[var(--hub-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--hub-muted)]">{t("pulse.subscriptions.fraudScore")}</span>
                <span
                  className={`rounded border px-2 py-0.5 font-mono font-semibold tabular-nums ${
                    getFraudTier(inspectedNode.ippure.fraud_score).badgeClass
                  }`}
                >
                  {inspectedNode.ippure.fraud_score} / 100 ·{" "}
                  {getFraudTier(inspectedNode.ippure.fraud_score).label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--hub-muted)]">{t("pulse.subscriptions.asnCarrier")}</span>
                <span className="text-right font-mono text-[var(--hub-ink)]">
                  AS{inspectedNode.ippure.asn} · {inspectedNode.ippure.as_organization}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--hub-muted)]">{t("pulse.subscriptions.location")}</span>
                <span className="text-[var(--hub-ink)]">
                  {countryCodeToFlagEmoji(inspectedNode.ippure.country_code || "")}{" "}
                  {inspectedNode.ippure.country} · {inspectedNode.ippure.region} ·{" "}
                  {inspectedNode.ippure.city}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--hub-muted)]">{t("pulse.subscriptions.coordinates")}</span>
                <span className="font-mono tabular-nums text-[var(--hub-ink)]">
                  {inspectedNode.ippure.latitude.toFixed(4)},{" "}
                  {inspectedNode.ippure.longitude.toFixed(4)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--hub-muted)]">{t("pulse.subscriptions.networkType")}</span>
                <span className="text-[var(--hub-ink)]">
                  {inspectedNode.ippure.is_residential ? t("pulse.purity.residentialIp") : t("pulse.purity.datacenterIp")} /{" "}
                  {inspectedNode.ippure.is_broadcast ? t("pulse.purity.broadcastIp") : t("pulse.purity.nativeIp")}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--hub-muted)]">{t("pulse.subscriptions.checkedAt")}</span>
                <span className="font-mono tabular-nums text-[var(--hub-muted)]">
                  {new Date(inspectedNode.ippure.checked_at).toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Subscription Modal */}
      {subModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-[2px]"
          onClick={() => setSubModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-xl border border-[var(--mt-border-strong)] bg-[var(--mt-card)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--hub-border)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--hub-ink)]">
                {editingSub
                  ? t("pulse.adminSubs.modalEditSubTitle", { name: editingSub.name })
                  : t("pulse.adminSubs.modalAddSubTitle")}
              </h3>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="rounded p-1 text-[var(--hub-muted)] hover:text-[var(--hub-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingSub && (
              <div className="mt-4 inline-flex rounded-lg border border-[var(--hub-border)] bg-[var(--hub-canvas)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSubMode("url")}
                  className={`rounded-md px-3 py-1.5 font-medium ${
                    subMode === "url"
                      ? "bg-[var(--hub-surface)] text-[var(--hub-ink)] shadow-xs"
                      : "text-[var(--hub-muted)]"
                  }`}
                >
                  {t("pulse.adminSubs.tabSubUrl")}
                </button>
                <button
                  type="button"
                  onClick={() => setSubMode("manual")}
                  className={`rounded-md px-3 py-1.5 font-medium ${
                    subMode === "manual"
                      ? "bg-[var(--hub-surface)] text-[var(--hub-ink)] shadow-xs"
                      : "text-[var(--hub-muted)]"
                  }`}
                >
                  {t("pulse.adminSubs.tabManualNodes")}
                </button>
              </div>
            )}

            <form onSubmit={handleSaveSubscription} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                  {t("pulse.adminSubs.fieldName")}
                </label>
                <input
                  required
                  value={subForm.name}
                  onChange={(e) =>
                    setSubForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder={t("pulse.adminSubs.fieldNamePlaceholder")}
                  className={`${formFieldClass} text-sm`}
                />
              </div>

              {subMode === "url" ? (
                <>
                  <div>
                    <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                      {t("pulse.adminSubs.fieldSubUrl")}{editingSub ? t("pulse.adminSubs.fieldSubUrlKeepHint") : ""}
                    </label>
                    <input
                      required={!editingSub}
                      value={subForm.url}
                      onChange={(e) =>
                        setSubForm((f) => ({ ...f, url: e.target.value }))
                      }
                      placeholder="https://sub.example.com/api/v1/client/subscribe?token=..."
                      className={`${formFieldClass} font-mono text-sm`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                      {t("pulse.adminSubs.fieldAutoUpdate")}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={subForm.auto_update_hours}
                      onChange={(e) =>
                        setSubForm((f) => ({
                          ...f,
                          auto_update_hours: Number(e.target.value) || 0,
                        }))
                      }
                      className={`${formFieldClass} font-mono text-sm`}
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldManualUris")}
                  </label>
                  <textarea
                    required={!editingSub}
                    rows={5}
                    value={subForm.raw_content}
                    onChange={(e) =>
                      setSubForm((f) => ({ ...f, raw_content: e.target.value }))
                    }
                    placeholder="vless://...&#10;trojan://...&#10;socks5://user:pass@1.2.3.4:1080#Home"
                    className={`${formFieldClass} font-mono text-xs`}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldAutoSpeed")}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={subForm.auto_speed_hours}
                    onChange={(e) =>
                      setSubForm((f) => ({
                        ...f,
                        auto_speed_hours: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className={`${formFieldClass} font-mono text-sm`}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldAutoPurity")}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={subForm.auto_purity_hours}
                    onChange={(e) =>
                      setSubForm((f) => ({
                        ...f,
                        auto_purity_hours: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className={`${formFieldClass} font-mono text-sm`}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldExpireAlert")}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={subForm.expire_alert_days}
                    onChange={(e) =>
                      setSubForm((f) => ({
                        ...f,
                        expire_alert_days: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className={`${formFieldClass} font-mono text-sm`}
                  />
                </div>
              </div>

              {editingSub && (
                <label className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-[var(--mt-accent)]"
                    checked={subForm.enabled}
                    onChange={(e) =>
                      setSubForm((f) => ({ ...f, enabled: e.target.checked }))
                    }
                  />
                  <span className="text-[var(--hub-ink)]">{t("pulse.adminSubs.fieldEnableSub")}</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <DesktopButton onClick={() => setSubModalOpen(false)}>
                  {t("pulse.common.cancel")}
                </DesktopButton>
                <DesktopButton type="submit" variant="primary" disabled={savingSub}>
                  <Activity className="h-3.5 w-3.5" />
                  <span>{savingSub ? t("pulse.common.saving") : t("pulse.adminSubs.saveAndParse")}</span>
                </DesktopButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Node Geo Modal */}
      {editingNode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-[2px]"
          onClick={() => setEditingNode(null)}
        >
          <div
            className="w-full max-w-md max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-xl border border-[var(--mt-border-strong)] bg-[var(--mt-card)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--hub-border)] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--hub-ink)]">
                  {t("pulse.adminSubs.geoModalTitle")}
                </h3>
                <p className="text-xs text-[var(--hub-muted)]">{editingNode.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingNode(null)}
                className="rounded p-1 text-[var(--hub-muted)] hover:text-[var(--hub-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNodeGeo} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldCountryCode")}
                  </label>
                  <input
                    value={nodeGeoForm.country_code}
                    onChange={(e) =>
                      setNodeGeoForm((f) => ({ ...f, country_code: e.target.value }))
                    }
                    placeholder="HK / JP / US / SG"
                    className={`${formFieldClass} font-mono text-sm uppercase`}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldCity")}
                  </label>
                  <input
                    value={nodeGeoForm.city}
                    onChange={(e) =>
                      setNodeGeoForm((f) => ({ ...f, city: e.target.value }))
                    }
                    placeholder="Tokyo / Hong Kong"
                    className={`${formFieldClass} text-sm`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldLat")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={nodeGeoForm.lat}
                    onChange={(e) =>
                      setNodeGeoForm((f) => ({ ...f, lat: e.target.value }))
                    }
                    placeholder="35.6762"
                    className={`${formFieldClass} font-mono text-sm`}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--hub-ink)]">
                    {t("pulse.adminSubs.fieldLng")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={nodeGeoForm.lng}
                    onChange={(e) =>
                      setNodeGeoForm((f) => ({ ...f, lng: e.target.value }))
                    }
                    placeholder="139.6503"
                    className={`${formFieldClass} font-mono text-sm`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <DesktopButton onClick={() => setEditingNode(null)}>
                  {t("pulse.common.cancel")}
                </DesktopButton>
                <DesktopButton type="submit" variant="primary" disabled={savingNodeGeo}>
                  {savingNodeGeo ? t("pulse.common.saving") : t("pulse.common.save")}
                </DesktopButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
