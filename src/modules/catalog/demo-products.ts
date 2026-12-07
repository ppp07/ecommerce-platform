import { rupees } from "@/lib/money";
import type { ArtKind } from "@/lib/collections";

/**
 * Placeholder listings used to demonstrate layout and card conventions.
 * These are NOT real inventory and are not offered for sale. Replace with
 * database-backed data in the catalogue milestone.
 */
export type DemoProduct = {
  slug: string;
  name: string;
  collection: string;
  art: ArtKind;
  tile: string;
  accent: string;
  specs: string[];
  pricePaise: number;
};

export const demoProducts: DemoProduct[] = [
  {
    slug: "demo-open-back-headphones",
    name: "Open-back studio headphones",
    collection: "Audio",
    art: "headphones",
    accent: "#e56a4c",
    tile: "var(--color-lime)",
    specs: ["40 mm drivers", "Wired, 3.5 mm", "290 g"],
    pricePaise: rupees(8999),
  },
  {
    slug: "demo-75-keyboard",
    name: "75% hot-swap mechanical keyboard",
    collection: "Desk setup",
    art: "keyboard",
    accent: "#e7f044",
    tile: "var(--color-coral)",
    specs: ["Gasket mount", "Bluetooth + USB-C", "Aluminium case"],
    pricePaise: rupees(12499),
  },
  {
    slug: "demo-handheld",
    name: "Pocket handheld console",
    collection: "Gaming",
    art: "handheld",
    accent: "#e56a4c",
    tile: "#c9d8e8",
    specs: ["5.5 in OLED", "8 h battery", "Hall-effect sticks"],
    pricePaise: rupees(21999),
  },
  {
    slug: "demo-instant-camera",
    name: "Instant film camera",
    collection: "Photography",
    art: "camera",
    accent: "#e7f044",
    tile: "#f0c9a8",
    specs: ["Auto exposure", "Built-in flash", "Mini film"],
    pricePaise: rupees(6499),
  },
];
