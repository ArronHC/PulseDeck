import { useRef, useState } from "react";
import { useNodeDetails } from "@/contexts/NodeDetailsContext";
import { Dialog, Popover, TextField } from "@radix-ui/themes";
import { Plus, Radar, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  DesktopButton,
  DesktopSearchInput,
  DesktopSegmented,
  DesktopToolbar,
} from "@/components/desktop/DesktopPrimitives";
import type { SettingsResponse } from "@/lib/api";
import { addClient } from "./api";
import AutoDiscoverySection from "./AutoDiscoverySection";
import type { ServerView } from "./types";

export default function Header({
  searchTerm,
  setSearchTerm,
  view,
  setView,
  settings,
  settingsLoading,
}: {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  view: ServerView;
  setView: (view: ServerView) => void;
  settings: SettingsResponse;
  settingsLoading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const { refresh } = useNodeDetails();
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const discoveryLabel = t("admin.nodeTable.autoDiscovery.title", zh ? "自动发现" : "Auto-discovery");

  async function handleAddNode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      await addClient(inputRef.current?.value || "");
      refresh();
    } catch (error) {
      toast.error(`${t("common.error", "Error")}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setLoading(false);
      setDialogOpen(false);
    }
  }

  return (
    <DesktopToolbar
      className="shrink-0"
      left={
        <>
          <DesktopSearchInput
            className="min-w-40 max-w-md flex-1"
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder={t("admin.nodeTable.searchHosts", zh ? "搜索名称、地址或标签" : "Search hosts, addresses or tags")}
          />
          <DesktopSegmented<ServerView>
            value={view}
            onChange={setView}
            options={[
              { value: "simple", label: t("admin.nodeTable.simple", zh ? "简洁" : "Simple") },
              { value: "detailed", label: t("admin.nodeTable.detailed", zh ? "详细" : "Detailed") },
            ]}
          />
        </>
      }
      right={
        <>
          <DesktopButton onClick={refresh} title={t("pulse.common.refresh")} aria-label={t("pulse.common.refresh")}>
            <RefreshCw size={14} />
          </DesktopButton>
          <Popover.Root>
            <Popover.Trigger>
              <DesktopButton>
                <Radar size={14} />
                {discoveryLabel}
                {settings.auto_discovery_key && <span className="size-1.5 rounded-full bg-emerald-500" aria-label={t("pulse.common.enable")} />}
              </DesktopButton>
            </Popover.Trigger>
            <Popover.Content align="end" aria-label={discoveryLabel} className="w-[min(28rem,calc(100vw-2rem))]">
              <AutoDiscoverySection settings={settings} loading={settingsLoading} />
            </Popover.Content>
          </Popover.Root>
          <Dialog.Root open={dialogOpen} onOpenChange={setDialogOpen}>
            <Dialog.Trigger>
              <DesktopButton variant="primary" data-guide="add-node">
                <Plus size={14} />
                {t("admin.nodeTable.addNode")}
              </DesktopButton>
            </Dialog.Trigger>
            <Dialog.Content>
              <Dialog.Title>{t("admin.nodeTable.addNode")}</Dialog.Title>
              <form onSubmit={handleAddNode} className="space-y-4">
                <TextField.Root ref={inputRef} placeholder={t("admin.nodeTable.nameOptional")} aria-label={t("admin.nodeTable.nameOptional")} />
                <div className="flex justify-end">
                  <DesktopButton type="submit" variant="primary" disabled={loading}>
                    {t("admin.nodeTable.addNode")}
                  </DesktopButton>
                </div>
              </form>
            </Dialog.Content>
          </Dialog.Root>
        </>
      }
    />
  );
}
