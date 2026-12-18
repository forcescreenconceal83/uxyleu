import type { Metadata } from "next";
import { Suspense } from "react";
import { Desk } from "@/components/desk/Desk";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Desk — Footnote" };

// The desk reads the run from the URL (useSearchParams), so it renders on the
// client inside Suspense; the dark shell is prerendered.
export default function DeskPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh flex-col bg-ink text-white">
          <div className="flex h-12 items-center border-b border-white/10 px-4 md:px-6">
            <Logo />
          </div>
        </div>
      }
    >
      <Desk />
    </Suspense>
  );
}
