"use client";

// /palestra/[id]: the gym player for one of the ready-made sessions.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { planById } from "@/lib/gym/exercises";
import { GymPlayer } from "./GymPlayer";

export default function GymPlayerPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const plan = planById(id ?? "");
  if (!plan) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-6">
        <div className="rounded-[20px] p-5" style={{ background: "var(--surface)", boxShadow: "var(--card-shadow)" }}>
          <p className="text-sm font-medium">Questa seduta non c&apos;è più.</p>
          <Link href="/palestra" className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium" style={{ background: "var(--accent-bg)", color: "var(--accent-ink)" }}>
            Torna alla Palestra
          </Link>
        </div>
      </div>
    );
  }
  return <GymPlayer key={plan.id} plan={plan} onExit={() => router.push("/palestra")} />;
}
