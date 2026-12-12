import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { VideoProject } from '../types/video';
import { renderSyncedAudioBuffer } from './audioSync';
import { getCanvasDimensions, prepareSceneVisuals, renderVideoFrame } from './canvasRenderer';

export interface ExportResult {
  blob: Blob;
  filename: string;
  format: 'mp4' | 'webm';
}

function float32ToPlanarAudioData(
  buffer: AudioBuffer,
  sampleOffset: number,
  frameCount: number,
  timestampUs: number,
): AudioData {
  const channels = Math.min(2, buffer.numberOfChannels);
  const planar = new Float32Array(frameCount * channels);
  for (let ch = 0; ch < channels; ch++) {
    const src = buffer.getChannelData(ch);
    const dstOffset = ch * frameCount;
    for (let i = 0; i < frameCount; i++) {
      planar[dstOffset + i] = src[sampleOffset + i] ?? 0;
    }
  }
  return new AudioData({
    format: 'f32-planar',
    sampleRate: buffer.sampleRate,
    numberOfFrames: frameCount,
    numberOfChannels: channels,
    timestamp: timestampUs,
    data: planar,
  });
}

async function pickSupportedVideoCodec(width: number, height: number): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') {
    return null;
  }
  const candidates = ['avc1.420028', 'avc1.4d0028', 'avc1.42001f'];
  try {
    const aSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: 44100,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
    if (!aSupport.supported) return null;

    for (const codec of candidates) {
      const vSupport = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: 3_500_000,
        framerate: 30,
      });
      if (vSupport.supported) return codec;
    }
    return null;
  } catch {
    return null;
  }
}

export async function exportProjectVideo(
  project: VideoProject,
  onProgress: (percent: number, stage: string) => void,
): Promise<ExportResult> {
  const { width, height } = getCanvasDimensions(project.aspectRatio);
  const fps = 30;
  const totalDuration = Math.max(1, project.totalDuration);

  onProgress(5, 'Mixing synced voiceover audio...');
  const mixedAudio = await renderSyncedAudioBuffer(project.scenes, project.ambientScore, totalDuration);

  onProgress(12, 'Preparing scene graphics...');
  const mediaMap = await prepareSceneVisuals(project.scenes, project.aspectRatio);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for video export.');
  }

  const safeSlug =
    project.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'frameline-video';

  // Fast offscreen MP4 rendering via WebCodecs + mp4-muxer
  const supportedCodec = await pickSupportedVideoCodec(width, height);
  if (supportedCodec) {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      audio: {
        codec: 'aac',
        numberOfChannels: 2,
        sampleRate: mixedAudio.sampleRate,
      },
      fastStart: 'in-memory',
    });

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => console.error('VideoEncoder error:', err),
    });

    videoEncoder.configure({
      codec: supportedCodec,
      width,
      height,
      bitrate: 3_500_000,
      framerate: fps,
    });

    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => console.error('AudioEncoder error:', err),
    });

    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate: mixedAudio.sampleRate,
      numberOfChannels: 2,
      bitrate: 128_000,
    });

    // Encode audio in 1024-sample chunks
    onProgress(18, 'Encoding synced audio track...');
    const chunkSamples = 1024;
    for (let offset = 0; offset < mixedAudio.length; offset += chunkSamples) {
      const count = Math.min(chunkSamples, mixedAudio.length - offset);
      const timestampUs = Math.round((offset / mixedAudio.sampleRate) * 1_000_000);
      const audioData = float32ToPlanarAudioData(mixedAudio, offset, count, timestampUs);
      audioEncoder.encode(audioData);
      audioData.close();
    }

    // Encode video frames faster than real-time
    const totalFrames = Math.ceil(totalDuration * fps);
    for (let f = 0; f < totalFrames; f++) {
      const timeSec = f / fps;
      renderVideoFrame(ctx, width, height, timeSec, project, mediaMap);

      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((f / fps) * 1_000_000),
        duration: Math.round((1 / fps) * 1_000_000),
      });
      videoEncoder.encode(frame, { keyFrame: f % 60 === 0 });
      frame.close();

      if (f % 15 === 0) {
        while (videoEncoder.encodeQueueSize > 12) {
          await new Promise((r) => setTimeout(r, 8));
        }
        const pct = 20 + Math.round((f / totalFrames) * 75);
        onProgress(pct, `Rendering MP4 frames (${Math.round((f / totalFrames) * 100)}%)...`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress(97, 'Finalizing MP4 file...');
    await videoEncoder.flush();
    await audioEncoder.flush();
    videoEncoder.close();
    audioEncoder.close();
    muxer.finalize();

    onProgress(100, 'Ready');
    return {
      blob: new Blob([target.buffer], { type: 'video/mp4' }),
      filename: `${safeSlug}.mp4`,
      format: 'mp4',
    };
  }

  // Fallback: Real-time MediaRecorder (WebM) when WebCodecs H.264/AAC is unavailable
  onProgress(20, 'Recording video stream...');
  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  const src = audioCtx.createBufferSource();
  src.buffer = mixedAudio;
  src.connect(dest);

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 3_500_000,
  });

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    const startPerf = performance.now();

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => {
      cancelAnimationFrame(rafId);
      audioCtx.close().catch(() => {});
      reject(new Error('Browser video recording failed.'));
    };
    recorder.onstop = () => {
      cancelAnimationFrame(rafId);
      audioCtx.close().catch(() => {});
      onProgress(100, 'Ready');
      resolve({
        blob: new Blob(chunks, { type: mimeType }),
        filename: `${safeSlug}.webm`,
        format: 'webm',
      });
    };

    recorder.start(250);
    src.start(0);

    const tick = () => {
      const elapsed = (performance.now() - startPerf) / 1000;
      renderVideoFrame(ctx, width, height, Math.min(elapsed, totalDuration), project, mediaMap);
      const pct = 20 + Math.min(78, Math.round((elapsed / totalDuration) * 78));
      onProgress(pct, `Recording video (${Math.min(Math.round(elapsed), Math.round(totalDuration))}s / ${Math.round(totalDuration)}s)...`);

      if (elapsed >= totalDuration) {
        recorder.stop();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
