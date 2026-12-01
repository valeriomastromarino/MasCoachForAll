import { Suspense } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import Analisi from "@/components/sections/Analisi";

export default function Page() {
  // The tab is read from the address, which is only known at request time: inside a Suspense boundary.
  return (
    <Suspense fallback={<div className="p-4"><PageSkeleton /></div>}>
      <Analisi />
    </Suspense>
  );
}
