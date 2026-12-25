import "server-only";

import {
  ASSISTANT_CONVERSATIONS_MAX,
  ASSISTANT_STORED_MESSAGES_MAX,
  ASSISTANT_TITLE_MAX_LENGTH,
  assistantStoredMessagesSchema,
  type AssistantConversationDto,
  type AssistantConversationSummaryDto,
  type AssistantPlaceDto,
  type AssistantStoredMessage,
} from "@/modules/community/domain/assistant";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

// Plan 41 L24. Every query is filtered by userId: a conversation is visible to its owner only, and
// somebody else's id answers exactly like one that does not exist.

/** Tạo lỗi không tìm thấy cuộc trò chuyện. */
const conversationNotFound = () =>
  new AppError({
    code: "CONVERSATION_NOT_FOUND",
    message: "This conversation no longer exists.",
    status: 404,
  });

/** Đọc danh sách tin nhắn đã lưu; dữ liệu hỏng coi như rỗng. */
function readMessages(value: unknown): AssistantStoredMessage[] {
  const parsed = assistantStoredMessagesSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** Đổi danh sách tin nhắn sang kiểu JSON của Prisma. */
function toJson(messages: AssistantStoredMessage[]): Prisma.InputJsonValue {
  return messages as unknown as Prisma.InputJsonValue;
}

/** Đặt tên cuộc trò chuyện theo câu hỏi đầu tiên. */
function titleFrom(question: string): string {
  const line = question.replace(/\s+/g, " ").trim();
  const characters = Array.from(line);
  return characters.length <= ASSISTANT_TITLE_MAX_LENGTH
    ? line
    : `${characters.slice(0, ASSISTANT_TITLE_MAX_LENGTH - 1).join("")}…`;
}

/** Danh sách cuộc trò chuyện của tôi, mới nhất trước. */
export async function listAssistantConversations(
  userId: string,
): Promise<AssistantConversationSummaryDto[]> {
  const rows = await prisma.assistantConversation.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: ASSISTANT_CONVERSATIONS_MAX,
    select: { id: true, title: true, updatedAt: true },
  });
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}

/** Đọc một cuộc trò chuyện của tôi. */
export async function getAssistantConversation(
  userId: string,
  conversationId: string,
): Promise<AssistantConversationDto> {
  const row = await prisma.assistantConversation.findFirst({
    where: { id: conversationId, userId },
    select: { id: true, title: true, tripId: true, messages: true, updatedAt: true },
  });
  if (!row) throw conversationNotFound();
  return {
    id: row.id,
    title: row.title,
    tripId: row.tripId,
    messages: readMessages(row.messages),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Xóa một cuộc trò chuyện của tôi. */
export async function deleteAssistantConversation(
  userId: string,
  conversationId: string,
): Promise<void> {
  const { count } = await prisma.assistantConversation.deleteMany({
    where: { id: conversationId, userId },
  });
  if (count === 0) throw conversationNotFound();
}

/** Xóa toàn bộ lịch sử trò chuyện của tôi. */
export async function deleteAllAssistantConversations(userId: string): Promise<void> {
  await prisma.assistantConversation.deleteMany({ where: { userId } });
}

export interface AssistantTurn {
  question: string;
  reply: string;
  places: AssistantPlaceDto[];
}

/**
 * Adds one finished question and answer. An id that is not the user's (deleted in another tab)
 * starts a new conversation. Only the newest ASSISTANT_STORED_MESSAGES_MAX messages of a
 * conversation and the newest ASSISTANT_CONVERSATIONS_MAX conversations of a person are kept.
 */
/** Lưu một lượt hỏi đáp, trả về id cuộc trò chuyện. */
export async function saveAssistantTurn(
  userId: string,
  target: { conversationId?: string; tripId: string | null },
  turn: AssistantTurn,
): Promise<string> {
  const added: AssistantStoredMessage[] = [
    { role: "user", content: turn.question, places: [] },
    { role: "assistant", content: turn.reply, places: turn.places },
  ];
  return prisma.$transaction(async (transaction) => {
    if (target.conversationId) {
      const [locked] = await transaction.$queryRaw<{ messages: unknown }[]>`
        SELECT "messages" FROM "AssistantConversation"
        WHERE "id" = ${target.conversationId} AND "userId" = ${userId}
        FOR UPDATE`;
      if (locked) {
        await transaction.assistantConversation.update({
          where: { id: target.conversationId },
          data: {
            messages: toJson(
              [...readMessages(locked.messages), ...added].slice(-ASSISTANT_STORED_MESSAGES_MAX),
            ),
          },
        });
        return target.conversationId;
      }
    }
    const { id } = await transaction.assistantConversation.create({
      data: {
        userId,
        tripId: target.tripId,
        title: titleFrom(turn.question),
        messages: toJson(added),
      },
      select: { id: true },
    });
    const old = await transaction.assistantConversation.findMany({
      where: { userId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: ASSISTANT_CONVERSATIONS_MAX,
      select: { id: true },
    });
    if (old.length > 0) {
      await transaction.assistantConversation.deleteMany({
        where: { id: { in: old.map((row) => row.id) } },
      });
    }
    return id;
  });
}
