import type { Metadata } from "next";
import { PortalApp } from "@/components/portal/portal-app";

export const metadata: Metadata = {
  title: "머전대학교 통합정보시스템 (모의)",
  description: "캡스톤 시연용으로 만든 가상 대학의 모의 통합정보시스템입니다. 모든 자료는 합성자료입니다.",
};

export default function PortalPage() {
  return <PortalApp />;
}
