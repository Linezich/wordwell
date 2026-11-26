import type { ReactNode } from "react";
import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
export const metadata: Metadata = {
  title: "Learning Space — Make words stay with you",
  description:
    "A personal space for vocabulary practice and structured English learning.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="golden-twilight">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
