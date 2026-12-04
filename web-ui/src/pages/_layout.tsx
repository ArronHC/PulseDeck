import { LiveDataProvider } from "@/contexts/LiveDataContext";
import TopHeaderShell from "../components/hub/TopHeaderShell";
import { Outlet, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import { SURFACE_MOTION } from "@/lib/motion";
import { useViewTransitionActive } from "@/lib/viewTransitionState";
import { RevealBoundary } from "@/components/motion/reveal";

const InnerLayout = () => {
  const location = useLocation();
  const viewTransitionActive = useViewTransitionActive();
  const routeSection = location.pathname.split("/").filter(Boolean)[0] ?? "overview";

  return (
    <div className="mt-desktop-app km-layout layout flex h-screen w-screen flex-col overflow-hidden bg-[var(--mt-shell)] text-[var(--mt-ink)]">
      <TopHeaderShell />

      <div className="mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[10px] border border-[var(--mt-border)] bg-[var(--mt-panel)]">
        <main className="km-main main-content min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 box-border">
          <div className="mx-auto w-full max-w-[1440px]">
            <motion.div
              key={routeSection}
              initial={viewTransitionActive ? false : SURFACE_MOTION.route.initial}
              animate={SURFACE_MOTION.route.animate}
              transition={SURFACE_MOTION.route.transition}
            >
              <RevealBoundary>
                <Outlet />
              </RevealBoundary>
            </motion.div>
          </div>
        </main>
      </div>
    </div>
  );
};

const IndexLayout = () => {
  return (
    <LiveDataProvider>
      <InnerLayout />
    </LiveDataProvider>
  );
};

export default IndexLayout;
