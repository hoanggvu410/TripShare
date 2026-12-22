import "server-only";

import { randomUUID } from "node:crypto";

import { PlanMode, Prisma, TripRole } from "@/generated/prisma/client";
import {
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import type { PublicPlanSnapshotV1 } from "@/modules/community/domain/dto";
import { recordTripActivity } from "@/modules/trips/server";
import { parseCalendarDate, serializeCalendarDate } from "@/shared/calendar/calendar-date";

/** Where a cloned Trip came from; `null` for a Trip that has no public source (AI-01 draft). */
export interface SnapshotTripAttribution {
  publicPlanId: string;
  authorId: string;
  authorNameSnapshot: string;
}

export interface CreateTripFromSnapshotInput {
  userId: string;
  /** Already validated: unique place keys, days numbered 1..N, items ordered 0..n-1. */
  snapshot: PublicPlanSnapshotV1;
  /** Calendar date `YYYY-MM-DD`; the Trip ends `snapshot.days.length - 1` days later. */
  startDate: string;
  name: string;
  description: string | null;
  destination: string;
  currency: string;
  coverKey: string | null;
  attribution: SnapshotTripAttribution | null;
}

export interface SnapshotTrip {
  id: string;
  startDate: Date;
  endDate: Date;
}

/** Cộng số ngày vào một ngày. */
function addCalendarDays(date: Date, dayCount: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + dayCount);
  return result;
}

/** Đổi chuỗi giờ HH:MM thành kiểu giờ. */
function localTime(value: string | null): Date | null {
  return value ? new Date(`1970-01-01T${value}:00.000Z`) : null;
}

/**
 * Writes a Trip, its OWNER membership, Places, Itineraries with items and the YjsDocument from
 * a snapshot inside the caller's transaction. Shared by PublicPlan clone (M8) and AI-01 drafts;
 * the caller locks and checks the actor (and the source) first.
 */
/** Ghi chuyến đi mới từ bản chụp plan (dùng khi sao chép). */
export async function createTripFromSnapshot(
  transaction: Prisma.TransactionClient,
  input: CreateTripFromSnapshotInput,
): Promise<SnapshotTrip> {
  const { userId, snapshot, attribution } = input;
  const startDate = parseCalendarDate(input.startDate);
  const endDate = addCalendarDays(startDate, snapshot.days.length - 1);
  const placeIdByKey = new Map(snapshot.places.map((place) => [place.key, randomUUID()]));
  const plan: PlanDocumentSnapshot = {
    schemaVersion: 1,
    ...(snapshot.notes ? { notes: snapshot.notes } : {}),
    days: snapshot.days.map((day) => ({
      id: randomUUID(),
      dayIndex: day.dayIndex,
      date: serializeCalendarDate(addCalendarDays(startDate, day.dayIndex - 1)),
      notes: day.notes,
      items: day.items.map((item) => ({
        id: randomUUID(),
        placeId: placeIdByKey.get(item.placeKey)!,
        order: item.order,
        startTime: item.startTime,
        notes: item.notes,
      })),
    })),
  };
  const trip = await transaction.trip.create({
    data: {
      name: input.name,
      description: input.description,
      destination: input.destination,
      startDate,
      endDate,
      currency: input.currency,
      planMode: PlanMode.EDIT,
      coverKey: input.coverKey,
      createdBy: userId,
      sourcePublicPlanId: attribution?.publicPlanId ?? null,
      sourceAuthorId: attribution?.authorId ?? null,
      sourceAuthorNameSnapshot: attribution?.authorNameSnapshot ?? null,
    },
    select: { id: true },
  });
  await transaction.tripMember.create({
    data: { tripId: trip.id, userId, role: TripRole.OWNER },
  });
  if (snapshot.places.length) {
    await transaction.place.createMany({
      data: snapshot.places.map((place) => ({
        id: placeIdByKey.get(place.key)!,
        tripId: trip.id,
        name: place.name,
        address: place.address,
        latitude: place.latitude,
        longitude: place.longitude,
        category: place.category,
        addedBy: userId,
      })),
    });
  }
  for (const day of plan.days) {
    await transaction.itinerary.create({
      data: {
        id: day.id,
        tripId: trip.id,
        date: parseCalendarDate(day.date),
        dayIndex: day.dayIndex,
        notes: day.notes ?? null,
        items: {
          create: day.items.map((item) => ({
            id: item.id,
            placeId: item.placeId,
            order: item.order,
            startTime: localTime(item.startTime ?? null),
            notes: item.notes ?? null,
          })),
        },
      },
    });
  }
  await transaction.yjsDocument.create({
    data: { tripId: trip.id, docState: Buffer.from(encodePlanDocument(plan)) },
  });
  await recordTripActivity(transaction, {
    tripId: trip.id,
    actorId: userId,
    type: "TRIP_CREATED",
    data: {},
  });

  return { id: trip.id, startDate, endDate };
}
