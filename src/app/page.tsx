import { StatusDesk } from "@/components/status-desk";
import { INITIAL_SERVICES, INITIAL_UPDATES } from "@/data/status";

export default function HomePage() {
  return (
    <StatusDesk
      initialServices={INITIAL_SERVICES}
      initialUpdates={INITIAL_UPDATES}
    />
  );
}
