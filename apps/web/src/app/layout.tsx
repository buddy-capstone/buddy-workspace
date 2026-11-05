import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const pretendard = localFont({
  src: "./fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "45 920",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/JetBrainsMono-Regular.woff2",
  variable: "--font-jetbrains-mono",
  weight: "400",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "BUDDY · 장학행정 사전검토 워크스페이스",
  description: "인터뷰 전 업무 가설을 합성자료로 살펴보는 장학행정 사전검토·부서 인계 워크스페이스. 추천, 증빙, 결재와 모의 지급 결과를 연결합니다.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${pretendard.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
