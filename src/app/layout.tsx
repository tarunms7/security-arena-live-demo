import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Security Arena",
  description:
    "A deterministic red-team and blue-team arena with scout, specialist, finding, repair, and verification phases.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
