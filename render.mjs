import { motionExpr } from "./public/motion.js";
import fs from "node:fs";
import path from "node:path";
import { transitionAt } from "./public/styles.js";
import { zoomAt } from "./public/composition.js";
import { graphics, composite } from "./graphics.mjs";
export async function render(dir, edit, job, media) {
  const { clips, style } = edit;
  const parts = [];
  const fontDirectory = path
    .relative(dir, path.resolve("public/fonts"))
    .split(path.sep)
    .join("/");
  const file = (name) => path.join(dir, name);
  try {
    const runs = [];
    for (const [i, clip] of clips.entries()) {
      const prev = runs.at(-1);
      const transition = transitionAt(clips, i, style);
      const scale = zoomAt(edit, i);
      if (
        prev &&
        Math.abs(prev.end - clip.start) < 0.001 &&
        transition === "cut" &&
        !prev.keys?.length &&
        !clip.keys?.length &&
        prev.scale === scale
      ) {
        prev.end = clip.end;
      } else runs.push({ ...clip, transition, scale });
    }
    for (const [i, c] of runs.entries()) {
      job.status = "Render " + (i + 1) + " / " + runs.length;
      const duration = c.end - c.start;
      const transition = c.transition;
      const scale = c.scale;
      const width = Math.round(540 * scale) * 2;
      const filters = [
        "scale=" +
          width +
          ":" +
          Math.round(960 * scale) * 2 +
          ":force_original_aspect_ratio=increase",
        "crop=1080:1920",
        "setsar=1",
        "fps=30",
      ];
      if (c.keys?.length) {
        const size = motionExpr(c, "size"),
          x = motionExpr(c, "x"),
          y = motionExpr(c, "y");
        filters.splice(
          0,
          filters.length,
          "scale=1080:1920:force_original_aspect_ratio=increase",
          "crop=1080:1920",
          "setsar=1",
          "fps=30",
          "scale=w='2*round(5.4*(" +
            size +
            "))':h='2*round(9.6*(" +
            size +
            "))':eval=frame",
          "crop=1080:1920:x='(iw-ow)*(" +
            x +
            ")/100':y='(ih-oh)*(" +
            y +
            ")/100'",
          "setsar=1",
        );
      }
      if (["fade", "flash"].includes(transition))
        filters.push(
          "fade=in:d=" +
            Math.min(duration / 2, 0.16) +
            ":color=" +
            (transition === "flash" ? "white" : "black"),
        );
      const part = "part" + i + ".mkv";
      parts.push(part);
      await media(dir, [
        "-ss",
        String(c.start),
        "-i",
        "original",
        "-t",
        String(duration),
        "-vf",
        filters.join(","),
        "-pix_fmt",
        "yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-af",
        "afade=t=in:d=0.009,afade=t=out:st=" + (duration - 0.012) + ":d=0.012",
        "-c:a",
        "pcm_s16le",
        "-ar",
        "48000",
        part,
      ]);
    }
    fs.writeFileSync(
      file("list.txt"),
      parts.map((p) => "file " + p).join("\n"),
    );
    job.status = "Menyatukan grafis dan audio";
    fs.writeFileSync(file("caption.ass"), graphics({ ...edit, layers: [] }));
    await media(dir, [
      "-f",
      "concat",
      "-i",
      "list.txt",
      ...composite(
        edit,
        (name, body) => {
          parts.push(name);
          fs.writeFileSync(file(name), body);
        },
        fontDirectory,
      ),
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      "temp.mp4",
    ]);
    fs.renameSync(file("temp.mp4"), file("export.mp4"));
  } finally {
    for (const p of [...parts, "list.txt", "caption.ass", "temp.mp4"])
      fs.rmSync(file(p), { force: true });
  }
}
