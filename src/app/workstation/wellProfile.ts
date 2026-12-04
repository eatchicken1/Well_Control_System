export interface WellSectionProfile {
  casings: { name: string; shoe: number; top?: number; outside?: number }[];
  openHoleMm?: number;
}
