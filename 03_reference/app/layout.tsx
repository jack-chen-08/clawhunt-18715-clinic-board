import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "社区诊所排班与候补看板",
  description: "周排班、请假腾空、候补自动补位、跨周草稿与导出",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">
        <header className="border-b border-slate-300 bg-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
            <h1 className="text-lg font-semibold text-slate-900">社区诊所排班与候补看板</h1>
            <nav className="flex gap-4 text-sm">
              <a className="text-sky-800 underline" href="/schedule">
                周排班
              </a>
              <a className="text-sky-800 underline" href="/stats">
                工时统计
              </a>
              <a className="text-sky-800 underline" href="/audit">
                审计日志
              </a>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-4">{children}</main>
      </body>
    </html>
  );
}
