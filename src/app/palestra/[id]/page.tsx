import { Suspense } from "react";
import GymPlayerPage from "@/components/gym/GymPlayerPage";

export default function Page() {
  // The session id is only known at request time, so it is read inside a Suspense boundary.
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted">Carico la seduta…</div>}>
      <GymPlayerPage />
    </Suspense>
  );
}
