import type { NodeDetail } from "@/contexts/NodeDetailsContext";
import type { InstallOptionsState } from "./useInstallOptions";
import type { NodeDialogProps } from "./types";
import DeleteButton from "./DeleteButton";
import GenerateCommandButton from "./GenerateCommandButton";
import EditButton from "./EditButton";
import BillingButton from "./BillingButton";
import TrafficButton from "./TrafficButton";

export type NodeAction = "install" | "edit" | "traffic" | "billing" | "delete" | "details";

export default function ActionButtons({
  node,
  defaultTimezone,
  installState,
  generateCommand,
  action,
  setAction,
}: {
  node: NodeDetail;
  defaultTimezone?: string;
  installState: InstallOptionsState;
  generateCommand: () => string;
  action: NodeAction | null;
  setAction: (action: NodeAction | null) => void;
}) {
  const dialog = (name: NodeAction): NodeDialogProps => ({
    open: action === name,
    setOpen: (open) => setAction(open ? name : null),
  });

  return (
    <div className="flex shrink-0 items-center gap-2 px-1.5 opacity-100 transition-opacity pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
      <GenerateCommandButton {...dialog("install")} installState={installState} generateCommand={generateCommand} />
      <EditButton {...dialog("edit")} node={node} />
      <TrafficButton {...dialog("traffic")} node={node} defaultTimezone={defaultTimezone} />
      <BillingButton {...dialog("billing")} node={node} />
      <DeleteButton {...dialog("delete")} node={node} />
    </div>
  );
}
