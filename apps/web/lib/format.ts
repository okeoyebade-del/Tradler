import { assetByContract, EXPLORER } from "./config";

const UNIT = 10_000_000n; // 7 decimals

/** "1180.5" → 11805000000n. Returns null when the input isn't a valid positive amount. */
export function toStroops(input: string): bigint | null {
  const clean = input.replace(/,/g, "").trim();
  if (!/^\d+(\.\d{0,7})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  return BigInt(whole) * UNIT + BigInt((frac + "0000000").slice(0, 7));
}

/** 11805000000n → "1,180.50". At least 2 decimals, at most 7, never drops a non-zero digit. */
export function formatAmount(stroops: bigint | number | string): string {
  const v = BigInt(stroops);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = (abs / UNIT).toLocaleString("en-US");
  let frac = (abs % UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  if (frac.length < 2) frac = frac.padEnd(2, "0");
  return `${neg ? "−" : ""}${whole}.${frac}`;
}

/** Split for display: ["1,180", ".00"] so decimals can be muted. */
export function splitAmount(stroops: bigint): [string, string] {
  const s = formatAmount(stroops);
  const i = s.indexOf(".");
  return [s.slice(0, i), s.slice(i)];
}

export function assetCode(tokenContract: string): string {
  return assetByContract(tokenContract)?.code ?? "TOKEN";
}

/** GABCD…WXYZ (4 + 4). */
export function shortAddress(addr: string): string {
  if (!addr) return "";
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

export function shortHash(hash: string): string {
  return `${hash.slice(0, 4)}…${hash.slice(-4)}`;
}

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const accountUrl = (addr: string) => `${EXPLORER}/account/${addr}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "29 Nov, 09:42" (year added when not the current year). */
export function formatDateTime(unixSeconds: bigint | number | undefined | null): string {
  if (unixSeconds === undefined || unixSeconds === null) return "";
  const d = new Date(Number(unixSeconds) * 1000);
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const year = d.getFullYear() === new Date().getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${time}`;
}

/** "4 December 2026" */
export function formatDateLong(unixSeconds: bigint | number): string {
  const d = new Date(Number(unixSeconds) * 1000);
  return `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

/** "2 d 14 h" / "3 h 05 m" / "4 m" */
export function formatDuration(seconds: number): string {
  if (seconds <= 0) return "0 m";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} m`;
  return `${Math.max(m, 1)} m`;
}

export function relativeTime(unixSeconds: bigint | number): string {
  const diff = Date.now() / 1000 - Number(unixSeconds);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 2 * 86400) return "Yesterday";
  return formatDateTime(unixSeconds).split(",")[0];
}
