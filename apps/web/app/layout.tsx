import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./style.css";

export const metadata: Metadata = {
  title: "SayGo!",
  description: "PSLE English Oral Practice",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en-SG"><body>
    <header><Link href="/">SayGo!</Link></header>
    <main>{children}</main>
  </body></html>;
}
