import Archive from "@/components/archive/Archive";
import { GuidedTestCard } from "@/components/sections/GuidedTestCard";

// The Test page: the guided tests on top (1 December 2026), then the tests already done.
export default function Page() {
  return <Archive section="test" initialFilter="test" intro={<GuidedTestCard />} />;
}
