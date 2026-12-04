// All public times are shown in East Africa Time (UTC+3).
const eat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Kampala",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "15 Nov 2026, 14:05 EAT" */
export function formatEAT(date: Date) {
  return `${eat.format(date)} EAT`;
}

const eatShortDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "short" });
const eatTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hour12: false });

/** Compact form for headline lists: { day: "15 Nov", time: "14:05" } (EAT). */
export function formatEATShort(date: Date) {
  return { day: eatShortDay.format(date), time: eatTime.format(date) };
}
