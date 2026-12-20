import { mixedSize } from "./captions.js";

export const escapeText = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );

export function captionMarkup(cue, preset, accent) {
  if (!cue) return "";
  return cue.parts
    .map((text, index) => {
      const safe = escapeText(
        preset?.effect === "block" ? text.toUpperCase() : text,
      );
      if (index !== cue.active) return safe;
      if (!preset)
        return '<span style="color:' + accent + '">' + safe + "</span>";
      return (
        '<span class="word-focus ' +
        preset.effect +
        (cue.speaking === false ? " waiting" : "") +
        '" style="--focus:' +
        accent +
        ";--word-font:" +
        preset.accentFont +
        ";--word-scale:" +
        mixedSize(preset) +
        ";--word-slant:" +
        (preset.italic ? "italic" : "normal") +
        '">' +
        safe +
        "</span>"
      );
    })
    .join(" ");
}
