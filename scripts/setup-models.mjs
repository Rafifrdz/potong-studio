import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const models = [
  "Xenova/whisper-small",
  "onnx-community/whisper-large-v3-turbo",
];
const files = [
  "config.json",
  "generation_config.json",
  "preprocessor_config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
];

for (const model of models) {
  for (const file of files) {
    const output = path.resolve("models", model, file);
    const existing = await stat(output).catch(() => null);
    if (existing?.size > 0) continue;
    await mkdir(path.dirname(output), { recursive: true });
    const temporary = output + ".tmp";
    const response = await fetch(
      "https://huggingface.co/" + model + "/resolve/main/" + file,
    );
    if (!response.ok)
      throw Error(model + "/" + file + " HTTP " + response.status);
    console.log("Mengunduh " + model + "/" + file);
    try {
      await pipeline(
        Readable.fromWeb(response.body),
        createWriteStream(temporary),
      );
      await rename(temporary, output);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
