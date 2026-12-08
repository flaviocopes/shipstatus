import { StatusDesk } from "@/components/status-desk";
import { INITIAL_SERVICES, INITIAL_UPDATES } from "@/data/status";

export default function HomePage() {
  return (
    <StatusDesk
      services={INITIAL_SERVICES}
      updates={INITIAL_UPDATES}
      modeLabel="STATIC JSON"
    />
  );
}
