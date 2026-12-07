"use client";

import { PhotoGallery, type GalleryPhoto } from "@/components/motion/lazy-webgl";

// Thin client boundary so the server-rendered band can pass plain data.
export const CollectionGalleryLazy = ({ items }: { items: GalleryPhoto[] }) => <PhotoGallery items={items} />;
