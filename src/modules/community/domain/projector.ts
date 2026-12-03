import type { PlanDocumentSnapshot } from "@/modules/collaboration/domain/yjs-document";
import type { PublicPlanSnapshotV1 } from "@/modules/community/domain/dto";
import { publicPlanSnapshotV1Schema } from "@/modules/community/domain/validation";
import { AppError } from "@/shared/http/errors";

export interface PublicSnapshotPlaceSource {
  id: string;
  tripId: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  category: string | null;
  archivedAt: Date | null;
}

/** Tạo lỗi khi lịch trình không thể xuất bản an toàn. */
function invalidSnapshot(): AppError {
  return new AppError({
    code: "INVALID_PUBLICATION_SNAPSHOT",
    message: "The current Plan cannot be published safely.",
    status: 409,
  });
}

/** Lấy id các địa điểm được lịch trình sử dụng. */
export function referencedPlaceIds(snapshot: PlanDocumentSnapshot): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const day of snapshot.days) {
    for (const item of day.items) {
      if (!seen.has(item.placeId)) {
        seen.add(item.placeId);
        ids.push(item.placeId);
      }
    }
  }
  return ids;
}

/** Tạo bản chụp công khai, chỉ giữ dữ liệu được phép công khai. */
export function projectPublicPlanSnapshot(
  tripId: string,
  plan: PlanDocumentSnapshot,
  placeRows: PublicSnapshotPlaceSource[],
): PublicPlanSnapshotV1 {
  if (plan.schemaVersion !== 1 || plan.days.length === 0) throw invalidSnapshot();

  const placeById = new Map(placeRows.map((place) => [place.id, place]));
  const ids = referencedPlaceIds(plan);
  const keyById = new Map(ids.map((id, index) => [id, `place_${index + 1}`]));
  const dayIds = new Set<string>();
  const itemIds = new Set<string>();

  const places = ids.map((id) => {
    const place = placeById.get(id);
    if (
      !place ||
      place.tripId !== tripId ||
      place.archivedAt !== null ||
      !place.name ||
      !Number.isFinite(place.latitude) ||
      !Number.isFinite(place.longitude)
    ) {
      throw invalidSnapshot();
    }
    return {
      key: keyById.get(id)!,
      name: place.name,
      address: place.address,
      latitude: place.latitude,
      longitude: place.longitude,
      category: place.category,
    };
  });

  const days = plan.days.map((day, dayPosition) => {
    if (!day.id || dayIds.has(day.id) || day.dayIndex !== dayPosition + 1) {
      throw invalidSnapshot();
    }
    dayIds.add(day.id);
    return {
      dayIndex: day.dayIndex,
      notes: day.notes ?? null,
      items: day.items.map((item, itemPosition) => {
        const placeKey = keyById.get(item.placeId);
        if (
          !item.id ||
          itemIds.has(item.id) ||
          item.order !== itemPosition ||
          !placeKey ||
          (item.startTime != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.startTime))
        ) {
          throw invalidSnapshot();
        }
        itemIds.add(item.id);
        return {
          placeKey,
          order: item.order,
          startTime: item.startTime ?? null,
          notes: item.notes ?? null,
        };
      }),
    };
  });

  const notes = plan.notes?.trim();
  const result = publicPlanSnapshotV1Schema.safeParse({
    schemaVersion: 1,
    ...(notes ? { notes } : {}),
    places,
    days,
  });
  if (!result.success) throw invalidSnapshot();
  return result.data;
}
