export type ArtKind = "headphones" | "keyboard" | "handheld" | "camera" | "powerbank";

export type Collection = {
  slug: string;
  name: string;
  blurb: string;
  items: string[];
  art: ArtKind;
  /** Tile colour that appears behind the product art. */
  tile: string;
  /** Detail colour used inside the product art (contrasts with `tile`). */
  accent: string;
};

export const collections: Collection[] = [
  {
    slug: "audio",
    name: "Audio",
    blurb: "Headphones, earbuds, speakers and microphones worth listening closely to.",
    items: ["Headphones", "Earbuds", "Speakers", "Microphones"],
    art: "headphones",
    accent: "#e56a4c",
    tile: "var(--color-lime)",
  },
  {
    slug: "desk-setup",
    name: "Desk setup",
    blurb: "Keyboards, mice, lighting and small tools for a better working surface.",
    items: ["Mechanical keyboards", "Mice", "Desk lighting", "Productivity"],
    art: "keyboard",
    accent: "#e7f044",
    tile: "var(--color-coral)",
  },
  {
    slug: "gaming",
    name: "Gaming",
    blurb: "Handhelds, controllers and accessories for play on your own terms.",
    items: ["Handheld devices", "Controllers", "Accessories"],
    art: "handheld",
    accent: "#e56a4c",
    tile: "#c9d8e8",
  },
  {
    slug: "photography",
    name: "Photography",
    blurb: "Cameras, instant film and the accessories that make looking worthwhile.",
    items: ["Cameras", "Instant photography", "Camera accessories"],
    art: "camera",
    accent: "#e7f044",
    tile: "#f0c9a8",
  },
  {
    slug: "everyday-tech",
    name: "Everyday tech",
    blurb: "Chargers, power banks and portable gadgets you carry every day.",
    items: ["Chargers", "Power banks", "Portable gadgets", "Smart accessories"],
    art: "powerbank",
    accent: "#e56a4c",
    tile: "#d3dfb4",
  },
];

export const getCollection = (slug: string) => collections.find((c) => c.slug === slug);
