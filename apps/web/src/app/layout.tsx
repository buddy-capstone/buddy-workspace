import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BUDDY · 문서·업무 워크스페이스",
  description: "업무를 설명하면 카드·일정·문서 폴더를 준비하는 합성자료 데모. 장학 업무를 접수부터 모의 지급 대사까지 처리합니다.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body>{children}</body>
    </html>
  );
}
