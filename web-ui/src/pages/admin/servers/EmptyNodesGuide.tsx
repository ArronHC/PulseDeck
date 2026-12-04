import { Server } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AddNodeTrigger } from "./AddNodeDialog";

export default function EmptyNodesGuide() {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4">
      <div className="flex min-h-full flex-col items-center justify-center py-10 text-center">
        <div className="grid h-11 w-11 place-items-center rounded-[12px] border border-[var(--mt-border-strong)] bg-[var(--mt-card)] text-[var(--mt-muted)]">
          <Server size={20} aria-hidden />
        </div>
        <h2 className="mt-3 text-sm font-semibold text-[var(--mt-ink)]">{t("admin.nodeTable.emptyGuide.title", "No servers yet")}</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--mt-muted)]">
          {t("admin.nodeTable.emptyGuide.connectHint", zh ? "手动添加服务器，或使用自动发现批量接入。" : "Add a server or use auto-discovery to connect several at once.")}
        </p>
        <div className="mt-4"><AddNodeTrigger /></div>
      </div>
    </div>
  );
}
