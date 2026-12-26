export type Point = { readonly x: number; readonly y: number };
export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type Face = "top" | "right" | "bottom" | "left";

export const LABEL_CLEAR = 10;

const PORT_INSET = 24;
export const PORT_PITCH = 24;
export const portRoom = (ends: number): number => 2 * PORT_INSET + Math.max(0, ends - 1) * PORT_PITCH;
