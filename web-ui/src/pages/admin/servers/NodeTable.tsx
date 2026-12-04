import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { DesktopButton, DesktopFilterPills, DesktopFooterStatus, DesktopGroupHeader } from "@/components/desktop/DesktopPrimitives";
import { DesktopContextMenu, useDesktopContextMenu } from "@/components/desktop/DesktopContextMenu";
import { useLiveData } from "@/contexts/LiveDataContext";
import { useNodeDetails, type NodeDetail } from "@/contexts/NodeDetailsContext";
import type { SettingsResponse } from "@/lib/api";
import { reorderClients } from "./api";
import useIsSnapshotBackend from "./useIsSnapshotBackend";
import SortableRow from "./SortableRow";
import type { ServerView } from "./types";

const groupName = (node: NodeDetail) => node.group?.trim() ?? "";
const groupKey = (name: string) => `group:${name}`;
const groupCollision: CollisionDetection = (args) =>
  closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (container) => container.data.current?.group === args.active.data.current?.group,
    ),
  });

export default function NodeTable({ nodes, searchTerm, onClearSearch, view, settings }: {
  nodes: NodeDetail[];
  searchTerm: string;
  onClearSearch: () => void;
  view: ServerView;
  settings: SettingsResponse;
}) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const { refresh } = useNodeDetails();
  const { live_data } = useLiveData();
  const { menu, openContextMenu, closeContextMenu } = useDesktopContextMenu();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [activeGroup, setActiveGroup] = useState("all");
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const [savedOrder, setSavedOrder] = useState<Record<string, number> | null>(null);
  const [saving, setSaving] = useState(false);
  const isSnapshotBackend = useIsSnapshotBackend();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (savedOrder && nodes.every((node) => savedOrder[node.uuid] === undefined || savedOrder[node.uuid] === node.weight)) {
    setSavedOrder(null);
  }
  const ordered = useMemo(() => {
    const ranks = dragOrder ? new Map(dragOrder.map((id, index) => [id, index])) : null;
    return [...nodes].sort((left, right) => {
      if (ranks) {
        return (ranks.get(left.uuid) ?? ranks.size) - (ranks.get(right.uuid) ?? ranks.size) || left.weight - right.weight;
      }
      return (savedOrder?.[left.uuid] ?? left.weight) - (savedOrder?.[right.uuid] ?? right.weight);
    });
  }, [nodes, dragOrder, savedOrder]);
  const allGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of ordered) {
      const name = groupName(node);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  }, [ordered]);
  const currentGroup = [...allGroups.keys()].some((name) => groupKey(name) === activeGroup) ? activeGroup : "all";
  const visibleGroups = useMemo(() => {
    const groups = new Map<string, NodeDetail[]>();
    const query = searchTerm.toLowerCase().trim();
    for (const node of ordered) {
      const name = groupName(node);
      if (currentGroup !== "all" && currentGroup !== groupKey(name)) continue;
      const searchable = [node.name, node.ipv4, node.ipv6, node.version, node.os, node.region, node.group, node.remark, node.tags];
      if (query && !searchable.some((value) => String(value ?? "").toLowerCase().includes(query))) continue;
      const members = groups.get(name);
      if (members) members.push(node);
      else groups.set(name, [node]);
    }
    return groups;
  }, [currentGroup, ordered, searchTerm]);
  const selectableNodes = [...visibleGroups].flatMap(([name, members]) => collapsed.has(name) ? [] : members);
  const selectedCount = nodes.filter((node) => selected.has(node.uuid)).length;
  const onlineIds = useMemo(() => new Set(live_data?.data?.online ?? []), [live_data?.data?.online]);

  const selectNode = useCallback((id: string, mode: "toggle" | "replace" | "ensure") => {
    setSelected((previous) => {
      if (mode === "replace") return new Set([id]);
      const next = new Set(previous);
      if (mode === "toggle" && next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const reorder = async ({ active, over }: DragEndEvent) => {
    setDragOrder(null);
    if (!over || active.id === over.id || saving) return;
    const group = active.data.current?.group;
    const members = visibleGroups.get(group);
    if (!members) return;
    const from = members.findIndex((node) => node.uuid === active.id);
    const to = members.findIndex((node) => node.uuid === over.id);
    if (from < 0 || to < 0) return;

    const memberIds = new Set(members.map((node) => node.uuid));
    const updated = arrayMove(members, from, to);
    let nextIndex = 0;
    const weights = Object.fromEntries(ordered.map((node, index) => [
      memberIds.has(node.uuid) ? updated[nextIndex++].uuid : node.uuid,
      index,
    ]));
    setSaving(true);
    setSavedOrder(weights);
    try {
      await reorderClients(weights);
    } catch {
      setSavedOrder(null);
      toast.error(t("admin.nodeTable.errorRefreshNodeList"));
    } finally {
      refresh();
      setSaving(false);
    }
  };

  return (
    <>
      <DesktopFilterPills
        className="shrink-0"
        activeKey={currentGroup}
        items={[
          { key: "all", label: t("common.all"), count: nodes.length },
          ...[...allGroups].map(([name, count]) => ({
            key: groupKey(name), label: name || t("pulse.common.defaultGroup"), count,
          })),
        ]}
        onChange={setActiveGroup}
        right={selectableNodes.length > 0 && (
          <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-[var(--mt-muted)]">
            <input
              type="checkbox"
              className="size-3.5 accent-[var(--mt-accent)]"
              checked={selectableNodes.every((node) => selected.has(node.uuid))}
              onChange={({ target: { checked } }) => setSelected((previous) => {
                const next = new Set(previous);
                for (const node of selectableNodes) {
                  if (checked) next.add(node.uuid);
                  else next.delete(node.uuid);
                }
                return next;
              })}
            />
            {t("common.selectAll", zh ? "全选" : "Select all")}
          </label>
        )}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        <DndContext
          sensors={sensors}
          collisionDetection={groupCollision}
          onDragStart={() => setDragOrder(ordered.map((node) => node.uuid))}
          onDragCancel={() => setDragOrder(null)}
          onDragEnd={(event) => void reorder(event)}
        >
          {[...visibleGroups].map(([name, members]) => (
            <section key={name} className="mb-2">
              <DesktopGroupHeader
                title={name || t("pulse.common.defaultGroup")}
                count={members.length}
                collapsed={collapsed.has(name)}
                onToggle={() => setCollapsed((previous) => {
                  const next = new Set(previous);
                  if (next.has(name)) next.delete(name);
                  else next.add(name);
                  return next;
                })}
              />
              {!collapsed.has(name) && (
                <SortableContext items={members.map((node) => node.uuid)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-1">
                    {members.map((node) => {
                      const online = onlineIds.has(node.uuid);
                      return (
                        <SortableRow
                          key={node.uuid}
                          node={node}
                          status={online ? "online" : live_data ? "offline" : "pending"}
                          live={online ? live_data?.data?.data[node.uuid] : undefined}
                          view={view}
                          selected={selected.has(node.uuid)}
                          onSelect={selectNode}
                          onContextMenu={openContextMenu}
                          settings={settings}
                          isSnapshotBackend={isSnapshotBackend}
                          canReorder={!saving && members.length > 1}
                        />
                      );
                    })}
                  </div>
                </SortableContext>
              )}
            </section>
          ))}
        </DndContext>
        {visibleGroups.size === 0 && (
          <div className="flex min-h-full flex-col items-center justify-center py-10 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-[12px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] text-[var(--mt-muted)]">
              <Search size={20} aria-hidden />
            </div>
            <h2 className="mt-3 text-sm font-semibold text-[var(--mt-ink)]">
              {t("admin.nodeTable.noMatches", zh ? "没有符合条件的服务器" : "No servers match your search")}
            </h2>
            <DesktopButton className="mt-4" onClick={onClearSearch}>
              {t("pulse.common.clearSearch", zh ? "清除搜索" : "Clear search")}
            </DesktopButton>
          </div>
        )}
      </div>
      <DesktopFooterStatus
        left={t("nodeCard.totalNodes", { total: nodes.length, online: nodes.filter((node) => onlineIds.has(node.uuid)).length })}
        right={selectedCount > 0 ? t("admin.nodeTable.selectedCount", { count: selectedCount, defaultValue: zh ? "已选择 {{count}} 项" : "{{count}} selected" }) : undefined}
      />
      <DesktopContextMenu menu={menu} onClose={closeContextMenu} />
    </>
  );
}
