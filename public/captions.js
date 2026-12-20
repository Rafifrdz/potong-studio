export const captionPresets = {
  auto: { name: "Ikuti gaya edit" },
  amber: {
    name: "Amber Script",
    font: "Poppins",
    accentFont: "Great Vibes",
    accent: "#ffc482",
    effect: "glow",
    sample: ["Aku baru", "sadar"],
  },
  citrus: {
    name: "Citrus Script",
    font: "Poppins",
    accentFont: "Great Vibes",
    accent: "#e6f87f",
    effect: "glow",
    sample: ["Coba lihat", "hasilnya"],
  },
  aqua: {
    name: "Aqua Italic",
    font: "Poppins",
    accentFont: "Poppins",
    accent: "#80f5eb",
    italic: true,
    effect: "glow",
    sample: ["Semua mulai dari", "kamu"],
  },
  headline: {
    name: "Headline",
    font: "Archivo Black",
    accentFont: "Archivo Black",
    accent: "#ffd163",
    effect: "block",
    sample: ["INI DIA", "HASILNYA"],
  },
  editorial: {
    name: "Editorial",
    font: "Poppins",
    accentFont: "Playfair Display",
    accent: "#f3d5bd",
    italic: true,
    effect: "ink",
    sample: ["Ada satu", "alasan"],
  },
  clean: {
    name: "Clean Type",
    font: "Poppins",
    accentFont: "Poppins",
    accent: "#ffffff",
    effect: "ink",
    sample: ["Cerita yang", "jelas"],
  },
  legacy: { name: "Klasik · gaya lama" },
};

const automatic = [
  "amber",
  "editorial",
  "headline",
  "amber",
  "citrus",
  "clean",
  "aqua",
  "headline",
];
const stop = new Set(
  "aku saya dia ia kamu gue lo kita kami mereka anda ini itu yang di ke dari pada dengan dan atau tapi karena juga adalah untuk kalau bahwa lebih sangat paling satu sebuah nggak gak tidak lah kan jadi the a i you it is of to".split(
    " ",
  ),
);
const normalized = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function captionPreset(edit) {
  const name = edit.captionPreset ?? "auto";
  if (name === "legacy") return null;
  const resolved = name === "auto" ? automatic[edit.style] : name;
  return captionPresets[resolved]?.font
    ? captionPresets[resolved]
    : captionPresets.amber;
}

export function emphasisIndex(parts) {
  let strongest = -1,
    best = 0;
  parts.forEach((text, i) => {
    const word = normalized(text);
    if (!word || stop.has(word)) return;
    const score =
      (/\d/.test(word) ? 16 : 0) +
      (/^(rahasia|sadar|berubah|gagal|salah|hasil|penting|hebat|sayang|berani|mudah|sulit|masalah|menang|gratis|kenapa|terbaik)$/.test(
        word,
      )
        ? 12
        : 0) +
      Math.min(word.length, 8) +
      (i === parts.length - 1 ? 2 : 0);
    if (score >= best) {
      strongest = i;
      best = score;
    }
  });
  return strongest;
}

export function designedEvents(clip, words, mode) {
  const groups = [];
  for (const word of words) {
    const group = groups.at(-1);
    if (
      !group ||
      group.length >= (mode === "pop" ? 1 : 5) ||
      group.map((w) => w.text).join(" ").length + word.text.length > 29 ||
      word.start - group.at(-1).end > 0.38 ||
      /[.!?]$/.test(group.at(-1).text)
    ) {
      groups.push([word]);
    } else group.push(word);
  }
  return groups.flatMap((group, i) => {
    const parts = group.map((w) => w.text);
    const focus = emphasisIndex(parts);
    const start = Math.max(clip.start, group[0].start);
    const end = Math.min(
      clip.end,
      group.at(-1).end + 0.2,
      groups[i + 1]?.[0].start ?? Infinity,
    );
    const beat =
      focus < 0 || mode === "classic"
        ? start
        : Math.min(end, Math.max(start, group[focus].start));
    return [
      { parts, active: focus, speaking: false, start, end: beat },
      { parts, active: focus, speaking: mode !== "classic", start: beat, end },
    ].filter((cue) => cue.end > cue.start + 0.005);
  });
}

export const mixedSize = (preset) =>
  preset.accentFont === "Great Vibes" ? 1.38 : 1.1;
