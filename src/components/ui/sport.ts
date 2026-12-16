export const SPORTS = ["tennis", "pickleball"] as const;

export type Sport = (typeof SPORTS)[number];

export const SPORT_LABEL: Record<Sport, string> = {
  tennis: "Tennis",
  pickleball: "Pickleball",
};
