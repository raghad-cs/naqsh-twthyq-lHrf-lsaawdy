import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { AudioPreparationError, audioProcessorDetails, prepareNaqshAudio } from "./naqsh-audio";
import { verifyNaqshAudioRuntime } from "./naqsh-audio-selftest";

const execute = promisify(execFile);
globalThis.fetch = async () => { throw new Error("External requests forbidden in audio tests"); };

test("the production self-test processes an actual 18-second streaming WebM without a provider", async () => {
  const result = await verifyNaqshAudioRuntime();
  assert.equal(result.fixture, "streaming_webm_18s");
  assert.equal(result.fileSizeBytes, 8756);
  assert.equal(result.outputFormat, "wav");
  assert.equal(result.durationSeconds, 18);
  assert.equal(result.originalUnchanged, true);
  assert.equal(result.providerCalled, false);
});

test("browser-style WebM without duration is prepared as WAV before duration validation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "naqsh-audio-test-"));
  try {
    const path = join(directory, "browser.webm");
    await execute("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
      "-c:a", "libopus", "-f", "webm", "-live", "1", path,
    ]);
    const probe = await execute("ffprobe", [
      "-v", "error", "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1", path,
    ]);
    assert.equal(probe.stdout.trim(), "N/A", "reproduces the previous duration-validation failure");
    const original = await readFile(path);
    const snapshot = Buffer.from(original);
    const prepared = await prepareNaqshAudio(original, "webm", 120);
    assert.equal(prepared.format, "wav");
    assert.equal(prepared.buffer.subarray(0, 4).toString(), "RIFF");
    assert.ok(prepared.durationSeconds >= 0.9 && prepared.durationSeconds < 1.2);
    assert.deepEqual(original, snapshot, "original bytes remain untouched");
    const roundTrip = await prepareNaqshAudio(prepared.buffer, "wav", 120);
    assert.equal(roundTrip.buffer, prepared.buffer);
    assert.equal(roundTrip.durationSeconds, prepared.durationSeconds);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("normalization is bounded and still exposes an overlong clip for rejection", async () => {
  const directory = await mkdtemp(join(tmpdir(), "naqsh-audio-test-"));
  try {
    const path = join(directory, "long.webm");
    await execute("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
      "-c:a", "libopus", "-f", "webm", "-live", "1", path,
    ]);
    const prepared = await prepareNaqshAudio(await readFile(path), "webm", 1);
    assert.ok(prepared.durationSeconds > 1);
    assert.ok(prepared.durationSeconds <= 2.1);
    assert.ok(prepared.buffer.length < 70_000);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("invalid audio is rejected locally without a provider", async () => {
  await assert.rejects(
    prepareNaqshAudio(Buffer.from("invalid audio"), "webm", 120),
    (error) => error instanceof AudioPreparationError && error.code === "AUDIO_NORMALIZATION_FAILED",
  );
  await assert.rejects(
    prepareNaqshAudio(Buffer.alloc(0), "wav", 120),
    (error) => error instanceof AudioPreparationError && error.code === "AUDIO_DURATION_UNAVAILABLE",
  );
});

test("missing ffmpeg and ffprobe retain only safe ENOENT diagnostics", async () => {
  for (const [key, format, processor] of [
    ["FFMPEG_PATH", "webm", "ffmpeg"],
    ["FFPROBE_PATH", "wav", "ffprobe"],
  ] as const) {
    const previous = process.env[key];
    process.env[key] = `/__naqsh_missing_processor__/${processor}`;
    try {
      await assert.rejects(prepareNaqshAudio(Buffer.from("fixture"), format, 120), (error) => {
        assert.ok(error instanceof AudioPreparationError);
        assert.equal(error.diagnostics?.processor, processor);
        assert.equal(error.diagnostics?.processorFailure, "not_found");
        assert.equal(error.diagnostics?.processorErrno, "ENOENT");
        assert.ok(!JSON.stringify(error).includes("__naqsh_missing_processor__"));
        return true;
      });
    } finally {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
  }
});

test("process diagnostics distinguish termination and exit without exposing stderr or paths", () => {
  const details = audioProcessorDetails("ffmpeg", {
    code: 1, stderr: "private recording content", path: "private filename",
  });
  assert.deepEqual(details, {
    processor: "ffmpeg", processorFailure: "nonzero_exit", processorExitCode: 1, processorErrno: undefined,
  });
  assert.equal(audioProcessorDetails("ffprobe", { killed: true }).processorFailure, "terminated");
  assert.equal(audioProcessorDetails("ffmpeg", { code: "EACCES" }).processorFailure, "permission_denied");
  assert.ok(!JSON.stringify(details).includes("private"));
});
