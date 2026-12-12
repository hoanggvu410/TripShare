/** A Content-Disposition-safe file name: ASCII letters and digits, Vietnamese marks removed. */
/** Tạo tên file ASCII an toàn từ tên chuyến đi. */
export function asciiFileName(name: string, extension: string, fallback = "trip"): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .replace(/[^0-9A-Za-z]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `${base || fallback}.${extension}`;
}
