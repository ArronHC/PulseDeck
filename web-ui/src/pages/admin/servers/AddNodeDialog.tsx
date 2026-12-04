import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Dialog, TextField } from "@radix-ui/themes";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { DesktopButton } from "@/components/desktop/DesktopPrimitives";
import { useNodeDetails } from "@/contexts/NodeDetailsContext";
import { addClient } from "./api";

export function AddNodeTrigger() {
  const { t } = useTranslation();
  return (
    <Dialog.Trigger>
      <DesktopButton variant="primary" data-guide="add-node">
        <Plus size={14} aria-hidden />
        {t("admin.nodeTable.addNode")}
      </DesktopButton>
    </Dialog.Trigger>
  );
}

export default function AddNodeDialog({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { refresh } = useNodeDetails();
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleAddNode(event: FormEvent<HTMLFormElement>) {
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
      setOpen(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      {children}
      <Dialog.Content>
        <Dialog.Title>{t("admin.nodeTable.addNode")}</Dialog.Title>
        <form onSubmit={handleAddNode} className="space-y-4">
          <TextField.Root
            ref={inputRef}
            placeholder={t("admin.nodeTable.nameOptional")}
            aria-label={t("admin.nodeTable.nameOptional")}
            className="[&_input]:placeholder:text-[var(--mt-muted)]"
          />
          <div className="flex justify-end">
            <DesktopButton type="submit" variant="primary" disabled={loading}>
              {t("admin.nodeTable.addNode")}
            </DesktopButton>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}
