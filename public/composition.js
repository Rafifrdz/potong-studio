import { captionPreset, designedEvents } from "./captions.js";
import { cues, styles, transitionAt, framing } from "./styles.js";
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
export function wordList(clip) {
  const text = clip.text.trim();
  if (!text) return [];
  const words = text.split(/\s+/);
  const timed = words.length === clip.words?.length;
  const step = (clip.end - clip.start) / words.length;
  return words
    .map((text, i) => ({
      text,
      start: timed ? clip.words[i].start : clip.start + i * step,
      end: timed ? clip.words[i].end : clip.start + (i + 1) * step,
    }))
    .filter((w) => w.end > clip.start && w.start < clip.end);
}
export function captionEvents(c, mode, preset) {
  if (preset) return designedEvents(c, wordList(c), mode);
  if (!mode || mode === "classic")
    return cues(c).map((q) => ({ ...q, parts: [q.text], active: -1 }));
  const groups = [];
  for (const word of wordList(c)) {
    let group = groups.at(-1);
    if (
      !group ||
      group.length >= (mode === "pop" ? 1 : 3) ||
      group.map((w) => w.text).join(" ").length + word.text.length > 20 ||
      word.start - group.at(-1).end > 0.45 ||
      /[.!?]$/.test(group.at(-1).text)
    ) {
      group = [];
      groups.push(group);
    }
    group.push(word);
  }
  return groups
    .flatMap((group, g) =>
      group.map((w, i) => ({
        parts: group.map((x) =>
          mode === "pop" ? x.text.toUpperCase() : x.text,
        ),
        active: i,
        start: Math.max(w.start, c.start),
        end: Math.min(
          c.end,
          group[i + 1]?.start ??
            Math.min(w.end + 0.15, groups[g + 1]?.[0].start ?? Infinity),
        ),
      })),
    )
    .filter((q) => q.end > q.start);
}
export function zoomAt(edit, i) {
  const clip = edit.clips[i];
  if (clip.punch === true) return 1.14;
  if (clip.punch === false) return 1;
  const transition = transitionAt(edit.clips, i, edit.style);
  if (
    edit.autoPunch &&
    (clip.hook ||
      clip.emphasis ||
      /\d|ternyata|justru|favorit|penting|rahasia|jangan|salah/i.test(
        clip.text,
      ))
  )
    return 1.12;
  if (
    !edit.autoPunch &&
    i > 0 &&
    transition === "cut" &&
    Math.abs(edit.clips[i - 1].end - clip.start) < 0.001 &&
    edit.clips[i - 1].punch == null
  )
    return zoomAt(edit, i - 1);
  return framing(edit.style, i, transition);
}
export function captionStyle(edit) {
  const [, color, font, size, outline] = styles[edit.style];
  const preset = captionPreset(edit);
  return {
    preset,
    font: preset?.font ?? font,
    size: Math.round(((preset ? 80 : size) * (edit.fontSize ?? 100)) / 100),
    outline: preset ? 2 : outline,
    accent: edit.accent || preset?.accent || "#ffce68",
    color: preset ? "#ffffff" : color,
    level: edit.level ?? 76,
  };
}
export function trim(c, start, end) {
  const result = { ...c, start, end };
  const source = c.sourceWords ?? wordList(c);
  result.sourceWords = source;
  const words = source.filter(
    (w) => (w.start + w.end) / 2 >= start && (w.start + w.end) / 2 < end,
  );
  result.words = words;
  result.text = words.map((w) => w.text).join(" ");
  return result;
}
export function smartCut(clips) {
  let fillers = 0,
    repeats = 0,
    pauses = 0;
  const result = [];
  const norm = (w) => w?.text.toLowerCase().replace(/[^\p{L}]/gu, "");
  for (const c of clips) {
    const words = wordList(c);
    if (!words.length || !c.words?.length) {
      result.push(c);
      continue;
    }
    let start = c.start,
      kept = [],
      previous;
    if (words[0].start - start > 0.75) {
      start = words[0].start - 0.12;
      pauses++;
    }
    const finish = (end) => {
      if (kept.length && end - start > 0.08)
        result.push({
          ...c,
          start,
          end,
          words: kept,
          text: kept.map((w) => w.text).join(" "),
          ...(start === c.start
            ? {}
            : { transition: "cut", hook: false, emphasis: false }),
        });
      kept = [];
    };
    for (const [i, w] of words.entries()) {
      const filler = /^(umm+|hmm+|ehh+|eee+|emm+|uhh+|anu)$/.test(norm(w));
      const repeat =
        norm(w) &&
        norm(w) === norm(words[i + 1]) &&
        words[i + 1].start - w.end < 0.45;
      if (filler || repeat) {
        if (filler) fillers++;
        else repeats++;
        finish(Math.min(c.end, w.start));
        start = Math.max(start, w.end);
        previous = null;
        continue;
      }
      if (previous && w.start - previous.end > 0.75) {
        finish(previous.end + 0.18);
        start = w.start - 0.12;
        pauses++;
      }
      kept.push(w);
      previous = w;
    }
    if (c.end - words.at(-1).end > 0.75) {
      finish(words.at(-1).end + 0.18);
      pauses++;
    } else finish(c.end);
  }
  return { clips: result, fillers, repeats, pauses };
}
