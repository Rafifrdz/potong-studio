import { mixedSize } from "./public/captions.js";
import { motionExpr, pose } from "./public/motion.js";
import { captionEvents, captionStyle } from "./public/composition.js";
const clean = (s) => String(s).replace(/[{}\\\r\n]/g, " ");
const color = (s) => "&H" + s.slice(1).match(/../g).reverse().join("") + "&";
function stamp(seconds) {
  const t = Math.round(seconds * 100);
  return (
    "0:" +
    String(Math.floor(t / 6000)).padStart(2, "0") +
    ":" +
    String(Math.floor(t / 100) % 60).padStart(2, "0") +
    "." +
    String(t % 100).padStart(2, "0")
  );
}
export function graphics(edit) {
  const style = captionStyle(edit);
  const events = [];
  function line(layer, start, end, tags, text) {
    events.push(
      "Dialogue: " +
        layer +
        "," +
        stamp(start) +
        "," +
        stamp(end) +
        ",Default,,0,0,0,,{" +
        tags +
        "}" +
        text,
    );
  }
  let offset = 0;
  for (const c of edit.clips) {
    if (edit.captions)
      for (const q of captionEvents(c, edit.mode, style.preset)) {
        const preset = style.preset;
        const start = offset + q.start - c.start,
          end = offset + q.end - c.start;
        const base =
          "\\pos(540," +
          Math.round(19.2 * style.level) +
          ")\\fn" +
          style.font +
          "\\fs" +
          style.size +
          "\\bord" +
          style.outline;
        const pop =
          edit.mode === "pop" && (!preset || q.speaking)
            ? "\\fscx89\\fscy89\\t(0,70,\\fscx100\\fscy100)"
            : "";
        function textPass(glow) {
          return q.parts
            .map((text, i) => {
              const highlighted = i === q.active;
              const ink = highlighted ? style.accent : style.color;
              const typography =
                highlighted && preset
                  ? "\\fn" +
                    preset.accentFont +
                    "\\fs" +
                    Math.round(style.size * mixedSize(preset)) +
                    "\\b0\\i" +
                    (preset.italic ? 1 : 0)
                  : "\\fn" + style.font + "\\fs" + style.size + "\\b1\\i0";
              const effects = glow
                ? highlighted
                  ? (q.speaking === false ? "\\alpha&H58&" : "\\alpha&H25&") +
                    "\\3c" +
                    color(ink) +
                    "\\bord6\\blur13"
                  : "\\alpha&HFF&\\bord0\\blur0"
                : "\\alpha&H00&\\3c&H101010&\\blur0\\bord" +
                  (highlighted && preset?.effect === "glow"
                    ? 0
                    : style.outline);
              const word = clean(
                preset?.effect === "block" ? text.toUpperCase() : text,
              );
              return (
                "{" + typography + effects + "\\1c" + color(ink) + "}" + word
              );
            })
            .join(" ");
        }
        if (preset?.effect === "glow" && q.active >= 0)
          line(4, start, end, base + pop, textPass(true));
        line(5, start, end, base + pop, textPass(false));
      }
    offset += c.end - c.start;
  }
  for (const layer of edit.layers || []) {
    if (layer.type === "media" || layer.hidden) continue;
    const count =
      layer.keys?.length > 1 ? Math.ceil((layer.end - layer.start) * 30) : 1;
    for (let j = 0; j < count; j++) {
      const l = {
        ...layer,
        ...pose(layer, j / count),
        start: layer.start + (j / count) * (layer.end - layer.start),
        end: layer.start + ((j + 1) / count) * (layer.end - layer.start),
      };

      if (l.type === "media") continue;
      const card = l.type === "card";
      const x = Math.round(10.8 * l.x),
        y = Math.round(19.2 * l.y);
      const base = "\\pos(" + x + "," + y + ")\\bord0\\shad0";
      if (card) {
        line(
          1,
          l.start,
          l.end,
          "\\an7\\pos(0,0)\\iclip(m 540 360 b 716 360 860 504 860 680 860 856 716 1000 540 1000 364 1000 220 856 220 680 220 504 364 360 540 360)\\p1\\bord0\\shad0\\1c&HEDf2F5&",
          "m 0 0 l 1080 0 1080 1920 0 1920",
        );
        line(
          2,
          l.start,
          l.end,
          "\\an7\\pos(" +
            Math.round(x - 86) +
            "," +
            Math.round(y + 78) +
            ")\\p1\\bord0\\shad0\\1c&H80A8CB&",
          "m 0 0 l 172 0 172 10 0 10",
        );
        line(
          2,
          l.start,
          l.end,
          base +
            "\\1c&H252222&\\fnArial\\fs" +
            Math.round(l.size * 2.6) +
            (count === 1 ? "\\fad(95,75)" : ""),
          clean(l.text),
        );
      } else {
        line(
          3,
          l.start,
          l.end,
          base +
            "\\fnSegoe UI Symbol\\fs" +
            Math.round(l.size * 7) +
            "\\bord6\\3c&H1D1C1C&\\1c&H68CEFF&",
          clean(l.text),
        );
      }
    }
  }
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "ScaledBorderAndShadow: yes",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default,Arial,68,&H00FFFFFF,&H000000FF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,3,2,5,52,52,0,1",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
  ].join("\n");
}
export function composite(edit, write, fontDirectory) {
  const args = [],
    filters = [];
  let label = "0:v",
    n = 0;
  for (const [i, l] of (edit.layers ?? []).entries()) {
    if (l.hidden) continue;
    const next = "o" + i;
    if (l.type === "media") {
      n++;
      args.push("-t", String(l.end - l.start), "-i", l.asset);
      const size = motionExpr(l, "size");
      const x = motionExpr(l, "x", "t-" + l.start),
        y = motionExpr(l, "y", "t-" + l.start);
      filters.push(
        "[" +
          n +
          ":v]scale=w='2*round(5.4*(" +
          size +
          "))':h=-2:eval=frame,setpts=PTS-STARTPTS+" +
          l.start +
          "/TB[b" +
          n +
          "]",
      );
      filters.push(
        "[" +
          label +
          "][b" +
          n +
          "]overlay=x='W*(" +
          x +
          ")/100-w/2':y='H*(" +
          y +
          ")/100-h/2':eof_action=pass:enable='between(t," +
          l.start +
          "," +
          l.end +
          ")'[" +
          next +
          "]",
      );
    } else {
      const file = "graphic" + i + ".ass";
      write(file, graphics({ ...edit, clips: [], layers: [l] }));
      filters.push("[" + label + "]ass=" + file + "[" + next + "]");
    }
    label = next;
  }
  filters.push(
    "[" + label + "]ass=caption.ass:fontsdir=" + fontDirectory + "[final]",
  );
  return [
    ...args,
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[final]",
    "-map",
    "0:a",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
  ];
}
