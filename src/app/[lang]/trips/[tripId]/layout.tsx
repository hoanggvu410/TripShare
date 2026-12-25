import { OfflineAutoRefresh } from "@/modules/planning/ui/offline-auto-refresh";

type TripLayoutProps = Readonly<{
  children: React.ReactNode;
  params: Promise<{ lang: string; tripId: string }>;
}>;

/** Layout trang chuyến đi: nội dung con, kèm làm mới bản offline (nếu đã lưu) trong nền. */
export default async function TripLayout({ children, params }: TripLayoutProps) {
  const { tripId } = await params;
  return (
    <>
      {children}
      <OfflineAutoRefresh tripId={tripId} />
    </>
  );
}
