import { useNodeDetails } from "@/contexts/NodeDetailsContext";
import { Popover } from "@radix-ui/themes";
import { Radar, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DesktopButton,
  DesktopSearchInput,
  DesktopSegmented,
  DesktopToolbar,
} from "@/components/desktop/DesktopPrimitives";
import type { SettingsResponse } from "@/lib/api";
import { AddNodeTrigger } from "./AddNodeDialog";
import AutoDiscoverySection from "./AutoDiscoverySection";
import type { ServerView } from "./types";

export default function Header({
  searchTerm,
  setSearchTerm,
  view,
  setView,
  settings,
  settingsLoading,
  isEmpty,
}: {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  view: ServerView;
  setView: (view: ServerView) => void;
  settings: SettingsResponse;
  settingsLoading: boolean;
  isEmpty: boolean;
}) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const { refresh } = useNodeDetails();
  const discoveryLabel = t("admin.nodeTable.autoDiscovery.title", zh ? "自动发现" : "Auto-discovery");

  return (
    <DesktopToolbar
      className="shrink-0"
      left={!isEmpty && (
        <>
          <DesktopSearchInput
            className="min-w-40 max-w-md flex-1 [&_input]:placeholder:text-[var(--mt-muted)]"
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
      )}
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
          {!isEmpty && <AddNodeTrigger />}
        </>
      }
    />
  );
}
