import { GeistMono } from "geist/font/mono";
import { GeistPixelSquare } from "geist/font/pixel";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gone for Good",
  description: "An agent that finds one customer's data in every corner of a shop, deletes it, and proves that it is gone.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${GeistPixelSquare.variable}`}>
      <body className="min-h-dvh antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-lg focus:bg-background focus:p-2">Skip to the page</a>
        <header className="border-b">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
            <Link href="/" translate="no" className="font-pixel text-lg">Gone for Good</Link>
            <nav aria-label="Site" className="flex items-center gap-5 text-sm text-muted-foreground">
              <Link href="/scores" className="hover:text-foreground">Scores</Link>
              <a href="https://github.com/vignesh69420/gone-for-good" className="hover:text-foreground">Code</a>
            </nav>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-7xl px-4 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
