import { captionPresets } from "./captions.js";
import { captionMarkup } from "./caption-view.js";
import { pose, keyAt, storePose } from "./motion.js";
import {
  clamp,
  trim,
  smartCut,
  captionEvents,
  captionStyle,
  zoomAt,
} from "./composition.js";
import { styles, transitionAt } from "./styles.js";
const $ = (id) => document.getElementById(id),
  video = $("player");
const icon = (name) => '<i data-lucide="' + name + '"></i>';
const icons = () => lucide.createIcons();
const escapeHtml = (t) =>
  String(t)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const time = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const len = (c) => c.end - c.start;
const total = (list = edit.clips) => list.reduce((a, c) => a + len(c), 0);
let project,
  id,
  tab = 0,
  index = 0,
  edit = { clips: [], style: 0, captions: true },
  past = [],
  future = [],
  models = [],
  pending = false;
let saves = Promise.resolve(),
  toastTimer;
const current = () => edit.clips[index];
const tabs = ["Hook", "Transkrip", "Potong", "Transisi", "Elemen", "Caption"];
const effects = {
  cut: "Hard cut",
  fade: "Fade hitam",
  flash: "Flash putih",
  zoom: "Punch-in",
};
function toast(message) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4800);
}
async function api(url, body) {
  const options =
    body instanceof FormData
      ? { method: "POST", body }
      : body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {};
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw Error(data.message);
  return data;
}
function dialog(title, html) {
  $("modalTitle").textContent = title;
  $("content").innerHTML = html;
  $("modal").showModal();
  icons();
}
function busy(text) {
  pending = !!text;
  $("busy").hidden = !text;
  $("busy").querySelector("span").textContent = text;
  document.querySelector("main").inert = pending;
  document.querySelector("footer").inert = pending;
  document.querySelector("header").inert = pending;
}
async function wait(key) {
  while (true) {
    const job = await api("/p/" + key + "/status");
    if (job.status === "done") break;
    if (job.status === "error") throw Error(job.message);
    busy(job.status);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
function start(file) {
  if (!file || pending) return;
  video.pause();
  if (file.size > 1024 ** 3) return toast("File melebihi 1 GB.");
  dialog(
    "Analisis video",
    "<p>" +
      escapeHtml(file.name) +
      '</p><label>Whisper lokal</label><select id="quality"><option value="turbo">Large v3 Turbo</option><option value="small">Small · lebih ringan</option></select><label>Pemilih hook</label><select id="model">' +
      hookModels() +
      '<option value="">Lokal · tanpa 9Router</option>' +
      '</select><p>Whisper memproses audio di PC. Memilih 9Router akan mengirim transkrip ke provider pilihanmu dan bisa memakai kuotanya.</p><button class="primary" id="go">Buat draft</button>',
  );
  $("go").onclick = async () => {
    const data = new FormData();
    data.append("video", file);
    data.append("model", $("model").value);
    data.append("quality", $("quality").value);
    $("modal").close();
    busy("Mengunggah video…");
    try {
      const result = await api("/upload", data);
      await wait(result.id);
      await openProject(result.id);
    } catch (e) {
      toast(e.message);
    } finally {
      busy("");
    }
  };
}
$("upload").onclick = $("choose").onclick = () => $("file").click();
$("file").onchange = (e) => {
  start(e.target.files[0]);
  e.target.value = "";
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  e.preventDefault();
  start(e.dataTransfer.files[0]);
};
$("projects").onclick = async () => {
  const list = await api("/projects");
  dialog(
    "Proyek lokal",
    list
      .map(
        (p) =>
          '<button class="card" data-id="' +
          p.id +
          '">' +
          escapeHtml(p.name) +
          "</button>",
      )
      .join("") || "<p>Belum ada proyek tersimpan.</p>",
  );
  $("content")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          $("modal").close();
          openProject(b.dataset.id);
        }),
    );
};
function draft(ids) {
  return ids.map((i, n) => ({
    ...project.segments[i],
    emphasis: project.emphasis?.includes(i),
    hook: n === 0,
  }));
}
function whole() {
  return project.segments.map((s, i, list) => ({
    ...s,
    start: i ? s.start : 0,
    end: list[i + 1]?.start ?? project.duration,
  }));
}
async function openProject(key) {
  await saves;
  video.pause();
  const result = await api("/p/" + key);
  selectedLayer = -1;
  transitionSelection = -1;
  localStorage.setItem("potong-project", key);
  history.replaceState(null, "", "/studio?project=" + key);
  id = key;
  project = result;
  edit = project.edit
    ? { captionPreset: "auto", mode: "highlight", ...project.edit }
    : {
        style: edit.style,
        captionPreset: "auto",
        captions: edit.captions,
        autoPunch: true,
        layers: [],
        mode: "highlight",
        clips: project.drafts.length ? draft(project.drafts[0]) : whole(),
      };
  past = [];
  future = [];
  tab = 0;
  index = 0;
  $("title").textContent = project.name;
  $("frame").hidden = false;
  $("drop").hidden = true;
  video.onloadedmetadata = () => seek(0);
  video.src = "/p/" + id + "/video";
  draw();
  save();
}
function save() {
  if (!project) return;
  const url = "/p/" + id + "/save",
    snapshot = structuredClone(edit);
  $("status").textContent = "Menyimpan…";
  saves = saves.catch(() => {}).then(() => api(url, snapshot));
  saves.then(
    () => ($("status").textContent = "Tersimpan"),
    (e) => {
      toast(e.message);
      $("status").textContent = "Gagal menyimpan";
    },
  );
}
function change(fn, target = index) {
  const selected = current(),
    position = video.currentTime;
  if (project) {
    if (past.length >= 50) past.shift();
    past.push(structuredClone(edit));
    future = [];
  }
  fn();
  index = Math.max(0, Math.min(target, edit.clips.length - 1));
  draw();
  save();
  if (current())
    seek(
      index,
      selected === current()
        ? Math.max(
            0,
            Math.min(len(current()) - 0.001, position - current().start),
          )
        : 0,
    );
}
function historyMove(from, to) {
  if (!from.length) return;
  to.push(edit);
  edit = from.pop();
  selectedLayer = -1;
  transitionSelection = -1;
  index = 0;
  draw();
  save();
  seek(0);
}
$("undo").onclick = () => historyMove(past, future);
$("redo").onclick = () => historyMove(future, past);
function chooseTab(i) {
  tab = i;
  panel();
  icons();
}
function panel() {
  $("tools").innerHTML = [
    "bookmark",
    "text-align-start",
    "scissors",
    "blend",
    "layers",
    "captions",
  ]
    .map(
      (name, i) =>
        '<button class="' +
        (tab === i ? "active" : "") +
        '">' +
        icon(name) +
        tabs[i] +
        "</button>",
    )
    .join("");
  Array.from($("tools").children).forEach(
    (b, i) => (b.onclick = () => chooseTab(i)),
  );
  $("heading").textContent = tabs[tab];
  const box = $("panel"),
    c = current();
  if (tab >= 4) {
    if (!project)
      box.textContent =
        "Buka proyek untuk menambahkan elemen dan mengatur caption.";
    else if (tab === 4) layerPanel(box);
    else captionPanel(box);
    return;
  }
  if (!project) {
    const notes = [
      "Pilih pembuka dari ucapan asli. Setiap draft menyertakan konteks dan penutup.",
      "Klik kalimat untuk melihat sumber dan menambahkannya ke klip.",
      "Atur batas awal dan akhir tiap potongan.",
      "Pilih sambungan di antara dua potongan video.",
    ];
    box.innerHTML =
      '<div class="note"><span>' +
      icon(["bookmark", "text", "scissors", "blend"][tab]) +
      ["Hingga 3 draft", "Caption otomatis", "Trim klip", "Efek sambungan"][
        tab
      ] +
      "</span><p>" +
      notes[tab] +
      '</p></div><small>Pengaturan proyek</small><label><input id="cc" type="checkbox" ' +
      (edit.captions ? "checked" : "") +
      "> Tampilkan caption</label><p>Bahasa Indonesia · 1080 × 1920</p>";
    $("cc").onchange = (e) => {
      edit.captions = e.target.checked;
      draw();
    };
    return;
  }
  box.innerHTML = "";
  function button(label, fn, sub = "") {
    const b = document.createElement("button");
    b.className = "card";
    b.innerHTML =
      (sub ? "<small>" + escapeHtml(sub) + "</small>" : "") + escapeHtml(label);
    b.onclick = fn;
    box.append(b);
    return b;
  }
  if (tab === 0) {
    box.innerHTML = "<p>" + escapeHtml(project.method) + "</p>";
    button("Cari ulang dengan 9Router", again);
    project.drafts.forEach((ids, i) => {
      const list = draft(ids);
      button(
        list[0].text,
        () => {
          dialog(
            "Pilih pembuka",
            "<p>" +
              escapeHtml(list[0].text) +
              '</p><button class="card" id="replace">Ganti hook saja</button><button class="card" id="new">Pakai seluruh draft</button>',
          );
          $("replace").onclick = () => {
            $("modal").close();
            const hook = list[0];
            const overlap = edit.clips.filter(
              (x) => !x.hook && x.start < hook.end && x.end > hook.start,
            );
            if (overlap.some((x) => x.start < hook.start || x.end > hook.end))
              return toast(
                "Pisahkan bagian hook dengan Split agar isi tetap utuh.",
              );
            change(
              () =>
                (edit.clips = [
                  hook,
                  ...edit.clips.filter(
                    (x) =>
                      !x.hook && (x.start >= hook.end || x.end <= hook.start),
                  ),
                ]),
              0,
            );
          };
          $("new").onclick = () => {
            $("modal").close();
            change(() => (edit.clips = list), 0);
          };
        },
        "Draft " +
          (i + 1) +
          " · " +
          time(total(list)) +
          " · sumber " +
          time(list[0].start),
      ).classList.toggle(
        "pick",
        edit.clips[0]?.hook && edit.clips[0].start === list[0].start,
      );
      const reason = project.reasons?.[ids[0]];
      if (reason) {
        const note = document.createElement("small");
        note.textContent = reason;
        box.lastElementChild.append(note);
      }
    });
    button("Edit video utuh", () => change(() => (edit.clips = whole()), 0));
  } else if (tab === 1) {
    box.innerHTML = "<p>Tambah kalimat setelah klip terpilih.</p>";
    project.segments.forEach((s) =>
      button(
        s.text || "Tanpa teks",
        () =>
          change(() => edit.clips.splice(index + 1, 0, { ...s }), index + 1),
        "+ " + time(s.start),
      ),
    );
  } else if (tab === 2) {
    box.innerHTML =
      "<p>Klip " +
      (index + 1) +
      ' · detik di rekaman asli</p><div class="row"><label>Mulai<input id="from" type="number" step="0.01" value="' +
      c.start.toFixed(2) +
      '"></label><label>Akhir<input id="until" type="number" step="0.01" value="' +
      c.end.toFixed(2) +
      '"></label></div>';
    button("Terapkan trim", () => {
      const start = +$("from").value,
        end = Math.min(project.duration, +$("until").value);
      if (start < 0 || end - start < 0.1)
        return toast("Batas potong kurang tepat.");
      change(() => (edit.clips[index] = trim(c, start, end)));
    });
    for (const d of [-1, 1])
      button(d < 0 ? "Geser ke kiri" : "Geser ke kanan", () =>
        change(
          () => edit.clips.splice(index + d, 0, edit.clips.splice(index, 1)[0]),
          index + d,
        ),
      ).disabled = !edit.clips[index + d];
  } else {
    box.innerHTML =
      "<p>Seret efek ke sambungan klip. " +
      (index
        ? "Masuk ke klip " + (index + 1)
        : "Pilih klip kedua atau berikutnya untuk menambah transisi.") +
      "</p>";
    for (const [key, name] of Object.entries(effects)) {
      const b = button(name, () => transitionTo(index || 1, key));
      b.classList.add("effect-choice", key);
      draggable(b, { type: "transition", text: key });
      b.disabled = edit.clips.length < 2;
      b.classList.toggle(
        "active",
        transitionAt(edit.clips, index, edit.style) === key,
      );
    }
    button("Ikuti gaya", () => change(() => delete c.transition)).disabled =
      !index;
  }
}
function draw() {
  panel();
  $("styles").innerHTML = styles
    .map(
      ([name, color, font], i) =>
        '<button class="' +
        (edit.style === i ? "chosen" : "") +
        '"><b style="color:' +
        color +
        ";font-family:" +
        font +
        '">' +
        "Aa" +
        "</b>" +
        name +
        "</button>",
    )
    .join("");
  Array.from($("styles").children).forEach(
    (b, i) => (b.onclick = () => change(() => (edit.style = i))),
  );
  const c = current();
  $("inspector").innerHTML = c
    ? '<label><input type="checkbox" id="cap" ' +
      (edit.captions ? "checked" : "") +
      '> Caption</label><textarea id="copy" rows="3"></textarea><button id="update">Simpan teks</button>'
    : "<p>Transisi · " + effects[styles[edit.style][6]] + "</p>";
  if (c) {
    $("copy").value = c.text;
    $("copy").onfocus = () => video.pause();
    $("copy").onkeydown = (e) => {
      if (e.ctrlKey && e.key === "Enter") $("update").click();
    };
    $("update").onclick = () =>
      change(() => {
        current().text = $("copy").value;
        delete current().sourceWords;
      });
    $("cap").onchange = (e) => change(() => (edit.captions = e.target.checked));
  }
  $("smart").disabled = !c;
  $("addlayer").disabled = !c;
  if (c) {
    $("inspector").insertAdjacentHTML(
      "beforeend",
      '<label><input id="auto" type="checkbox"> Auto punch-in</label><button id="punch">Ubah zoom klip</button><button id="subsettings">Gaya caption</button>',
    );
    $("auto").checked = !!edit.autoPunch;
    $("auto").onchange = (e) =>
      change(() => (edit.autoPunch = e.target.checked));
    $("punch").onclick = () =>
      change(() => (current().punch = zoomAt(edit, index) <= 1));
    const selectedName =
      captionStyle(edit).preset?.name ?? captionPresets.legacy.name;
    $("subsettings").textContent = "Caption · " + selectedName;
    $("subsettings").onclick = () => chooseTab(5);
  }
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  for (const k of ["split", "play", "prev", "next", "export", "full"])
    $(k).disabled = !c;
  for (const name of ["keyframe", "broll"]) $(name).disabled = !c;
  selection(selected() ? selectedLayer : -1, transitionSelection);

  rebuildLayers();
  timeline();
  icons();
}
function timeline() {
  const box = $("timeline"),
    duration = total() || 60;
  box.style.width = 100 * $("zoom").value + "%";
  const ticks = Math.max(2, Math.floor(box.clientWidth / 95));
  box.innerHTML =
    '<div class="ruler">' +
    Array.from(
      { length: ticks + 1 },
      (_, i) =>
        "<small>" +
        (duration / ticks >= 1
          ? time((i * duration) / ticks)
          : ((i * duration) / ticks).toFixed(2)) +
        "</small>",
    ).join("") +
    "</div>";
  layerTrack(box, duration);
  for (const track of ["caption", "video", "audio"]) {
    const row = document.createElement("div");
    row.className = "track " + track;
    box.append(row);
    let offset = 0;
    edit.clips.forEach((c, i) => {
      const b = document.createElement("button");
      b.className = "block" + (i === index ? " selected" : "");
      b.style.width = (len(c) / duration) * 100 + "%";
      b.style.flex = "none";
      b.textContent =
        track === "video"
          ? c.hook
            ? "✦ Hook"
            : "Klip " + (i + 1)
          : track === "caption"
            ? c.text
            : "♫ " + time(len(c));
      if (project.thumbnails && track !== "caption") {
        const src = "/p/" + id + "/";
        if (track === "audio") {
          b.textContent = "";
          b.style.backgroundImage = "url(" + src + "wave.png)";
          b.style.backgroundSize = (100 * project.duration) / len(c) + "% 100%";
          b.style.backgroundPosition =
            (100 * c.start) / Math.max(0.001, project.duration - len(c)) +
            "% center";
        } else {
          const count = Math.max(
            1,
            Math.round((box.clientWidth * len(c)) / duration / 44),
          );
          for (let k = 0; k < count; k++) {
            const tile = document.createElement("i");
            const frame = Math.min(
              79,
              Math.floor(
                (80 * (c.start + (len(c) * (k + 0.5)) / count)) /
                  project.duration,
              ),
            );
            tile.style.backgroundImage = "url(" + src + "strip.jpg)";
            tile.style.backgroundPosition = (100 * frame) / 79 + "% center";
            if (k === 0) b.textContent = "";
            b.append(tile);
          }
        }
      }
      b.onclick = (e) => {
        selection();
        if (tab === 4) panel();
        seek(
          i,
          (len(c) * (e.clientX - b.getBoundingClientRect().left)) /
            b.offsetWidth,
        );
        if (track === "caption") $("copy").focus();
      };
      if (track === "video") {
        b.onclick = null;
        bindClip(b, i, c);
      }
      row.append(b);
      if (track === "video" && i) {
        const join = document.createElement("button");
        join.className = "join";
        join.textContent = c.transition ? "◆" : "+";
        join.style.left = (offset / duration) * 100 + "%";
        join.dataset.join = i;
        join.title = effects[transitionAt(edit.clips, i, edit.style)];
        join.classList.toggle("focused", i === transitionSelection);
        join.onclick = () => {
          selection(-1, i);

          seek(i);
          chooseTab(3);
        };
        box.append(join);
      }
      offset += len(c);
    });
  }
  box.insertAdjacentHTML("beforeend", '<div id="needle"></div>');
  box.querySelector(".ruler").onpointerdown = (event) => {
    const scrub = (e) => {
      let t =
        ((e.clientX - box.getBoundingClientRect().left) / box.clientWidth) *
        duration;
      for (const [i, c] of edit.clips.entries()) {
        if (t < len(c)) return seek(i, Math.max(0, t));
        t -= len(c);
      }
      if (current())
        seek(edit.clips.length - 1, len(edit.clips.at(-1)) - 0.001);
    };
    scrub(event);
    window.addEventListener("pointermove", scrub);
    const stop = () => window.removeEventListener("pointermove", scrub);
    window.addEventListener("pointerup", stop, { once: true });
  };
  update();
}
function seek(i, offset = 0, play = false) {
  if (!edit.clips[i]) return;
  if (!play) video.pause();
  const different = index !== i;
  index = i;
  video.currentTime = current().start + offset;
  if (different) {
    document.querySelectorAll(".track:not(.layers)").forEach((row) => {
      row.querySelector(".selected")?.classList.remove("selected");
      row.children[index]?.classList.add("selected");
    });
    $("copy").value = current().text;
    if (tab === 2 || tab === 3) {
      panel();
      icons();
    }
  }
  update();
  motionControls();
  if (play) video.play().catch(() => {});
}
function update() {
  const c = current();
  if (!c) return;
  const elapsed = Math.max(0, Math.min(len(c), video.currentTime - c.start));
  const t = total(edit.clips.slice(0, index)) + elapsed;
  $("timer").textContent = time(t) + " / " + time(total());
  $("needle").style.left = (100 * t) / total() + "%";
  const transition = transitionAt(edit.clips, index, edit.style);
  const style = captionStyle(edit);
  const q = edit.captions
    ? captionEvents(c, edit.mode, style.preset).find(
        (q) => q.start <= video.currentTime && q.end > video.currentTime,
      )
    : null;
  const sub = $("subtitle");
  sub.classList.toggle("designed", !!style.preset);
  const html = captionMarkup(q, style.preset, style.accent);
  if (sub.dataset.content !== html) {
    sub.innerHTML = html;
    sub.dataset.content = html;
  }
  const scale =
    q && edit.mode === "pop" && (!style.preset || q.speaking)
      ? Math.min(1, 0.89 + 1.65 * (video.currentTime - q.start))
      : 1;
  sub.style.cssText =
    "color:" +
    style.color +
    ";font-family:" +
    style.font +
    ";font-size:" +
    style.size / 10.8 +
    "cqw;-webkit-text-stroke:" +
    style.outline / 5.4 +
    "cqw black;top:" +
    style.level +
    "%;transform:translateY(-50%) scale(" +
    scale +
    ")";
  applyCamera(
    pose(c, elapsed / len(c), {
      x: 50,
      y: 50,
      size: zoomAt(edit, index) * 100,
    }),
  );
  previewLayers(t);
  if (!video.paused) {
    const scroll = $("scroll"),
      x = $("needle").offsetLeft;
    if (
      x - scroll.scrollLeft > scroll.clientWidth - 12 ||
      x < scroll.scrollLeft
    )
      scroll.scrollLeft = x - 30;
  }
  $("shade").style.background =
    transition === "flash"
      ? "white"
      : transition === "fade"
        ? "black"
        : "transparent";
  $("shade").style.opacity = Math.max(
    0,
    1 - elapsed / Math.min(0.16, len(c) / 2),
  );
}
let frame;
function tick() {
  if (video.paused) return;
  if (!video.seeking && video.currentTime >= current().end) {
    if (edit.clips[index + 1]) {
      if (Math.abs(current().end - edit.clips[index + 1].start) > 0.001)
        video.currentTime = edit.clips[index + 1].start;
      index++;
      document.querySelectorAll(".track:not(.layers)").forEach((row) => {
        row.children[index - 1].classList.remove("selected");
        row.children[index].classList.add("selected");
      });
      $("copy").value = current().text;
      if (tab === 2 || tab === 3) {
        panel();
        icons();
      }
    } else {
      video.pause();
      seek(0);
      return;
    }
  }
  update();
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}
video.addEventListener("seeked", update);
video.onplay = () => {
  $("play").innerHTML = icon("pause");
  icons();
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
};
video.onpause = () => {
  document.querySelectorAll("#overlays video").forEach((v) => v.pause());
  $("play").innerHTML = icon("play");
  motionControls();
  icons();
};
video.onended = () =>
  seek(edit.clips[index + 1] ? index + 1 : 0, 0, !!edit.clips[index + 1]);
$("play").onclick = () => (video.paused ? video.play() : video.pause());
$("prev").onclick = () => seek(Math.max(0, index - 1));
$("next").onclick = () => seek(index + 1);
$("full").onclick = () => $("frame").requestFullscreen();
video.onclick = () => $("play").click();
$("delete").onclick = erase;
$("split").onclick = () => {
  selection();
  const c = current(),
    t = video.currentTime;
  if (t - c.start < 0.1 || c.end - t < 0.1)
    return toast("Geser penanda ke tengah klip dulu.");
  const words = c.text.split(" "),
    aligned = c.words?.map((w) => w.text).join(" ") === c.text,
    n = aligned
      ? c.words.filter((w) => (w.start + w.end) / 2 < t).length
      : Math.round(((t - c.start) / len(c)) * words.length);
  change(
    () =>
      edit.clips.splice(
        index,
        1,
        {
          ...c,
          sourceWords: undefined,
          end: t,
          words: aligned ? c.words.slice(0, n) : undefined,
          text: words.slice(0, n).join(" "),
        },
        {
          start: t,
          words: aligned ? c.words.slice(n) : undefined,
          end: c.end,
          text: words.slice(n).join(" "),
          transition: "cut",
        },
      ),
    index + 1,
  );
};
$("zoom").oninput = (e) => scaleTimeline(+e.target.value);
$("minus").onclick = () => scaleTimeline(+$("zoom").value / 1.5);
$("plus").onclick = () => scaleTimeline(+$("zoom").value * 1.5);
$("smart").onclick = promptCut;
$("addlayer").onclick = () => chooseTab(4);
$("export").onclick = async () => {
  video.pause();
  busy("Menyiapkan export…");
  try {
    await saves;
    await api("/p/" + id + "/render", {});
    await wait(id);
    dialog(
      "Video siap",
      '<p>MP4 · 1080 × 1920</p><a href="/p/' +
        id +
        '/mp4" download>Unduh video</a>',
    );
  } catch (e) {
    toast(e.message);
  } finally {
    busy("");
  }
};
document.onkeydown = (e) => {
  if (
    pending ||
    $("modal").open ||
    e.target.matches(
      "textarea,select,input:not([type=range]),[contenteditable=true]",
    )
  )
    return;
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) $("play").click();
    return;
  }
  if (!current()) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === "z") {
      e.preventDefault();
      $(e.shiftKey ? "redo" : "undo").click();
    }
    return;
  }
  if (e.key === "+" || e.key === "=") $("plus").click();
  if (e.key === "-") $("minus").click();
  if (e.code === "KeyS") $("split").click();
  if (["Delete", "Backspace"].includes(e.key)) {
    e.preventDefault();
    if (!e.repeat) erase();
  }
  if (e.key === "Escape") {
    selection();
    chooseTab(4);
  }

  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    let t =
      video.currentTime -
      current().start +
      (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30);
    if (t < 0 && index > 0)
      return seek(index - 1, Math.max(0, len(edit.clips[index - 1]) + t));
    if (t >= len(current()) && edit.clips[index + 1])
      return seek(
        index + 1,
        Math.min(len(edit.clips[index + 1]) - 0.001, t - len(current())),
      );
    seek(index, Math.max(0, Math.min(len(current()) - 0.001, t)));
  }
};
let selectedLayer = -1,
  zoomFrame;
function atTime() {
  return (
    total(edit.clips.slice(0, index)) +
    clamp(video.currentTime - current().start, 0, len(current()))
  );
}
function goTo(seconds) {
  let remaining = clamp(seconds, 0, total() - 0.001);
  for (const [i, c] of edit.clips.entries()) {
    if (remaining < len(c)) return seek(i, remaining);
    remaining -= len(c);
  }
}
function promptCut() {
  const proposal = smartCut(edit.clips);
  dialog(
    "Smart Cut",
    "<p>" +
      proposal.fillers +
      " kata pengisi · " +
      proposal.repeats +
      " pengulangan · " +
      proposal.pauses +
      " jeda panjang</p><p>Durasi " +
      total().toFixed(1) +
      " dtk → " +
      total(proposal.clips).toFixed(1) +
      ' dtk</p><button id="applycut" class="primary">Terapkan potongan</button>',
  );
  $("applycut").disabled =
    !proposal.clips.length ||
    !(proposal.fillers + proposal.pauses + proposal.repeats);
  $("applycut").onclick = () => {
    $("modal").close();
    change(() => (edit.clips = proposal.clips), 0);
  };
}
function hookModels() {
  return [...new Set(["gpt", ...models])]
    .map(
      (m) =>
        '<option value="' +
        escapeHtml(m) +
        '">9Router · ' +
        escapeHtml(m) +
        "</option>",
    )
    .join("");
}
function again() {
  dialog(
    "Pilih ulang hook",
    '<p>Kirim transkrip ke 9Router. Proyek tetap memakai klip saat ini sampai kamu memilih draft.</p><select id="router">' +
      hookModels() +
      '</select><button class="primary" id="ask">Cari hook</button>',
  );
  $("ask").onclick = async () => {
    $("modal").close();
    busy("Mencari hook…");
    try {
      await saves;
      project = await api("/p/" + id + "/hooks", { model: $("router").value });
      draw();
    } catch (e) {
      toast(e.message);
    } finally {
      busy("");
    }
  };
}
function addLayer(type, text, asset, limit = 10, source) {
  if ((edit.layers?.length || 0) >= 40)
    return toast("Batas 40 elemen tercapai.");
  const start = Math.min(atTime(), Math.max(0, total() - 0.2));
  const layer = {
    type,
    text,
    asset,
    source,
    limit,
    start,
    end: Math.min(total(), start + Math.min(limit, 2.5)),
    x: type === "sticker" ? 79 : 50,
    y: type === "sticker" ? 18 : type === "card" ? 61 : 50,
    size: type === "media" ? 100 : 30,
  };
  change(() => {
    edit.layers ??= [];
    transitionSelection = -1;
    selectedLayer = edit.layers.push(layer) - 1;
  });
  goTo(start);
}
async function addMedia(file) {
  if (!file) return;
  const form = new FormData();
  form.append("file", file);
  busy("Menyiapkan B-roll…");
  try {
    const r = await api("/p/" + id + "/asset", form);
    addLayer("media", file.name, r.asset, r.duration);
  } catch (e) {
    toast(e.message);
  } finally {
    busy("");
  }
}
function layerPanel(box) {
  box.innerHTML =
    '<button class="primary" id="import">Tambah foto / video</button><input id="asset" hidden type="file" accept="image/png,image/webp,image/jpeg,video/*"><p>Seret stiker, kartu, atau file media ke waktu yang diinginkan.</p><div class="symbols"></div><button class="card" id="card">+ Kartu kata kunci</button><div id="elements"></div>';
  $("import").onclick = () => $("asset").click();
  $("asset").onchange = (e) => addMedia(e.target.files[0]);
  for (const symbol of ["★", "➜", "♥", "✓", "✎", "✦", "!", "?"]) {
    const b = document.createElement("button");
    b.textContent = symbol;
    b.onclick = () => addLayer("sticker", symbol);
    draggable(b, { type: "sticker", text: symbol });
    box.querySelector(".symbols").append(b);
  }
  draggable($("card"), { type: "card", text: "Kartu" });
  $("card").onclick = () =>
    addLayer(
      "card",
      current().text.split(" ").slice(0, 3).join(" ") || "Sorotan",
    );
  for (const [i, item] of (edit.layers || []).entries()) {
    const b = document.createElement("button");
    b.className = "card" + (i === selectedLayer ? " pick" : "");
    b.textContent = time(item.start) + " · " + item.text;
    b.onclick = () => {
      selection(i);
      goTo(item.start);
      chooseTab(4);
      timeline();
    };
    if (item.type === "media") draggable(b, item);
    $("elements").append(b);
  }
  const layer = edit.layers?.[selectedLayer];
  if (!layer) return;
  const fields = document.createElement("div");
  fields.innerHTML =
    (layer.type === "media" ? "" : '<input id="label" maxlength="60">') +
    '<div class="row"><label>Awal<input type="number" id="begin" min="0" step=".1"></label><label>Durasi<input type="number" id="length" min=".1" step=".1"></label></div><label>Ukuran<input id="size" type="range" min="10" max="100"></label><div class="row"><button id="apply" class="primary">Terapkan</button><button id="remove">Hapus</button></div>';
  fields.className = "element-edit";
  box.prepend(fields);
  if ($("label")) $("label").value = layer.text;
  $("begin").value = layer.start.toFixed(2);
  $("length").value = len(layer).toFixed(2);
  $("size").value = layer.size;
  $("apply").onclick = () => {
    const start = clamp(+$("begin").value, 0, total() - 0.1);
    const end = Math.min(
      total(),
      start + clamp(+$("length").value, 0.1, layer.limit),
    );
    change(() =>
      Object.assign(layer, {
        start,
        end,
        size: +$("size").value,
        text: $("label")?.value || layer.text,
      }),
    );
    goTo(start);
  };
  $("remove").onclick = erase;
  fields.insertAdjacentHTML(
    "afterbegin",
    '<div class="row"><button id="up">Ke depan</button><button id="down">Ke belakang</button><button id="visibility"></button></div>',
  );
  $("up").disabled = selectedLayer === edit.layers.length - 1;
  $("down").disabled = selectedLayer === 0;
  $("up").onclick = () => reorder(selectedLayer, 1);
  $("down").onclick = () => reorder(selectedLayer, -1);
  $("visibility").textContent = layer.hidden ? "Tampilkan" : "Sembunyikan";
  $("visibility").onclick = () => change(() => (layer.hidden = !layer.hidden));
  if (
    layer.source &&
    /^https:\/\/(commons\.wikimedia\.org|openverse\.org)\//.test(
      layer.source.page,
    )
  ) {
    const a = document.createElement("a");
    a.href = layer.source.page;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = layer.source.title + " · " + layer.source.license;
    fields.append(a);
  }
}
function captionPanel(box) {
  box.innerHTML =
    '<div id="captionPresets" class="caption-presets"></div><label>Animasi<select id="animation"><option value="highlight">Sorot saat diucapkan</option><option value="pop">Pop · satu kata</option><option value="classic">Frasa statis</option></select></label><label>Warna sorotan <input type="color" id="accent"></label><label>Ukuran<input type="range" id="fontSize" min="60" max="140"></label><label>Posisi vertikal<input type="range" id="level" min="10" max="90"></label><p>Klik blok caption di timeline untuk mengoreksi teks.</p>';
  for (const [id, preset] of Object.entries(captionPresets)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className =
      "caption-preset" +
      ((edit.captionPreset ?? "auto") === id ? " chosen" : "");
    button.setAttribute(
      "aria-pressed",
      String((edit.captionPreset ?? "auto") === id),
    );
    if (preset.sample) {
      const demo = document.createElement("span");
      demo.className = "preset-sample";
      demo.style.fontFamily = preset.font;
      demo.innerHTML = captionMarkup(
        { parts: preset.sample, active: 1 },
        preset,
        preset.accent,
      );
      button.append(demo);
    }
    const name = document.createElement("small");
    name.textContent = preset.name;
    button.append(name);
    button.onclick = () =>
      change(() => {
        edit.captionPreset = id;
        delete edit.accent;
      });
    $("captionPresets").append(button);
  }
  $("animation").value = edit.mode || "highlight";
  $("animation").onchange = (e) => change(() => (edit.mode = e.target.value));
  for (const [key, defaultValue] of Object.entries({
    accent: captionStyle(edit).accent,
    fontSize: 100,
    level: 76,
  })) {
    $(key).value = edit[key] ?? defaultValue;
    $(key).onchange = (e) =>
      change(
        () => (edit[key] = key === "accent" ? e.target.value : +e.target.value),
      );
  }
}
function trackDrag(event, onMove, finish) {
  event.preventDefault();
  event.stopPropagation();
  video.pause();
  const initial = event.clientX;
  let moved = false;
  const move = (e) => {
    if (
      !moved &&
      Math.abs(e.clientX - initial) < 3 &&
      Math.abs(e.clientY - event.clientY) < 3
    )
      return;
    moved = true;
    onMove(((e.clientX - initial) * total()) / $("timeline").clientWidth, e);
  };
  const done = (e) => {
    $("snapline")?.remove();
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", done);
    window.removeEventListener("pointercancel", done);
    if (e.type === "pointercancel") {
      draw();
      return;
    }
    finish(moved, e);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", done);
  window.addEventListener("pointercancel", done);
}
function edges(b) {
  for (const edge of ["start", "end"]) {
    const grip = document.createElement("span");
    grip.dataset.edge = edge;
    grip.title = edge === "start" ? "Trim awal" : "Trim akhir";
    b.append(grip);
  }
}
function bindClip(b, i, c) {
  keyDots(b, c);
  edges(b);
  b.onpointerdown = (event) => {
    if (event.button !== 0) return;
    selection();
    if (tab === 4) panel();
    const anchor = total(edit.clips.slice(0, i));
    const edge = event.target.dataset.edge,
      origin = b.getBoundingClientRect();
    let target = i,
      start = c.start,
      end = c.end;
    trackDrag(
      event,
      (delta, e) => {
        if (edge) {
          const from = anchor + (edge === "start" ? 0 : len(c));
          delta = magnetic(from + delta, 0, -1, e.altKey) - from;
          if (edge === "start") start = clamp(c.start + delta, 0, c.end - 0.1);
          else end = clamp(c.end + delta, c.start + 0.1, project.duration);
          b.style.width = (100 * (end - start)) / total() + "%";
          b.style.transform =
            "translateX(" + ((start - c.start) * origin.width) / len(c) + "px)";
          video.currentTime = edge === "start" ? start : end - 0.001;
          b.dataset.drag = (end - start).toFixed(2) + "s";
        } else {
          b.style.transform =
            "translateX(" + (e.clientX - event.clientX) + "px)";
          const row = b.parentNode;
          const position =
            ((e.clientX - row.getBoundingClientRect().left) / row.clientWidth) *
            total();
          let sum = 0;
          target = edit.clips.length - 1;
          for (const [j, item] of edit.clips.entries()) {
            sum += len(item);
            if (position < sum) {
              target = j;
              break;
            }
          }
          for (const [k, item] of Array.from(row.children).entries())
            item.classList.toggle("target", k === target);
        }
        b.classList.add("dragging");
      },
      (moved) => {
        if (!moved) {
          seek(
            i,
            clamp(
              ((event.clientX - origin.left) / origin.width) * len(c),
              0,
              len(c) - 0.001,
            ),
          );
          return;
        }
        if (edge) change(() => (edit.clips[i] = trim(c, start, end)), i);
        else
          change(
            () => edit.clips.splice(target, 0, edit.clips.splice(i, 1)[0]),
            target,
          );
      },
    );
  };
}
function layerTrack(box, duration) {
  const labels = document.querySelector(".labels");
  const count = Math.max(1, edit.layers?.length || 0);
  labels.querySelectorAll(".lane").forEach((n) => n.remove());
  if (!labels.firstElementChild.classList.contains("captionLabel")) {
    labels.firstElementChild.remove();
    labels.firstElementChild.className = "captionLabel";
  }
  box.style.setProperty("--lanes", count);
  for (let i = count - 1; i >= 0; i--) {
    const l = edit.layers?.[i],
      row = document.createElement("div");
    row.className = "track layers";
    row.dataset.lane = i;
    box.append(row);
    const label = document.createElement("span");
    label.className = "lane";
    label.textContent = l
      ? (l.hidden ? "◌ " : "") +
        (l.type === "media"
          ? "B-roll"
          : l.type === "card"
            ? "Kartu"
            : "Stiker") +
        " " +
        (i + 1)
      : "Elemen";
    labels.insertBefore(label, labels.querySelector(".captionLabel"));
    if (!l) continue;
    label.onclick = () => {
      selection(i);
      goTo(l.start);
      chooseTab(4);
    };

    if (l.start >= duration) continue;
    const b = document.createElement("button");
    b.className = "block";
    b.textContent = l.text;
    b.title = l.text + " · Seret untuk pindah waktu atau urutan track";
    b.dataset.index = i;
    b.classList.add(l.type);
    b.classList.toggle("focused", selectedLayer === i);
    if (l.hidden) b.style.opacity = 0.45;
    if (l.type === "media") {
      const thumb = document.createElement("video");
      thumb.className = "layer-thumb";
      thumb.muted = true;
      thumb.preload = "metadata";
      thumb.src = "/p/" + id + "/media/" + l.asset + "#t=0.05";
      b.prepend(thumb);
    }
    keyDots(b, l);

    row.append(b);
    edges(b);
    function place(start, end) {
      b.style.left = (100 * start) / duration + "%";
      b.style.width =
        (100 * (Math.min(end, duration) - start)) / duration + "%";
    }
    place(l.start, l.end);
    b.onpointerdown = (event) => {
      const edge = event.target.dataset.edge;
      let destination = i;
      let start = l.start,
        end = l.end;
      trackDrag(
        event,
        (delta, e) => {
          if (!edge) {
            destination = clamp(
              i - Math.round((e.clientY - event.clientY) / row.offsetHeight),
              0,
              count - 1,
            );
            b.style.transform =
              "translateY(" + (i - destination) * row.offsetHeight + "px)";
            b.style.zIndex = 4;
          }
          const origin = edge === "end" ? l.end : l.start;
          delta =
            magnetic(origin + delta, edge ? 0 : len(l), i, e.altKey) - origin;
          if (edge === "start")
            start = clamp(
              l.start + delta,
              Math.max(0, l.end - l.limit),
              l.end - 0.1,
            );
          else if (edge === "end")
            end = clamp(
              l.end + delta,
              l.start + 0.1,
              Math.min(duration, l.start + l.limit),
            );
          else {
            start = clamp(l.start + delta, 0, Math.max(0, duration - len(l)));
            end = Math.min(duration, start + len(l));
          }
          place(start, end);
        },
        (moved) => {
          selection(destination);
          if (moved)
            change(() => {
              Object.assign(l, { start, end });
              if (destination !== i)
                edit.layers.splice(destination, 0, edit.layers.splice(i, 1)[0]);
            });
          goTo(
            moved
              ? start
              : clamp(
                  ((event.clientX - box.getBoundingClientRect().left) /
                    box.clientWidth) *
                    duration,
                  start,
                  end - 0.001,
                ),
          );
          chooseTab(4);
        },
      );
    };
  }
}
function rebuildLayers() {
  $("overlays").replaceChildren();
  for (const [i, l] of (edit.layers || []).entries()) {
    const node = document.createElement(l.type === "media" ? "video" : "div");
    node.className = "overlay " + l.type;
    node.dataset.index = i;
    node.style.zIndex = i * 2 + 2;
    node.classList.toggle("focused", selectedLayer === i);
    if (l.type === "card") {
      const paper = document.createElement("div");
      paper.className = "paperMask";
      paper.style.zIndex = i * 2 + 1;
      paper.dataset.for = i;
      $("overlays").append(paper);
    }

    if (l.type === "media") {
      node.muted = true;
      node.playsInline = true;
      node.src = "/p/" + id + "/media/" + l.asset;
      node.style.width = l.size + "%";
      node.style.height = "auto";
    } else {
      node.textContent = l.text;
      node.style.fontSize =
        (l.size * (l.type === "card" ? 2.6 : 7)) / 10.8 + "cqw";
    }
    node.style.left = l.x + "%";
    node.style.top = l.y + "%";
    node.onpointerdown = (event) => {
      const r = $("frame").getBoundingClientRect();
      const initial = pose(l, clamp((atTime() - l.start) / len(l), 0, 1));
      let { x, y } = initial;
      trackDrag(
        event,
        (_, e) => {
          x = clamp(
            initial.x + ((e.clientX - event.clientX) / r.width) * 100,
            0,
            100,
          );
          y = clamp(
            initial.y + ((e.clientY - event.clientY) / r.height) * 100,
            0,
            100,
          );
          node.style.left = x + "%";
          node.style.top = y + "%";
        },
        (moved) => {
          selection(i);
          if (moved)
            change(() =>
              l.keys?.length
                ? storePose(l, progress(l), { x, y, size: initial.size })
                : Object.assign(l, { x, y }),
            );
          chooseTab(4);
        },
      );
    };
    $("overlays").append(node);
  }
}
function previewLayers(t) {
  $("overlays")
    .querySelectorAll(".overlay")
    .forEach((node, i) => {
      const l = edit.layers[i];
      node.hidden = l.hidden || t < l.start - 0.0001 || t >= l.end;
      if (l.type === "card") node.previousElementSibling.hidden = node.hidden;
      if (!node.hidden) setPose(node, l, pose(l, (t - l.start) / len(l)));

      if (l.type === "media") {
        if (!node.hidden && Math.abs(node.currentTime - t + l.start) > 0.09)
          node.currentTime = t - l.start;
        if (node.hidden || video.paused) node.pause();
        else if (node.paused) node.play().catch(() => {});
      }
    });
}
function scaleTimeline(value, clientX) {
  const scroll = $("scroll"),
    bar = $("zoom");
  const anchor =
    clientX == null
      ? clamp(
          (atTimeSafe() / Math.max(0.01, total())) * $("timeline").clientWidth -
            scroll.scrollLeft,
          0,
          scroll.clientWidth,
        )
      : clientX - scroll.getBoundingClientRect().left;
  const ratio = (scroll.scrollLeft + anchor) / $("timeline").clientWidth;
  bar.value = clamp(value, 1, 32);
  cancelAnimationFrame(zoomFrame);
  zoomFrame = requestAnimationFrame(() => {
    timeline();
    scroll.scrollLeft = ratio * $("timeline").clientWidth - anchor;
  });
}
function atTimeSafe() {
  return current() ? atTime() : 0;
}
$("scroll").onwheel = (e) => {
  if (!e.ctrlKey && !e.metaKey) {
    if (
      $("scroll").scrollWidth > $("scroll").clientWidth &&
      Math.abs(e.deltaY) > Math.abs(e.deltaX)
    ) {
      e.preventDefault();
      $("scroll").scrollLeft += e.deltaY;
    }
    return;
  }
  e.preventDefault();
  scaleTimeline(+$("zoom").value * (e.deltaY < 0 ? 1.3 : 0.76), e.clientX);
};

let transitionSelection = -1;
let snapEnabled = localStorage.getItem("potong-snap") !== "off";
function refreshSnap() {
  $("magnet").setAttribute("aria-pressed", String(snapEnabled));
  $("magnet").title = snapEnabled
    ? "Magnet aktif · tahan Alt untuk lepas"
    : "Aktifkan magnet";
}
$("magnet").onclick = () => {
  snapEnabled = !snapEnabled;
  localStorage.setItem("potong-snap", snapEnabled ? "on" : "off");
  refreshSnap();
};
refreshSnap();
function selected() {
  return edit.layers?.[selectedLayer];
}
function selection(layer = -1, join = -1) {
  selectedLayer = layer;
  transitionSelection = join;
  $("delete").disabled =
    !selected() && transitionSelection < 1 && edit.clips.length < 2;
  $("delete").title = selected()
    ? "Hapus elemen (Backspace)"
    : join > 0
      ? "Hapus transisi (Backspace)"
      : "Hapus klip (Backspace)";
  document
    .querySelectorAll(".layers .block,.overlay")
    .forEach((el) =>
      el.classList.toggle("focused", Number(el.dataset.index) === layer),
    );
  document
    .querySelectorAll(".join")
    .forEach((el) =>
      el.classList.toggle("focused", Number(el.dataset.join) === join),
    );
  if ($("motion").hidden === false) motionControls();
}
function erase() {
  if (selected()) {
    const i = selectedLayer;
    selection();
    change(() => edit.layers.splice(i, 1));
  } else if (transitionSelection > 0) {
    const i = transitionSelection;
    selection();
    if (edit.clips[i]) change(() => (edit.clips[i].transition = "cut"), i);
  } else if (edit.clips.length > 1) change(() => edit.clips.splice(index, 1));
}
function boundaries() {
  let offset = 0;
  return edit.clips.slice(0, -1).map((c) => (offset += len(c)));
}
function magnetic(value, span = 0, ignore = -1, bypass = false) {
  $("snapline")?.remove();
  if (!snapEnabled || bypass) return value;
  const points = [0, total(), atTimeSafe(), ...boundaries()];
  for (const [i, l] of (edit.layers || []).entries())
    if (i !== ignore) points.push(l.start, l.end);
  let dist = (9 * total()) / $("timeline").clientWidth,
    answer = value,
    guide;
  for (const point of points) {
    if (point > total()) continue;
    for (const edge of [value, value + span]) {
      const diff = point - edge;
      if (Math.abs(diff) < dist) {
        dist = Math.abs(diff);
        answer = value + diff;
        guide = point;
      }
    }
  }
  if (guide != null) showGuide(guide);
  return answer;
}
function showGuide(t) {
  $("snapline")?.remove();
  const line = document.createElement("div");
  line.id = "snapline";
  line.style.left = (100 * t) / total() + "%";
  $("timeline").append(line);
}
function transitionTo(i, key) {
  if (i <= 0 || !edit.clips[i])
    return toast("Split klip untuk membuat sambungan dulu.");
  selection(-1, i);
  change(() => (edit.clips[i].transition = key), i);
  seek(i);
  chooseTab(3);
}
let dragging;
function draggable(node, item) {
  node.draggable = true;
  node.title = "Seret ke timeline";
  node.ondragstart = (e) => {
    dragging = item;
    e.dataTransfer.setData("text/plain", item.text);
    e.dataTransfer.effectAllowed = "copy";
    video.pause();
    $("timeline").classList.add("dropping");
  };
  node.ondragend = clearDrop;
}
function clearDrop() {
  dragging = null;
  $("snapline")?.remove();
  $("timeline").classList.remove("dropping");
  document
    .querySelectorAll(".dropjoin")
    .forEach((b) => b.classList.remove("dropjoin"));
}
function dropLocation(e) {
  const box = $("timeline"),
    r = box.getBoundingClientRect();
  let t = clamp(((e.clientX - r.left) / r.width) * total(), 0, total());
  const offset = e.clientX - $("scroll").getBoundingClientRect().left;
  if (offset < 22) $("scroll").scrollLeft -= 16;
  if (offset > $("scroll").clientWidth - 22) $("scroll").scrollLeft += 16;
  if (dragging?.type === "transition") {
    const cuts = boundaries();
    let join = -1,
      distance = Infinity;
    cuts.forEach((v, i) => {
      if (Math.abs(v - t) < distance) {
        distance = Math.abs(v - t);
        join = i + 1;
      }
    });
    document
      .querySelectorAll(".join")
      .forEach((b) => b.classList.toggle("dropjoin", +b.dataset.join === join));
    if (join > 0) showGuide(cuts[join - 1]);
    return join;
  }
  return magnetic(t, 0, -1, e.altKey);
}
$("scroll").ondragover = (e) => {
  if (!project) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = "copy";
  dropLocation(e);
};
$("scroll").ondrop = (e) => {
  if (!project) return;
  e.preventDefault();
  e.stopPropagation();
  const item = dragging,
    position = dropLocation(e);
  clearDrop();
  if (item?.type === "transition") return transitionTo(position, item.text);
  goTo(position);
  if (item?.type === "media")
    addLayer("media", item.text, item.asset, item.limit, item.source);
  else if (item)
    addLayer(
      item.type,
      item.type === "card"
        ? current().text.split(" ").slice(0, 3).join(" ") || "Sorotan"
        : item.text,
    );
  else if (e.dataTransfer.files[0]) {
    chooseTab(4);
    addMedia(e.dataTransfer.files[0]);
  }
};
function reorder(i, delta) {
  const to = i + delta;
  if (to < 0 || to >= edit.layers.length) return;
  selection(to);
  change(() => edit.layers.splice(to, 0, edit.layers.splice(i, 1)[0]));
}
function keyDots(node, item) {
  for (const key of item.keys || []) {
    const dot = document.createElement("i");
    dot.className = "diamond";
    dot.style.left = key.at * 100 + "%";
    node.append(dot);
  }
}
function progress(item) {
  const clock = selected() ? atTime() : video.currentTime;
  return clamp((clock - item.start) / len(item), 0, 1);
}
function motionControls() {
  const box = $("motion");
  if (box.hidden || !current()) return;
  const item = selected() || current();
  const p = progress(item);
  const start = selected() ? item.start : total(edit.clips.slice(0, index));
  const state = pose(
    item,
    p,
    selected() || { x: 50, y: 50, size: Math.round(zoomAt(edit, index) * 100) },
  );
  box.innerHTML =
    '<div class="row"><b>' +
    (selected() ? "Gerak elemen" : "Gerak video") +
    '</b><button id="closeMotion" title="Tutup">×</button></div><p>Geser playhead, atur posisi dan ukuran, lalu simpan titik.</p>';
  for (const [field, label] of [
    ["x", "Horizontal"],
    ["y", "Vertikal"],
    ["size", "Ukuran"],
  ]) {
    const name = "pose" + field;
    const low = field === "size" ? (selected() ? 10 : 100) : 0,
      high = field === "size" && !selected() ? 200 : 100;
    box.insertAdjacentHTML(
      "beforeend",
      "<label>" +
        label +
        ' <output id="' +
        name +
        'Out">' +
        Math.round(state[field]) +
        '%</output><input type="range" id="' +
        name +
        '" min="' +
        low +
        '" max="' +
        high +
        '" value="' +
        Math.round(state[field]) +
        '"></label>',
    );
  }
  box.insertAdjacentHTML(
    "beforeend",
    '<button class="primary" id="setKey">◆ ' +
      (keyAt(item, p) ? "Perbarui keyframe" : "Tambah keyframe") +
      '</button><div id="points"></div>',
  );
  $("closeMotion").onclick = () => {
    box.hidden = true;
    $("keyframe").setAttribute("aria-pressed", "false");
    update();
  };
  const values = () => ({
    x: +$("posex").value,
    y: +$("posey").value,
    size: +$("posesize").value,
  });
  for (const slider of box.querySelectorAll("input"))
    slider.oninput = () => {
      video.pause();
      $(slider.id + "Out").textContent = slider.value + "%";
      if (selected())
        setPose(
          $("overlays").querySelectorAll(".overlay")[selectedLayer],
          item,
          values(),
        );
      else applyCamera(values());
    };
  $("setKey").onclick = () => {
    const v = values();
    if (
      selected() &&
      (atTime() < item.start - 0.001 || atTime() > item.end + 0.001)
    )
      return toast("Geser playhead ke dalam elemen.");
    if (item.keys?.length >= 60 && !keyAt(item, progress(item)))
      return toast("Maksimal 60 titik.");
    change(() => storePose(item, progress(item), v));
  };
  for (const [i, key] of (item.keys || []).entries()) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML =
      "<button>◆ " +
      (start + key.at * len(item)).toFixed(2) +
      " dtk · " +
      Math.round(key.size) +
      '%</button><button title="Hapus keyframe">×</button>';
    row.firstChild.onclick = () =>
      goTo(start + Math.min(len(item) - 0.001, key.at * len(item)));
    row.lastChild.onclick = () => change(() => item.keys.splice(i, 1));
    $("points").append(row);
  }
}
function setPose(node, item, state) {
  node.style.left = state.x + "%";
  node.style.top = state.y + "%";
  if (item.type === "media") node.style.width = state.size + "%";
  else
    node.style.fontSize =
      (state.size * (item.type === "card" ? 2.6 : 7)) / 10.8 + "cqw";
}
function applyCamera(state) {
  video.style.transformOrigin = state.x + "% " + state.y + "%";
  video.style.transform = "scale(" + state.size / 100 + ")";
}
$("keyframe").onclick = () => {
  video.pause();
  $("motion").hidden = !$("motion").hidden;
  $("keyframe").setAttribute("aria-pressed", String(!$("motion").hidden));
  if (selected() && (atTime() < selected().start || atTime() >= selected().end))
    goTo(selected().start);
  motionControls();
  update();
  $("right").scrollTop = 0;
};
$("broll").onclick = () => {
  video.pause();
  dialog(
    "B-roll otomatis",
    '<p>9Router memilih hingga tiga momen dari transkrip. Potong mencari video atau foto CC0 dan domain publik dari Wikimedia Commons dan Openverse.</p><select id="sourceModel">' +
      hookModels() +
      '</select><label>Kata kunci manual (opsional)<input id="searchTerm" placeholder="Contoh: coffee beans"></label><p>Isi kata kunci untuk menyisipkan media di playhead tanpa mengirim transkrip ke AI.</p><button class="primary" id="findBroll">Cari dan pasang</button>',
  );
  $("findBroll").onclick = async () => {
    const keyword = $("searchTerm").value.trim(),
      model = $("sourceModel").value;
    $("modal").close();
    busy("Mencari B-roll di Wikimedia Commons…");
    try {
      await saves;
      const shots = await api("/p/" + id + "/broll", { keyword, model });
      const count = Math.min(shots.length, 40 - (edit.layers?.length || 0));
      if (count <= 0) throw Error("Batas 40 elemen tercapai.");
      if (keyword) {
        shots[0].start = Math.min(atTime(), total() - 0.1);
        shots[0].end = Math.min(
          total(),
          shots[0].start + Math.min(shots[0].limit, 2.6),
        );
      }
      change(() => {
        edit.layers ??= [];
        edit.layers.unshift(...shots.slice(0, count));
        selectedLayer = 0;
        transitionSelection = -1;
      });
      goTo(shots[0].start);
      chooseTab(4);
      toast(count + " sisipan ditambahkan · Ctrl+Z untuk membatalkan");
    } catch (e) {
      toast(e.message);
    } finally {
      busy("");
    }
  };
};

$("scroll").onscroll = () =>
  (document.querySelector(".labels").style.transform =
    "translateY(" + -$("scroll").scrollTop + "px)");
function theme(mode) {
  document.documentElement.dataset.theme = mode;
  localStorage.setItem("potong-theme", mode);
  $("theme").innerHTML = icon(mode === "dark" ? "sun" : "moon");
  icons();
}
$("theme").onclick = () =>
  theme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
theme(localStorage.getItem("potong-theme") || "dark");
draw();
api("/models").then((result) => (models = result));
window.addEventListener("resize", () => {
  if (project) timeline();
});
const requested =
  new URLSearchParams(location.search).get("project") ||
  localStorage.getItem("potong-project");
if (requested && /^[a-f0-9-]{36}$/.test(requested))
  openProject(requested).catch(() => toast("Pilih proyek dari folder."));
