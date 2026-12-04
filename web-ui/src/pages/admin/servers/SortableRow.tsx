import { memo, useState } from "react";
import { ClipboardCopy, Eye, GripVertical, Monitor, Pencil, Receipt, Server, Trash2, ArrowUpDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Flag from "@/components/Flag";
import PriceTags from "@/components/PriceTags";
import { DesktopAccentRow, DesktopTag } from "@/components/desktop/DesktopPrimitives";
import type { ContextMenuItem } from "@/components/desktop/DesktopContextMenu";
import type { NodeDetail } from "@/contexts/NodeDetailsContext";
import type { SettingsResponse } from "@/lib/api";
import type { Record as LiveRecord } from "@/types/LiveData";
import { formatBytes, formatSpeed, formatUptimeCompact } from "@/utils/unitHelper";
import ActionButtons, { type NodeAction } from "./ActionButtons";
import DetailView from "./DetailView";
import { buildInstallCommand, copyText } from "./installCommand";
import type { ServerView } from "./types";
import useInstallOptions from "./useInstallOptions";

function MetricGauge({ label, value, detail, barClass }: {
  label: string;
  value?: number;
  detail?: string;
  barClass: string;
}) {
  return (
    <div className="min-w-0 rounded-md border border-[var(--mt-border)] bg-[var(--mt-card)] px-2.5 py-2">
      <div className="flex justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--mt-muted)]">{label}</span>
        <span className="font-mono text-[13px] font-semibold tabular-nums">{value === undefined ? "—" : `${value.toFixed(0)}%`}</span>
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-sm bg-[var(--mt-row-hover)]"
        role={value === undefined ? undefined : "meter"}
        aria-label={value === undefined ? undefined : label}
        aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        {value !== undefined && <div className={`h-full rounded-sm ${barClass}`} style={{ width: `${value}%` }} />}
      </div>
      {detail && <div className="mt-1 truncate font-mono text-[10px] tabular-nums text-[var(--mt-muted)]" title={detail}>{detail}</div>}
    </div>
  );
}

function percent(value: number | undefined) {
  return value === undefined || !Number.isFinite(value) ? undefined : Math.max(0, Math.min(100, value));
}

const SortableRow = ({
  node,
  status,
  live,
  view,
  selected,
  onSelect,
  onContextMenu,
  settings,
  isSnapshotBackend,
  canReorder,
}: {
  node: NodeDetail;
  status: "online" | "offline" | "pending";
  live?: LiveRecord;
  view: ServerView;
  selected: boolean;
  onSelect: (id: string, mode: "toggle" | "replace" | "ensure") => void;
  onContextMenu: (event: React.MouseEvent, items: ContextMenuItem[]) => void;
  settings: SettingsResponse;
  isSnapshotBackend: boolean;
  canReorder: boolean;
}) => {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const [action, setAction] = useState<NodeAction | null>(null);
  const [detailMounted, setDetailMounted] = useState(false);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: node.uuid,
    data: { group: node.group?.trim() ?? "" },
    disabled: !canReorder,
  });
  const installState = useInstallOptions(isSnapshotBackend);
  const generateCommand = () => buildInstallCommand(installState, {
    scriptDomain: settings.script_domain,
    identityArgs: ["-t", node.token || ""],
  });
  const openDetails = () => {
    setDetailMounted(true);
    setAction("details");
  };
  const detailsLabel = t("admin.nodeDetail.machineDetail", zh ? "查看详情" : "View details");
  const cpu = percent(live?.cpu.usage);
  const ram = percent(live && node.mem_total > 0 ? live.ram.used / node.mem_total * 100 : undefined);
  const disk = percent(live && node.disk_total > 0 ? live.disk.used / node.disk_total * 100 : undefined);
  const speeds = live ? `↓ ${formatSpeed(live.network.down)}  ↑ ${formatSpeed(live.network.up)}` : "—";
  const statusLabel = status === "pending"
    ? t("pulse.adminOverview.waitingProbeData", zh ? "等待探针数据" : "Waiting for probe data")
    : t(`nodeCard.${status}`);
  const detailed = view === "detailed";
  const HostIcon = /windows|darwin|macos/i.test(node.os) ? Monitor : Server;
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging ? "relative z-10 opacity-85" : undefined}>
      <DesktopAccentRow
        tone={status === "online" ? "green" : status === "offline" ? "rose" : "neutral"}
        selected={selected}
        className="flex-col items-stretch! gap-0! cursor-default"
        onClick={(event) => onSelect(node.uuid, event.ctrlKey || event.metaKey ? "toggle" : "replace")}
        onDoubleClick={openDetails}
        onContextMenu={(event) => {
          onSelect(node.uuid, "ensure");
          onContextMenu(event, [
            { id: "details", label: detailsLabel, icon: Eye, onSelect: openDetails },
            { id: "copy-install", label: t("admin.nodeTable.copyInstall", zh ? "复制安装指令" : "Copy install command"), icon: ClipboardCopy, onSelect: () => void copyText(generateCommand(), t("copy_success")) },
            { id: "edit", label: t("pulse.common.edit"), icon: Pencil, onSelect: () => setAction("edit") },
            { id: "traffic", label: t("admin.trafficLedger.title"), icon: ArrowUpDown, onSelect: () => setAction("traffic") },
            { id: "billing", label: t("admin.nodeTable.billing"), icon: Receipt, onSelect: () => setAction("billing") },
            { id: "delete", label: t("common.delete"), icon: Trash2, danger: true, dividerBefore: true, onSelect: () => setAction("delete") },
          ]);
        }}
      >
        <div className="flex min-h-12 flex-wrap items-center gap-2 py-1 pl-2 pr-2 sm:flex-nowrap">
          <div className="flex shrink-0 items-center gap-1.5" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
            <button
              {...attributes}
              {...listeners}
              ref={setActivatorNodeRef}
              type="button"
              disabled={!canReorder}
              className="touch-none rounded p-0.5 text-[var(--mt-muted)] hover:bg-[var(--mt-row-hover)] enabled:cursor-grab disabled:opacity-30"
              title={t("admin.nodeTable.dragToReorder", zh ? "拖动重新排序" : "Drag to reorder")}
              aria-label={t("admin.nodeTable.dragToReorder", zh ? "拖动重新排序" : "Drag to reorder")}
            >
              <GripVertical size={14} />
            </button>
            <input
              type="checkbox"
              aria-label={node.name}
              className="size-3.5 accent-[var(--mt-accent)]"
              checked={selected}
              onChange={() => onSelect(node.uuid, "toggle")}
            />
          </div>
          <span className="relative grid size-7 shrink-0 place-items-center rounded-md border border-[var(--mt-border)] bg-[var(--mt-card)] text-[var(--mt-muted)]" title={[node.os, node.region].filter(Boolean).join(" · ")}>
            <HostIcon size={15} />
          </span>
          <div className="min-w-0 flex-1 sm:flex-[2]">
            <div className="flex items-center gap-1">
              <button type="button" onClick={(event) => { event.stopPropagation(); onSelect(node.uuid, "ensure"); openDetails(); }}
                onDoubleClick={(event) => event.stopPropagation()} onPointerEnter={() => void import("./DetailDrawer")}
                className="min-w-0 truncate text-left text-[13px] font-semibold text-[var(--mt-ink)] hover:underline" title={node.name}>
                {node.name}
              </button>
              {node.region && <Flag flag={node.region} size="2" />}
            </div>
            <div className="truncate font-mono text-[10.5px] tabular-nums text-[var(--mt-muted)]" title={[node.ipv4, node.ipv6, node.version, node.remark].filter(Boolean).join(" · ")}>
              {[node.ipv4, node.ipv6, node.version].filter(Boolean).join(" · ") || "—"}
            </div>
          </div>
          <div className="hidden min-w-0 flex-1 lg:block" title={node.remark}>
            <PriceTags price={node.price} billing_cycle={node.billing_cycle} expired_at={node.expired_at} currency={node.currency} tags={node.tags || ""} />
            {node.remark && <div className="truncate text-[10.5px] text-[var(--mt-muted)]">{node.remark}</div>}
          </div>
          {live && !detailed && (
            <div className="hidden shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--mt-muted)] md:flex">
              <span>CPU <b className="font-medium text-[var(--mt-ink)]">{cpu === undefined ? "—" : `${cpu.toFixed(0)}%`}</b></span>
              <span>{t("nodeCard.ram")} <b className="font-medium text-[var(--mt-ink)]">{ram === undefined ? "—" : `${ram.toFixed(0)}%`}</b></span>
              <span className="hidden xl:inline" title={t("network_speed")}>{speeds}</span>
            </div>
          )}
          <DesktopTag tone={status === "online" ? "green" : status === "offline" ? "rose" : "neutral"} className="shrink-0">{statusLabel}</DesktopTag>
          <div onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
            <ActionButtons
              node={node}
              defaultTimezone={settings.traffic_default_timezone}
              installState={installState}
              generateCommand={generateCommand}
              action={action}
              setAction={setAction}
            />
          </div>
        </div>
        {detailed && (
          <div className="grid grid-cols-2 gap-1.5 px-3 pb-2 sm:grid-cols-4">
            <MetricGauge label="CPU" value={cpu} barClass="bg-emerald-500" detail={live && `${t("nodeCard.load")} ${live.load.load1.toFixed(2)}`} />
            <MetricGauge label={t("nodeCard.ram")} value={ram} barClass="bg-blue-500" detail={live && `${formatBytes(live.ram.used)} / ${formatBytes(node.mem_total)}`} />
            <MetricGauge label={t("nodeCard.disk")} value={disk} barClass="bg-amber-500" detail={live && `${formatBytes(live.disk.used)} / ${formatBytes(node.disk_total)}`} />
            <div className="min-w-0 rounded-md border border-[var(--mt-border)] bg-[var(--mt-card)] px-2.5 py-2">
              <div className="text-[11px] font-medium text-[var(--mt-muted)]">{t("network_speed")}</div>
              <div className="mt-0.5 truncate font-mono text-[11px] font-semibold tabular-nums" title={speeds}>{speeds}</div>
              {live && <div className="mt-0.5 truncate font-mono text-[10px] tabular-nums text-[var(--mt-muted)]">{t("nodeCard.uptime")} {formatUptimeCompact(live.uptime, t)}</div>}
            </div>
          </div>
        )}
      </DesktopAccentRow>
      {detailMounted && <DetailView node={node} open={action === "details"} setOpen={(open) => setAction(open ? "details" : null)} />}
    </div>
  );
};

export default memo(SortableRow);
