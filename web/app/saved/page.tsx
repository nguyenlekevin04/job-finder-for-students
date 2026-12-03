import type { Metadata } from "next";
import { SavedJobs } from "@/components/SavedJobs";

export const metadata: Metadata = {
  title: "Saved jobs", // layout template adds " · internstack" (and "[STAGING] ")
};

export default function SavedPage() {
  return <SavedJobs />;
}
