import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import OfflineSupport from "./components/OfflineSupport";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "notes.streaks.quest",
  description: "Outil minimaliste de prise de notes par streaks",
  icons: {
    icon: "/favicon.png?v=1",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    
    <html lang="en">
      <head>
        {/* 👇 Forçage manuel du favicon */}
        <link rel="icon" type="image/png" href="/favicon.png?v=2" />
        {/* Le manifest installe la production : absent de la version de test. */}
        {!process.env.APP_DEV && <link rel="manifest" href="/manifest.json" />}
        <meta name="theme-color" content="#1e90ff" />

      </head>

      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <OfflineSupport />
        {children}
      </body>
    </html>
  );
}
