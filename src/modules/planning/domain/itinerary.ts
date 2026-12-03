/** Kiểm tra ngày nằm trong chuyến đi. */
export function isItineraryDateInRange(date: Date, startDate: Date, endDate: Date): boolean {
  return date >= startDate && date <= endDate;
}
