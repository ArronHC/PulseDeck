import { Server } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function EmptyNodesGuide() {
  const { t } = useTranslation();
  return (
    <div className="flex max-w-md items-start gap-3 px-4 py-8">
      <Server size={18} className="mt-0.5 shrink-0 text-[var(--mt-muted)]" />
      <div>
        <h2 className="text-sm font-semibold">{t("admin.nodeTable.emptyGuide.title", "No servers yet")}</h2>
        <p className="mt-1 text-xs text-[var(--mt-muted)]">
          {t("admin.nodeTable.emptyGuide.description", "Add a node or use auto-discovery to connect multiple servers.")}
        </p>
      </div>
    </div>
  );
}
