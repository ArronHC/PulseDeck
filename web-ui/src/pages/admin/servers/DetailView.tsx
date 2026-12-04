import { lazy, Suspense } from "react";
import type { NodeDetail } from "@/contexts/NodeDetailsContext";
import type { NodeDialogProps } from "./types";

const loadDetailDrawer = () => import("./DetailDrawer");
const DetailDrawer = lazy(loadDetailDrawer);

export default function DetailView({ node, open, setOpen }: { node: NodeDetail } & NodeDialogProps) {
  return (
    <Suspense fallback={null}>
      <DetailDrawer node={node} open={open} onOpenChange={setOpen} />
    </Suspense>
  );
}
