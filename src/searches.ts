// YouTube lets the whole site search 100 times a day. A cap on each device keeps one person from
// using them all; 40 are enough for a long party.
export const SEARCHES_PER_DAY = 40;

const KEY = "ytdj_searches"; // of the device, whatever the profile

// YouTube's day starts at midnight in California
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

export function searchesUsed(): number {
  try {
    const { day, used } = JSON.parse(localStorage.getItem(KEY) || "{}");
    return day === today() && used > 0 ? used : 0;
  } catch {
    return 0;
  }
}

export function addSearches(count: number) {
  if (!(count > 0)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: today(), used: searchesUsed() + count }));
  } catch {}
}
