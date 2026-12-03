import * as Y from "yjs";

import {
  PLAN_SCHEMA_VERSION,
  decodePlanDocument,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import type { ItineraryDto } from "@/modules/planning/domain/dto";

export interface PlanPreview {
  document: Y.Doc;
  snapshot: PlanDocumentSnapshot;
}

/**
 * Plan 36 G3, G-D7: a read-only copy of the Plan built from the database read model, shown while
 * the realtime connection is being set up. It may lag the live document by a few seconds and has
 * no trip-wide notes (the read model does not keep them). `null` when it cannot be built: the
 * page then shows the loading skeleton as before.
 */
/** Tạo bản xem trước lịch trình từ dữ liệu đã lưu. */
export function buildPlanPreview(itinerary: ItineraryDto | null | undefined): PlanPreview | null {
  if (!itinerary || itinerary.days.length === 0) return null;
  const snapshot: PlanDocumentSnapshot = {
    schemaVersion: PLAN_SCHEMA_VERSION,
    // The read model is already in order; sorting keeps a preview even if it is not.
    days: [...itinerary.days]
      .sort((x, y) => x.dayIndex - y.dayIndex)
      .map((day) => ({
        id: day.id,
        dayIndex: day.dayIndex,
        date: day.date,
        notes: day.notes,
        items: [...day.items]
          .sort((x, y) => x.order - y.order)
          .map((item, position) => ({
            id: item.id,
            placeId: item.placeId,
            order: position,
            startTime: item.startTime,
            notes: item.notes,
          })),
      })),
  };
  try {
    return { document: decodePlanDocument(encodePlanDocument(snapshot)), snapshot };
  } catch {
    return null;
  }
}
