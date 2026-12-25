"use client";

import { planningMessages } from "@/modules/planning/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";

/**
 * Dòng ghi nguồn dưới danh sách gợi ý địa điểm. Photon trả lời trước, LocationIQ khi Photon hỏng;
 * gói miễn phí của LocationIQ bắt buộc có link (plan 34 E-D9, plan 41 L-D19).
 */
export function GeocoderAttribution() {
  const t = useMessages(planningMessages).geocoder;
  return (
    <p className="px-4 pb-2.5 pt-1 text-xs font-normal text-muted-foreground">
      {t.searchBy} {/* Link ghi nguồn LocationIQ */}
      <a
        href="https://locationiq.com"
        target="_blank"
        rel="noopener noreferrer"
        // The list closes when the input loses focus, so the link must not take it: neither a
        // press (it would vanish before the click) nor Tab (focus would be lost with the list).
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
        className="underline underline-offset-2 hover:text-foreground"
      >
        LocationIQ.com
      </a>{" "}
      · {t.osm}
    </p>
  );
}
