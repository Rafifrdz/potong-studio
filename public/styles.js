export const styles = [
  ["Clean", "#ffffff", "Arial", 68, 4, 1, "cut"],
  ["Dokumenter", "#ffdf96", "Georgia", 61, 2, 1.04, "fade"],
  ["Komik", "#f4d899", "Impact", 87, 7, 1.14, "flash"],
  ["Komedi", "#f0bfbb", "Arial", 76, 6, 1.18, "zoom"],
  ["Edukasi", "#bdd9cb", "Verdana", 63, 4, 1.05, "cut"],
  ["Podcast", "#d1d4db", "Arial", 66, 4, 1, "fade"],
  ["Opini", "#e8ae97", "Impact", 82, 4, 1.12, "cut"],
  ["Enerjik", "#e5d7ac", "Impact", 89, 6, 1.16, "flash"],
];
export function phrases(text) {
  const parts = [];
  for (const word of text.trim().split(/\s+/)) {
    if (!parts.length || parts.at(-1).length + word.length > 24)
      parts.push(word);
    else parts[parts.length - 1] += " " + word;
  }
  return parts;
}

export function framing(style, i, transition) {
  return transition === "zoom" ? 1.12 : i === 0 ? styles[style][5] : 1;
}
export function transitionAt(clips, i, style) {
  if (!i) return "cut";
  if (clips[i].transition) return clips[i].transition;
  if (Math.abs(clips[i - 1].end - clips[i].start) < 0.001) return "cut";
  return i === 1 && clips[0].hook ? styles[style][6] : "cut";
}
export function cues(c) {
  const lines = phrases(c.text),
    words = c.words;
  const aligned = words?.map((w) => w.text).join(" ") === c.text;
  let n = 0;
  return lines
    .map((text, i) => {
      const start = aligned
        ? words[n].start
        : c.start + ((c.end - c.start) * i) / lines.length;
      n += text.split(/\s+/).length;
      const end = aligned
        ? words[n - 1].end + 0.1
        : c.start + ((c.end - c.start) * (i + 1)) / lines.length;
      return {
        text,
        start: Math.max(start, c.start),
        end: Math.min(
          c.end,
          end,
          aligned ? (words[n]?.start ?? Infinity) : Infinity,
        ),
      };
    })
    .filter((q) => q.end > q.start);
}
