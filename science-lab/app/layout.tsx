import type { Metadata } from "next";
import "./simple.css";
import "./glass-theme.css";

export const metadata: Metadata = {
  title: "实验室使用登记",
  description: "马路镇中心校本部实验室使用登记与记录管理，一次登记，两表导出。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
