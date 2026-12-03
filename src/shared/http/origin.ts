/** Kiểm tra nguồn của yêu cầu thay đổi dữ liệu. */
export function isAllowedMutationOrigin(origin: string | null, appUrl: string): boolean {
  return Boolean(origin && origin === new URL(appUrl).origin);
}
