import { captionPresets } from "./captions.js";
import { captionMarkup } from "./caption-view.js";

const demo = document.querySelector(".demo-caption");
const modes = ["amber", "citrus", "aqua", "headline", "editorial", "clean"];
const buttons = document.querySelector(".demo-switch");
for (const id of modes.slice(0, 3)) {
  const preset = captionPresets[id];
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML =
    '<b style="color:' + preset.accent + '">Aa</b>' + preset.name;
  button.onclick = () => select(id);
  button.dataset.preset = id;
  buttons.append(button);
}
function select(id) {
  const preset = captionPresets[id];
  demo.style.fontFamily = preset.font;
  demo.innerHTML = captionMarkup(
    { parts: ["Ini baru", "awalnya"], active: 1 },
    preset,
    preset.accent,
  );
  for (const button of buttons.children)
    button.setAttribute("aria-pressed", String(button.dataset.preset === id));
}
for (const id of modes) {
  const preset = captionPresets[id];
  const card = document.createElement("div");
  card.className = "style-card";
  const sample = document.createElement("div");
  sample.className = "type";
  sample.style.fontFamily = preset.font;
  sample.innerHTML = captionMarkup(
    { parts: preset.sample, active: 1 },
    preset,
    preset.accent,
  );
  const name = document.createElement("small");
  name.textContent = preset.name;
  card.append(sample, name);
  document.querySelector(".style-tray").append(card);
}
select("amber");
