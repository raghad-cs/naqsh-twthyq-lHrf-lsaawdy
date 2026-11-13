import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
export type NaqshAudioFormat = "wav" | "mp3" | "webm" | "mp4" | "m4a" | "ogg";

export class AudioPreparationError extends Error {
  constructor(readonly code: "AUDIO_NORMALIZATION_FAILED" | "AUDIO_DURATION_UNAVAILABLE") {
    super(code);
    this.name = "AudioPreparationError";
  }
}

/** Local processing only. Never changes the supplied recording or calls a provider. */
export async function prepareNaqshAudio(
  original: Buffer,
  format: NaqshAudioFormat,
  maxSeconds: number,
) {
  const directory = await mkdtemp(join(tmpdir(), "naqsh-audio-"));
  const input = join(directory, `upload.${format === "mp4" ? "m4a" : format}`);
  try {
    await writeFile(input, original, { mode: 0o600 });
    let preparedPath = input;
    let providerFormat = format;
    if (format === "webm") {
      // MediaRecorder WebM commonly has no container duration. Decode locally first.
      // One extra second detects overlong input without decoding an unbounded file.
      preparedPath = join(directory, "prepared.wav");
      try {
        await execute(process.env.FFMPEG_PATH || "ffmpeg", [
          "-v", "error", "-nostdin", "-i", input, "-t", String(maxSeconds + 1),
          "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le",
          "-f", "wav", "-y", preparedPath,
        ], { timeout: 20_000, maxBuffer: 64 * 1024 });
      } catch {
        throw new AudioPreparationError("AUDIO_NORMALIZATION_FAILED");
      }
      providerFormat = "wav";
    }
    let durationSeconds: number;
    try {
      const { stdout } = await execute(process.env.FFPROBE_PATH || "ffprobe", [
        "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", preparedPath,
      ], { timeout: 10_000, maxBuffer: 1024 });
      durationSeconds = Number(stdout.trim());
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
        throw new Error("missing duration");
      }
    } catch {
      throw new AudioPreparationError("AUDIO_DURATION_UNAVAILABLE");
    }
    return {
      buffer: preparedPath === input ? original : await readFile(preparedPath),
      format: providerFormat,
      durationSeconds,
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
