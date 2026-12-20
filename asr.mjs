import { pipeline, env } from "@huggingface/transformers";
import fs from "node:fs";
import path from "node:path";
env.localModelPath = path.resolve("models") + path.sep;
env.allowRemoteModels = false;
const [, , source, model] = process.argv;
const whisper = await pipeline("automatic-speech-recognition", model, {
  dtype: "q8",
  session_options: { intraOpNumThreads: 5 },
});
const samples = new Float32Array(fs.readFileSync(source).buffer);
const output = await whisper(samples, {
  language: "id",
  task: "transcribe",
  chunk_length_s: 28,
  stride_length_s: 4,
  return_timestamps: model.endsWith("turbo") ? true : "word",
});
fs.writeFileSync(source + ".json", JSON.stringify(output.chunks));
await whisper.dispose();
