import { isLocalPhotoStorage, readLocalPhoto } from "@/shared/storage/photo-storage";

// Wave D (plan 33 §4.2): serves the files of the local photo driver (dev and E2E only). It is a
// 404 whenever the environment does not select that driver, which is always the case in production.
type Context = { params: Promise<{ key: string[] }> };

/** API GET /api/v1/dev-photos/[...key]: trả file ảnh lưu cục bộ (chỉ khi phát triển). */
export async function GET(_request: Request, context: Context) {
  if (!isLocalPhotoStorage()) return new Response(null, { status: 404 });
  const { key } = await context.params;
  const file = await readLocalPhoto(key.join("/"));
  if (!file) return new Response(null, { status: 404 });
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "content-type": file.contentType,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
