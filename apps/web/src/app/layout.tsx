import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BUDDY · 문서·업무 워크스페이스",
  description: "포털 옆에서 장학 담당자의 준비·확인 작업을 대신하는 합성자료 데모. 결과는 포털 연계함으로 보내고, 확정·결재·지급은 포털에서 사람이 합니다.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body>{children}</body>
    </html>
  );
}
