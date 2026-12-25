export const ICON_SETS = ["tech", "bootstrap", "aws", "azure", "gcp"] as const;
export type IconSet = (typeof ICON_SETS)[number];
export const ICON_SIZE = 20;
