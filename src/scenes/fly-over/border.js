export const BORDER = [
  [48.30, -124.80], [48.25, -123.50], [48.42, -123.20], [48.75, -123.02], [49.00, -123.32],          // Juan de Fuca, Haro Strait
  [49.00, -110.00], [49.00, -95.15], [49.38, -95.15], [49.30, -94.95], [48.84, -94.69],             // the 49th; the Northwest Angle; Lake of the Woods
  [48.72, -94.20], [48.60, -93.40], [48.62, -92.95], [48.45, -92.50], [48.25, -92.00],              // Rainy River, Rainy Lake
  [48.10, -91.50], [48.20, -90.90], [48.08, -90.30], [48.00, -89.58],                               // the boundary waters to the Pigeon River
  [48.05, -89.20], [48.30, -88.40], [47.85, -87.40], [47.40, -86.30], [46.90, -85.20], [46.55, -84.62],   // Lake Superior, north of Isle Royale
  [46.50, -84.35], [46.40, -84.12], [46.15, -84.00], [45.98, -83.55], [45.90, -83.20],              // the St. Marys River; De Tour
  [45.55, -82.80], [45.30, -82.50], [44.50, -82.35], [43.60, -82.40], [43.00, -82.42],              // Lake Huron
  [42.60, -82.50], [42.45, -82.70], [42.34, -82.95], [42.30, -83.08], [42.10, -83.12], [41.97, -83.10],   // St. Clair River, Lake St. Clair, Detroit River
  [41.80, -82.90], [41.67, -82.68], [41.70, -82.30], [41.88, -81.80], [42.12, -81.20],              // Lake Erie, south of Pelee and Middle Islands
  [42.28, -80.70], [42.40, -80.10], [42.55, -79.60], [42.72, -79.20], [42.88, -78.93],
  [43.00, -79.01], [43.10, -79.06], [43.26, -79.06],                                               // the Niagara River
  [43.45, -79.15], [43.62, -78.70], [43.62, -77.60], [43.58, -76.90], [43.68, -76.60],              // Lake Ontario
  [43.95, -76.45], [44.10, -76.37], [44.20, -76.18], [44.30, -76.05], [44.35, -75.98],              // past Wolfe Island into the St. Lawrence
  [44.42, -75.85], [44.52, -75.74], [44.60, -75.62], [44.66, -75.53], [44.73, -75.46],              // the Thousand Islands to the Ogdensburg-Prescott bridge
  [44.85, -75.20], [44.95, -74.92], [44.99, -74.75], [45.00, -74.65],                               // to Cornwall and Massena, St. Regis
  [45.01, -73.35], [45.01, -71.50], [45.30, -71.08], [45.45, -70.80], [45.80, -70.40],              // the 45th; Hall's Stream; the Maine-Quebec line
  [46.10, -70.27], [46.40, -70.05], [46.70, -70.00], [47.45, -69.22], [47.30, -68.90],              // to Maine's northern tip
  [47.36, -68.33], [47.18, -68.00], [47.06, -67.79], [46.14, -67.78], [45.95, -67.78],              // the St. John River; the line due south past Houlton
  [45.60, -67.43], [45.19, -67.28], [45.05, -67.00], [44.85, -66.95],                               // the St. Croix to Passamaquoddy Bay
];
// Canada, as a polygon: the border above, then out to sea along the Gulf of Maine's boundary and round the north (the Alaska
// panhandle roughly), back to the Pacific end. Enough to tell which side of the border a route's point is on.
export const CANADA = [
  [48.20, -130.00], ...BORDER,
  [44.40, -67.10], [42.50, -67.40], [40.00, -65.50], [40.00, -40.00], [80.00, -40.00], [80.00, -141.00],
  [60.30, -141.00], [59.80, -137.50], [59.30, -135.50], [57.50, -133.00], [55.70, -130.00], [54.70, -130.60], [54.00, -133.50],
];
export function inCanada(lat, lon) {                       // ray casting in lat-lon: fine at this scale
  let inside = false;
  for (let i = 0, j = CANADA.length - 1; i < CANADA.length; j = i++) {
    const [ai, oi] = CANADA[i], [aj, oj] = CANADA[j];
    if ((ai > lat) !== (aj > lat) && lon < (oj - oi) * (lat - ai) / (aj - ai) + oi) inside = !inside;
  }
  return inside;
}
const D2R = Math.PI / 180;
// the distance (km) from a point to the border line, on a flat projection about the point — for a margin
export function borderKm(lat, lon) {
  const c = Math.cos(lat * D2R), X = p => [(p[1] - lon) * c * 111.2, (p[0] - lat) * 111.2];
  let best = Infinity;
  for (let i = 1; i < BORDER.length; i++) {
    const [ax, ay] = X(BORDER[i - 1]), [bx, by] = X(BORDER[i]), dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)); best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
// how a route stands against the border: its points that lie on the wrong side (more than `margin` km over the line, to allow for
// the line's own error), as [index, lat, lon, km over]
export function wrongSide(pts, country, margin = 4) {
  const out = [];
  pts.forEach((p, i) => { const ca = inCanada(p[0], p[1]); if ((country === 'ca') !== ca) { const k = borderKm(p[0], p[1]); if (k > margin) out.push([i, p[0], p[1], +k.toFixed(1)]); } });
  return out;
}
