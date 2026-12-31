import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { AuthProvider } from "@/context/AuthContext";
import { AccountCartProvider } from "@/components/providers/AccountCartProvider";
import { SitePreloader } from "@/components/ui/SitePreloader";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-heading",
  display: "swap",
});

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Nutrigram – Wholesome Flours, Seeds & Natural Foods",
  description:
    "Nutrigram online store for fresh flours, seeds, and natural food products.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${figtree.variable}`}>
      <body>
        <AuthProvider>
          <AccountCartProvider>
            <SitePreloader />
            {children}
          </AccountCartProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

