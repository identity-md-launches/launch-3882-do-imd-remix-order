import type { Look } from "../../tools/level-rules.mjs";

export interface Palette {
  sky: [string, string, string];
  disc: string;
  water: [string, string, string];
  far: string;
  ridge: string;
  floor: string;
  floorEdge: string;
  shaft: string;
  sea: number; // wave height
  stars: boolean;
  rain: boolean;
}

export const PALETTES: Record<Look, Palette> = {
  dusk: {
    sky: ["#131b3b", "#4a3560", "#a24c4a"], disc: "#ffd7a3", water: ["#1a6372", "#113d5a", "#0a1f3a"],
    far: "#3a2b52", ridge: "#0f3550", floor: "#0a1a30", floorEdge: "#2d5f78", shaft: "255,214,170", sea: 1, stars: false, rain: false,
  },
  dawn: {
    sky: ["#5d9db3", "#f0cba4", "#ffe7c4"], disc: "#fff6de", water: ["#2f9490", "#1a6076", "#0f314e"],
    far: "#8fa9ab", ridge: "#17556c", floor: "#0c2741", floorEdge: "#3f8894", shaft: "255,244,214", sea: 0.8, stars: false, rain: false,
  },
  storm: {
    sky: ["#28333f", "#50606d", "#8b989c"], disc: "#aab5b8", water: ["#33686d", "#1f4757", "#102539"],
    far: "#46535f", ridge: "#1b4252", floor: "#0b1c2c", floorEdge: "#46707c", shaft: "214,230,232", sea: 2, stars: false, rain: true,
  },
  night: {
    sky: ["#050918", "#0e1838", "#243a6c"], disc: "#eef3ff", water: ["#174069", "#0e2749", "#070f25"],
    far: "#121d40", ridge: "#0d2545", floor: "#050c1d", floorEdge: "#29527f", shaft: "200,220,255", sea: 1, stars: true, rain: false,
  },
};

/** Colors that mean the same thing in every look. The interface uses the same values in styles.css. */
export const INK = {
  you: "#ff6b4a",
  youDark: "#c4412c",
  light: "#fff3df",
  danger: "#ff7ab0",
  steel: "#8c9ac6",
  steelDark: "#535f8d",
  steelDeep: "#39426a",
  steelLight: "#cdd6ee",
  dark: "#081526",
  coin: "#ffd24a",
  coinDark: "#7a4a12",
};
