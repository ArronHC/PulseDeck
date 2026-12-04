import { useState } from "react";
import { NodeDetailsProvider } from "@/contexts/NodeDetailsContext";
import { LiveDataProvider } from "@/contexts/LiveDataContext";
import { Skeletonize } from "@/components/ui/skeleton";
import { PLACEHOLDER_NODES } from "./servers/placeholderNodes";
import useServerList from "./servers/useServerList";
import EmptyNodesGuide from "./servers/EmptyNodesGuide";
import Header from "./servers/Header";
import NodeTable from "./servers/NodeTable";
import type { ServerView } from "./servers/types";

export default function NodeDetailsPage() {
  return (
    <NodeDetailsProvider>
      <LiveDataProvider>
        <Layout />
      </LiveDataProvider>
    </NodeDetailsProvider>
  );
}

function Layout() {
  const { nodeDetail, error, settings, settingsLoading, pending, isEmpty } =
    useServerList();
  const [searchTerm, setSearchTerm] = useState("");
  const [view, setView] = useState<ServerView>("simple");

  return (
    <div className="km-page-admin-index flex h-full min-h-0 flex-col">
      <Header
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        view={view}
        setView={setView}
        settings={settings}
        settingsLoading={settingsLoading}
      />
      {error && <p role="alert" className="px-4 py-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      {isEmpty ? (
        <EmptyNodesGuide />
      ) : pending ? (
        <Skeletonize loading className="km-setting-card-skeleton">
          <div className="pointer-events-none" inert aria-hidden>
            <NodeTable nodes={PLACEHOLDER_NODES} searchTerm="" view={view} settings={settings} />
          </div>
        </Skeletonize>
      ) : (
        <NodeTable nodes={nodeDetail} searchTerm={searchTerm} view={view} settings={settings} />
      )}
    </div>
  );
}
