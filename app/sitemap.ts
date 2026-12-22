import { readFile } from "node:fs/promises";
import path from "node:path";
import type { MetadataRoute } from "next";
import { SITE } from "./robots";

/** Every page, dated by the data they show: the site changes when the monthly update lands. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const meta = JSON.parse(await readFile(path.join(process.cwd(), "public", "data", "meta.json"), "utf8"));
  const lastModified = new Date(meta.generated_at_utc ?? meta.end_date ?? Date.now());
  return [
    { url: SITE, lastModified, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE}/technical`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/technical/appendix`, lastModified, changeFrequency: "monthly", priority: 0.5 },
  ];
}
