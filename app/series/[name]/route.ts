import { loadSeries, SERIES_NAMES, type SeriesName } from "@/lib/site-data";

// Chart series that chapters fetch when they near the screen; written as static files at build time.
export const dynamicParams = false;

export function generateStaticParams() {
  return SERIES_NAMES.map(name => ({ name }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return Response.json(await loadSeries(name as SeriesName));
}
