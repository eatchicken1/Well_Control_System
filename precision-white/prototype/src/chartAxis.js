/** Remove binary multiplication noise from already-snapped decimal axis bounds. */
export function stableNiceExtent(low, high, step) {
  const normalize = (value) => Number(value.toPrecision(15));
  return [normalize(Math.floor(low / step) * step), normalize(Math.ceil(high / step) * step)];
}
