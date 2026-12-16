import type { Metadata } from "next";
import { StudioApp } from "@/studio/StudioApp";
import "./studio.css";

export const metadata: Metadata = { title: "Cinematic Studio · Virtual HQ" };
export const dynamic = "force-dynamic";

export default function StudioPage() {
  return <StudioApp />;
}
