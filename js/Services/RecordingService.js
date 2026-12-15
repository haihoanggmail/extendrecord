import { storageService } from "./StorageService.js";

export const UserCancelled = "USER_CANCELLED";

class RecordingService {
  #currRecorder = null;
  #currBuffer = [];
  #activeStreams = [];
  #previewStream = null;
  #audioCtx = null;
  #micGain = null;
  #sysGain = null;
  #micAnalyser = null;
  #sysAnalyser = null;
  #micVolume = 1;
  #sysVolume = 1;
  #micMuted = false;
  #sysMuted = false;
  #hasSystemAudio = false;
  #hasMicAudio = false;
  #totalMs = 0;
  #lastStart = null;
  #compositeTimer = null;
  #compositeCanvas = null;
  #annotationCanvas = null;
  #pipOptions = {
    corner: "bottom-right", // bottom-right | bottom-left | top-right | top-left
    size: 0.22, // fraction of canvas width
    shape: "rounded", // rounded | circle
  };
  #sessionId = null;
  #stopRequested = false;

  get isInSession() {
    return Boolean(this.#currRecorder);
  }

  get isPausing() {
    return this.#currRecorder?.state === "paused";
  }

  get hasSystemAudio() {
    return this.#hasSystemAudio;
  }

  get hasMicAudio() {
    return this.#hasMicAudio;
  }

  get previewCanvas() {
    return this.#compositeCanvas;
  }

  setAnnotationCanvas(canvas) {
    this.#annotationCanvas = canvas;
  }

  setPipOptions(opts) {
    this.#pipOptions = { ...this.#pipOptions, ...opts };
  }

  setMicVolume(val) {
    this.#micVolume = Math.max(0, Math.min(2, Number(val)));
    if (this.#micGain && this.#audioCtx) {
      const target = this.#micMuted ? 0 : this.#micVolume;
      this.#micGain.gain.setTargetAtTime(target, this.#audioCtx.currentTime, 0.02);
    }
  }

  setSysVolume(val) {
    this.#sysVolume = Math.max(0, Math.min(2, Number(val)));
    if (this.#sysGain && this.#audioCtx) {
      const target = this.#sysMuted ? 0 : this.#sysVolume;
      this.#sysGain.gain.setTargetAtTime(target, this.#audioCtx.currentTime, 0.02);
    }
  }

  setMicMuted(muted) {
    this.#micMuted = Boolean(muted);
    this.setMicVolume(this.#micVolume);
  }

  setSysMuted(muted) {
    this.#sysMuted = Boolean(muted);
    this.setSysVolume(this.#sysVolume);
  }

  getAudioLevels() {
    return {
      mic: this.#readLevel(this.#micAnalyser, this.#micMuted ? 0 : this.#micVolume),
      sys: this.#readLevel(this.#sysAnalyser, this.#sysMuted ? 0 : this.#sysVolume),
    };
  }

  #readLevel(analyser, gainMultiplier = 1) {
    if (!analyser) return 0;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const norm = (data[i] - 128) / 128;
      sum += norm * norm;
    }
    const rms = Math.sqrt(sum / data.length);
    return Math.min(1, rms * 3.2 * Math.min(1.5, gainMultiplier));
  }

  async startPreviewStream({ camera = false, mic = false, cameraId = "", micId = "", noiseSuppression = true } = {}) {
    this.stopPreviewStream();
    if (!camera && !mic) return null;

    const constraints = {
      video: camera
        ? cameraId
          ? { deviceId: { exact: cameraId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } }
        : false,
      audio: mic
        ? {
            ...(micId ? { deviceId: { exact: micId } } : {}),
            echoCancellation: noiseSuppression,
            noiseSuppression,
            autoGainControl: true,
          }
        : false,
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.#previewStream = stream;
      if (mic && stream.getAudioTracks().length > 0) {
        this.#setupPreviewAnalyser(stream);
      }
      return stream;
    } catch {
      return null;
    }
  }

  #setupPreviewAnalyser(stream) {
    try {
      if (!this.#audioCtx || this.#audioCtx.state === "closed") {
        this.#audioCtx = new AudioContext();
      }
      if (this.#audioCtx.state === "suspended") {
        this.#audioCtx.resume().catch(() => {});
      }
      const src = this.#audioCtx.createMediaStreamSource(stream);
      this.#micAnalyser = this.#audioCtx.createAnalyser();
      this.#micAnalyser.fftSize = 256;
      src.connect(this.#micAnalyser);
    } catch {
      // Ignore preview analyser failures
    }
  }

  stopPreviewStream() {
    if (this.#previewStream) {
      this.#disposeStream(this.#previewStream);
      this.#previewStream = null;
    }
    if (!this.isInSession) {
      this.#micAnalyser = null;
      this.#sysAnalyser = null;
    }
  }

  async startRecordingAsync(options, onCountdown, onTimer, onCanvasReady) {
    this.#stopRequested = false;
    this.#totalMs = 0;
    this.#lastStart = null;
    this.#currBuffer = [];
    this.#activeStreams = [];
    this.#hasSystemAudio = false;
    this.#hasMicAudio = false;

    this.stopPreviewStream();

    const {
      mode = "display", // display | user | pip
      cameraId = "",
      micId = "",
      micEnabled = false,
      sysAudioEnabled = true,
      noiseSuppression = true,
      countdown = 0,
      codec = "",
      videoBitsPerSecond = 4_000_000,
    } = options;

    let displayStream = null;
    let cameraStream = null;
    let micStream = null;

    try {
      if (mode === "display" || mode === "pip") {
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30, max: 60 } },
          audio: sysAudioEnabled
            ? {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
              }
            : false,
        });
        this.#activeStreams.push(displayStream);
      }

      if (mode === "user" || mode === "pip") {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          video: cameraId
            ? { deviceId: { exact: cameraId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        this.#activeStreams.push(cameraStream);
      }

      if (micEnabled) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: {
              ...(micId ? { deviceId: { exact: micId } } : {}),
              echoCancellation: noiseSuppression,
              noiseSuppression,
              autoGainControl: true,
            },
          });
          this.#activeStreams.push(micStream);
        } catch {
          // Proceed even if mic acquisition fails
          micStream = null;
        }
      }
    } catch {
      this.#cleanUp();
      throw new Error(UserCancelled);
    }

    // Build composited video stream (supports Screen, Camera, PiP, and live Annotations)
    const { outputStream, canvas, cleanupVideo } = await this.#buildCompositeVideoStream({
      mode,
      displayStream,
      cameraStream,
    });

    this.#compositeCanvas = canvas;
    onCanvasReady?.(canvas);

    // Build Web Audio mixer safely (no crash if displayStream has no audio track)
    const mixedAudioTrack = await this.#buildMixedAudioTrack(displayStream, micStream);
    if (mixedAudioTrack) {
      outputStream.addTrack(mixedAudioTrack);
    }

    // Determine supported mimeType
    const recorderOpts = { videoBitsPerSecond };
    if (codec && MediaRecorder.isTypeSupported(codec)) {
      recorderOpts.mimeType = codec;
    }

    let recorder;
    try {
      recorder = new MediaRecorder(outputStream, recorderOpts);
    } catch {
      recorder = new MediaRecorder(outputStream);
    }

    this.#currRecorder = recorder;
    const actualMimeType = recorder.mimeType || codec || "video/webm";

    // Create IndexedDB recovery session
    const sessionId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.#sessionId = sessionId;
    await storageService
      .startSession({
        sessionId,
        mimeType: actualMimeType,
        mode,
        startedAt: Date.now(),
      })
      .catch(() => {});

    // Stop automatically if user clicks browser's native "Stop sharing" button
    const primaryVideoTrack = (displayStream || cameraStream)?.getVideoTracks()[0];
    if (primaryVideoTrack) {
      primaryVideoTrack.addEventListener("ended", () => {
        if (this.#currRecorder && this.#currRecorder.state !== "inactive") {
          this.stop();
        }
      });
    }

    recorder.addEventListener("dataavailable", (e) => {
      if (e.data && e.data.size > 0) {
        this.#currBuffer.push(e.data);
        storageService.appendChunk(sessionId, e.data).catch(() => {});
      }
    });

    // Countdown before starting recording (user can cancel mid-countdown)
    if (countdown > 0) {
      const targetEnd = Date.now() + countdown * 1000;
      while (true) {
        if (this.#stopRequested) {
          cleanupVideo();
          this.#cleanUp();
          throw new Error(UserCancelled);
        }
        const rem = Math.max(0, targetEnd - Date.now());
        onCountdown?.(rem);
        if (rem === 0) break;
        await globalThis.sleepAsync(80);
      }
    }

    const timerInterval = onTimer
      ? setInterval(() => {
          if (this.#lastStart) {
            onTimer(this.#totalMs + (Date.now() - this.#lastStart));
          }
        }, 100)
      : null;

    const finishPromise = new Promise((resolve) => {
      recorder.addEventListener("stop", async () => {
        this.#updateTotalTime();
        const durationMs = this.#totalMs;
        if (timerInterval) clearInterval(timerInterval);
        cleanupVideo();
        const chunks = this.#currBuffer.slice();
        this.#currBuffer = [];
        this.#currRecorder = null;
        this.#cleanUp();

        // Clear crash-recovery chunks once cleanly finalized
        await storageService.clearSession(sessionId).catch(() => {});

        resolve({
          chunks,
          mimeType: actualMimeType,
          durationMs,
          hasSystemAudio: this.#hasSystemAudio,
          hasMicAudio: this.#hasMicAudio,
        });
      });
    });

    // Use 1000ms timeslice so chunks flush continuously to RAM + IndexedDB
    recorder.start(1000);
    this.#lastStart = Date.now();

    return {
      finish: finishPromise,
      hasSystemAudio: this.#hasSystemAudio,
      hasMicAudio: this.#hasMicAudio,
      mimeType: actualMimeType,
    };
  }

  async #buildCompositeVideoStream({ mode, displayStream, cameraStream }) {
    const mainStream = mode === "user" ? cameraStream : displayStream;
    const mainVideo = await this.#createReadyVideoElement(mainStream);

    let camVideo = null;
    if (mode === "pip" && cameraStream) {
      camVideo = await this.#createReadyVideoElement(cameraStream);
    }

    const width = mainVideo.videoWidth || 1280;
    const height = mainVideo.videoHeight || 720;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false });

    if (this.#annotationCanvas) {
      this.#annotationCanvas.width = width;
      this.#annotationCanvas.height = height;
    }

    const drawFrame = () => {
      if (!ctx) return;

      // Draw primary video frame (Screen or Camera)
      if (mainVideo.readyState >= 2) {
        ctx.drawImage(mainVideo, 0, 0, width, height);
      } else {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, width, height);
      }

      // Draw PiP Webcam overlay if in Screen + Webcam mode
      if (camVideo && camVideo.readyState >= 2) {
        const pipOpts = this.#pipOptions;
        const margin = Math.round(width * 0.025);
        const camAspect = (camVideo.videoWidth || 16) / (camVideo.videoHeight || 9);
        const pipW = Math.round(width * pipOpts.size);
        const pipH =
          pipOpts.shape === "circle" ? pipW : Math.round(pipW / camAspect);

        let x = width - pipW - margin;
        let y = height - pipH - margin;
        if (pipOpts.corner.includes("left")) x = margin;
        if (pipOpts.corner.includes("top")) y = margin;

        ctx.save();
        // Subtle shadow around PiP
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;

        ctx.beginPath();
        if (pipOpts.shape === "circle") {
          const r = pipW / 2;
          ctx.arc(x + r, y + r, r, 0, Math.PI * 2);
        } else {
          const r = 16;
          ctx.roundRect(x, y, pipW, pipH, r);
        }
        ctx.fillStyle = "#0f172a";
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.clip();

        // Center-crop webcam inside circle/rounded frame
        if (pipOpts.shape === "circle") {
          const srcW = camVideo.videoWidth || 640;
          const srcH = camVideo.videoHeight || 480;
          const minSide = Math.min(srcW, srcH);
          const sx = (srcW - minSide) / 2;
          const sy = (srcH - minSide) / 2;
          ctx.drawImage(camVideo, sx, sy, minSide, minSide, x, y, pipW, pipH);
        } else {
          ctx.drawImage(camVideo, x, y, pipW, pipH);
        }

        ctx.restore();

        // Crisp border around PiP
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (pipOpts.shape === "circle") {
          const r = pipW / 2;
          ctx.arc(x + r, y + r, r, 0, Math.PI * 2);
        } else {
          ctx.roundRect(x, y, pipW, pipH, 16);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Composite live annotation layer onto recorded frame
      if (this.#annotationCanvas && this.#annotationCanvas.width > 0) {
        ctx.drawImage(this.#annotationCanvas, 0, 0, width, height);
      }
    };

    // Draw initial frame synchronously so canvas stream immediately has valid pixels
    drawFrame();

    // Background-safe 30fps loop (setInterval continues even if tab loses focus)
    this.#compositeTimer = setInterval(drawFrame, 1000 / 30);

    const outputStream = canvas.captureStream(30);

    const cleanupVideo = () => {
      if (this.#compositeTimer) {
        clearInterval(this.#compositeTimer);
        this.#compositeTimer = null;
      }
      mainVideo.pause();
      mainVideo.srcObject = null;
      if (camVideo) {
        camVideo.pause();
        camVideo.srcObject = null;
      }
    };

    return { outputStream, canvas, cleanupVideo };
  }

  async #createReadyVideoElement(stream) {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;

    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      video.addEventListener("loadedmetadata", done, { once: true });
      setTimeout(done, 1500);
    });

    try {
      await video.play();
    } catch {
      // Some browsers require muted playback; already muted
    }

    // Wait briefly until decoded videoWidth is non-zero to prevent initial black frame
    const waitStart = Date.now();
    while (video.videoWidth === 0 && Date.now() - waitStart < 1500) {
      await globalThis.sleepAsync(30);
    }

    return video;
  }

  async #buildMixedAudioTrack(displayStream, micStream) {
    const sysTracks = displayStream?.getAudioTracks() || [];
    const micTracks = micStream?.getAudioTracks() || [];

    this.#hasSystemAudio = sysTracks.length > 0;
    this.#hasMicAudio = micTracks.length > 0;

    if (!this.#hasSystemAudio && !this.#hasMicAudio) {
      return null;
    }

    if (!this.#audioCtx || this.#audioCtx.state === "closed") {
      this.#audioCtx = new AudioContext();
    }
    if (this.#audioCtx.state === "suspended") {
      await this.#audioCtx.resume();
    }

    const ctx = this.#audioCtx;
    const dest = ctx.createMediaStreamDestination();

    // Keep audio track alive even when both sources are temporarily muted
    const keepaliveOsc = ctx.createOscillator();
    const keepaliveGain = ctx.createGain();
    keepaliveGain.gain.value = 0;
    keepaliveOsc.connect(keepaliveGain);
    keepaliveGain.connect(dest);
    keepaliveOsc.start();

    if (this.#hasSystemAudio) {
      const sysSrc = ctx.createMediaStreamSource(new MediaStream(sysTracks));
      this.#sysGain = ctx.createGain();
      this.#sysGain.gain.value = this.#sysMuted ? 0 : this.#sysVolume;
      this.#sysAnalyser = ctx.createAnalyser();
      this.#sysAnalyser.fftSize = 256;
      sysSrc.connect(this.#sysAnalyser);
      this.#sysAnalyser.connect(this.#sysGain);
      this.#sysGain.connect(dest);
    } else {
      this.#sysGain = null;
      this.#sysAnalyser = null;
    }

    if (this.#hasMicAudio) {
      const micSrc = ctx.createMediaStreamSource(new MediaStream(micTracks));
      this.#micGain = ctx.createGain();
      this.#micGain.gain.value = this.#micMuted ? 0 : this.#micVolume;
      this.#micAnalyser = ctx.createAnalyser();
      this.#micAnalyser.fftSize = 256;
      micSrc.connect(this.#micAnalyser);
      this.#micAnalyser.connect(this.#micGain);
      this.#micGain.connect(dest);
    } else {
      this.#micGain = null;
      this.#micAnalyser = null;
    }

    return dest.stream.getAudioTracks()[0] || null;
  }

  pause() {
    if (this.#currRecorder?.state === "recording") {
      this.#currRecorder.pause();
      this.#updateTotalTime();
    }
  }

  resume() {
    if (this.#currRecorder?.state === "paused") {
      this.#currRecorder.resume();
      this.#lastStart = Date.now();
    }
  }

  stop() {
    this.#stopRequested = true;
    if (this.#currRecorder && this.#currRecorder.state !== "inactive") {
      this.#currRecorder.stop();
    }
  }

  #updateTotalTime() {
    if (this.#lastStart) {
      this.#totalMs += Date.now() - this.#lastStart;
      this.#lastStart = null;
    }
  }

  #cleanUp() {
    for (const stream of this.#activeStreams) {
      this.#disposeStream(stream);
    }
    this.#activeStreams = [];
    this.#compositeCanvas = null;
    this.#micGain = null;
    this.#sysGain = null;
    this.#micAnalyser = null;
    this.#sysAnalyser = null;
    if (this.#audioCtx && this.#audioCtx.state !== "closed") {
      this.#audioCtx.close().catch(() => {});
      this.#audioCtx = null;
    }
  }

  #disposeStream(stream) {
    if (!stream) return;
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }

  async reqRecordingPermAsync(audio, video) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio, video });
      if (stream) {
        this.#disposeStream(stream);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async checkPermAsync() {
    try {
      const mic = await navigator.permissions.query({ name: "microphone" });
      const cam = await navigator.permissions.query({ name: "camera" });
      return {
        audio: mic.state === "granted",
        video: cam.state === "granted",
      };
    } catch {
      return { audio: false, video: false };
    }
  }

  async getDevicesAsync() {
    try {
      return await navigator.mediaDevices.enumerateDevices();
    } catch {
      return [];
    }
  }
}

export const recordings = new RecordingService();