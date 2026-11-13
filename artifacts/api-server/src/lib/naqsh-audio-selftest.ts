import {
  AudioPreparationError,
  prepareNaqshAudio,
} from "./naqsh-audio";
import { eighteenSecondStreamingWebm } from "./naqsh-audio-fixture";

/**
 * Exercises the same local processing as uploads, inside the running server.
 * Synthetic silence only: no user's audio, database writes, quota or provider.
 */
export async function verifyNaqshAudioRuntime() {
  const source = eighteenSecondStreamingWebm();
  const unchanged = Buffer.from(source);
  const prepared = await prepareNaqshAudio(source, "webm", 120);
  if (prepared.format !== "wav" || prepared.buffer.subarray(0, 4).toString() !== "RIFF"
      || prepared.durationSeconds < 17.9 || prepared.durationSeconds > 18.2
      || !source.equals(unchanged)) {
    throw new AudioPreparationError("AUDIO_DURATION_UNAVAILABLE", {
      processor: "ffprobe", processorFailure: "invalid_duration",
    });
  }
  return {
    fixture: "streaming_webm_18s",
    fileSizeBytes: source.length,
    inputFormat: "webm",
    outputFormat: prepared.format,
    durationSeconds: Math.round(prepared.durationSeconds * 10) / 10,
    originalUnchanged: true,
    providerCalled: false,
  };
}
