// free signals: https://194-242-56-10.sslip.io/m/gh
import Link from "next/link";
import { SceneDeck, type Scene } from "@/components/deck/SceneDeck";
import { Closing } from "@/components/landing/Closing";
import { Hero } from "@/components/landing/Hero";
import { Lanes } from "@/components/landing/Lanes";
import { QuoteReveal } from "@/components/landing/QuoteReveal";
import { Swimlane } from "@/components/landing/Swimlane";
import { WhatItDoes } from "@/components/landing/WhatItDoes";
import { WhyMislead } from "@/components/landing/WhyMislead";
import { Logo } from "@/components/Logo";
import { MotionProvider } from "@/components/motion/MotionProvider";

const SCENES: Scene[] = [
  { title: "Reported isn't earned", tone: "ink", node: <Hero /> },
  { title: "What Footnote does", tone: "paper", node: <WhatItDoes /> },
  { title: "Why reported earnings mislead", tone: "paper", node: <WhyMislead /> },
  { title: "Every number has a sentence", tone: "paper", node: <QuoteReveal /> },
  { title: "Man + Machine", tone: "ink", node: <Lanes /> },
  { title: "The machine reads. The analyst decides.", tone: "paper", node: <Swimlane /> },
  { title: "Every number, sourced", tone: "ink", node: <Closing /> },
];

export default function Home() {
  return (
    <MotionProvider>
      <SceneDeck
        scenes={SCENES}
        header={
          <header className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Logo />
            <Link href="/desk" className="text-sm opacity-80 transition-opacity hover:opacity-100">
              Open the desk →
            </Link>
          </header>
        }
      />
    </MotionProvider>
  );
}
