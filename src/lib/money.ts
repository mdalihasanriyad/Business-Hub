/** Money is integer poisha on the wire (BDT x 100). Inputs are validated with /^\d+(\.\d{1,2})?$/ first. */
export function toPoisha(s: string): number {
  const [whole, frac = ''] = s.trim().split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}
export const fromPoisha = (p: number): string => (p / 100).toFixed(2);
