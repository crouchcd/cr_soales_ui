import { DashboardRail } from "@/components/dashboard-rail";
import {
  UploadSessionProvider,
  UploadStatusCard,
} from "@/components/upload-session";

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <UploadSessionProvider>
      <div className="soales-page min-h-dvh overflow-x-hidden">
        <DashboardRail statusSlot={<UploadStatusCard />} />

        <main className="soales-rail-offset min-h-dvh p-6 md:p-16">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </UploadSessionProvider>
  );
}
