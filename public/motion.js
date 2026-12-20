export function pose(
  item,
  progress,
  base = { x: item.x, y: item.y, size: item.size },
) {
  const keys = item.keys;
  if (!keys?.length) return base;
  const end = keys.findIndex((k) => k.at >= progress);
  if (end < 0) return keys.at(-1);
  if (end === 0) return keys[0];
  const a = keys[end - 1],
    b = keys[end],
    mix = (progress - a.at) / (b.at - a.at);
  return {
    x: a.x + (b.x - a.x) * mix,
    y: a.y + (b.y - a.y) * mix,
    size: a.size + (b.size - a.size) * mix,
  };
}
export function keyAt(item, progress) {
  return item.keys?.find(
    (k) => Math.abs(k.at - progress) * (item.end - item.start) < 0.035,
  );
}
export function storePose(item, progress, values) {
  const existing = keyAt(item, progress);
  item.keys ??= [];
  if (existing) Object.assign(existing, values, { at: existing.at });
  else {
    const { x, y, size } = values;
    item.keys.push({ at: progress, x, y, size });
    item.keys.sort((a, b) => a.at - b.at);
  }
}
export function motionExpr(item, field, clock = "t") {
  const keys = item.keys || [];
  if (!keys.length) return String(item[field]);
  const duration = item.end - item.start;
  let expr = String(keys[0][field]);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1],
      b = keys[i],
      delta = b[field] - a[field];
    if (delta)
      expr +=
        "+" +
        delta +
        "*clip(((" +
        clock +
        ")-" +
        a.at * duration +
        ")/" +
        (b.at - a.at) * duration +
        ",0,1)";
  }
  return expr;
}
