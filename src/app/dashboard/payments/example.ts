import { splitBreakdown } from "@/lib/fees";
export { formatNaira } from "@/lib/money";
export function splitBreakdownExample(percent: number) {
  return splitBreakdown(1_000_000, percent); // ₦10,000
}
