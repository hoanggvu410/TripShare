import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { TripRole } from "@/generated/prisma/client";
import { classifyDateChange } from "@/modules/planning/domain/date-transform";
import {
  decodeDateIntent,
  encodeDateIntent,
  type PendingDateChange,
} from "@/modules/planning/domain/date-intent";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import { AppError } from "@/shared/http/errors";
import { canonicalRoomId, liveblocksServer } from "@/modules/collaboration/server";

/** Báo lỗi trạng thái lịch không xác minh được. */
function invalid(): never {
  throw new AppError({
    code: "UNAUTHORIZED_DATE_STATE",
    message: "Plan calendar state cannot be verified.",
    status: 409,
  });
}

/** Đọc và kiểm tra yêu cầu đổi ngày đang chờ. */
export async function readValidatedDateIntent(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<PendingDateChange | null> {
  const room = await liveblocksServer().getRoom(canonicalRoomId(tripId));
  let intent: PendingDateChange | null;
  try {
    intent = decodeDateIntent(room.metadata.pendingDateChange);
  } catch {
    return invalid();
  }
  if (!intent) return null;
  const owner = await transaction.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId: intent.actorUserId } },
    select: { role: true },
  });
  if (owner?.role !== TripRole.OWNER) return invalid();
  try {
    if (
      classifyDateChange(
        intent.fromStartDate,
        intent.fromEndDate,
        intent.toStartDate,
        intent.toEndDate,
      ) !== intent.operationKind
    ) {
      return invalid();
    }
  } catch {
    return invalid();
  }
  return intent;
}

/** Ghi yêu cầu đổi ngày vào phòng. */
export async function writeDateIntent(tripId: string, intent: PendingDateChange): Promise<void> {
  await liveblocksServer().updateRoom(canonicalRoomId(tripId), {
    metadata: { pendingDateChange: encodeDateIntent(intent) },
  });
}

/** Xóa yêu cầu đổi ngày khỏi phòng. */
export async function clearDateIntent(tripId: string): Promise<void> {
  await liveblocksServer().updateRoom(canonicalRoomId(tripId), {
    metadata: { pendingDateChange: null },
  });
}

/** Lấy ngày đầu và cuối của chuyến đi dạng chuỗi. */
export function sqlDateBounds(trip: { startDate: Date; endDate: Date }) {
  return {
    startDate: serializeCalendarDate(trip.startDate),
    endDate: serializeCalendarDate(trip.endDate),
  };
}

/** Đòi điều kiện đúng, sai thì báo lỗi trạng thái lịch. */
export function assertDateState(condition: unknown): asserts condition {
  if (!condition) invalid();
}
