// The single app as one file: MasCoach's first start and settings, the frame of components/uno.
import SettingsPage from "@/app/impostazioni/page";
import { CoachServerCard } from "@/components/coach/CoachServerCard";
import { FirstRunGate } from "@/components/firstrun/FirstRun";
import { UnoApp } from "@/components/uno/UnoApp";
import { apiKey } from "@/lib/intervals/credentials.browser";
import { DemoBanner, IntervalsKeyCard, IntervalsKeyStep } from "../standalone/IntervalsKey";

export function App() {
  return (
    <FirstRunGate needsKey={!apiKey()} KeyStep={IntervalsKeyStep}>
      <UnoApp
        header={<DemoBanner />}
        settings={
          <>
            <SettingsPage />
            <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pb-6">
              <IntervalsKeyCard />
              <CoachServerCard />
            </div>
          </>
        }
      />
    </FirstRunGate>
  );
}
