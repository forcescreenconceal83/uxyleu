// free signals: https://194-242-56-10.sslip.io/m/gh
import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";
import { FocusIntent } from "@/components/FocusIntent";
import "./globals.css";

// UI text: IBM Plex Sans. Headings and item titles: Newsreader. Figures: IBM Plex Mono (tabular).
const plexSans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin"], weight: ["400", "500", "600"] });

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Footnote — economic earnings from the 10-K",
  description:
    "Footnote reads a company's 10-K, finds the unusual items in the footnotes and turns reported earnings into economic earnings, with a source for every number.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${plexSans.variable} ${newsreader.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <FocusIntent />
        {children}
      </body>
    </html>
  );
}
