import type { APIRoute } from 'astro';
import { loadLand } from '../articles/distance-on-earth/land';

/** The coastlines for the home page's globe, worked out once here so that visitors don't need the map libraries. */
export const GET: APIRoute = async () => {
  const { coasts } = await loadLand();
  const lines = coasts.coordinates.map((coast) => coast.map(([lng, lat]) => [Number(lng.toFixed(1)), Number(lat.toFixed(1))]));
  return Response.json({ type: 'MultiLineString', coordinates: lines });
};
