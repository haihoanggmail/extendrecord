import "./common/common.js";
import { recordings, UserCancelled } from "./Services/RecordingService.js";
import { AnnotationService } from "./Services/AnnotationService.js";
import { storageService } from "./Services/StorageService.js";

const Codecs = [
  { mime: "video/webm;codecs=vp9,opus", label: "WebM VP9 + Opus (Khuyên dùng)" },
  { mime: "video/webm;codecs=vp8,opus", label: "WebM VP8 + Opus (Tương thích cao)" },
  { mime: "video/webm;codecs=vp9", label: "WebM VP9" },
  { mime: "video/webm;codecs=vp8", label: "WebM VP8" },
  { mime: "video/webm;codecs=h264", label: "WebM H.264" },
  { mime: "video/webm", label: "WebM (Mặc định)" },
  { mime: "video/mp4", label: "MP4" },
];

const SizeUnits = ["B", "KB", "MB", "GB", "TB"];
const THEME_STORAGE_KEY = "sr_studio_theme";

customElements.define(
  "popup-page",
  class extends HTMLElement {
    #themeSelect = this.querySelector(".theme-select");
    #recoveryBanner = this.querySelector(".recovery-banner");
    #recoveryMeta = this.querySelector(".recovery-meta");
    #btnRestoreRecovery = this.querySelector(".btn-restore-recovery");
    #btnDiscardRecovery = this.querySelector(".btn-discard-recovery");

    #stageHeading = this.querySelector(".lbl-stage-heading");
    #stageMeta = this.querySelector(".lbl-stage-meta");
    #stageVideo = this.querySelector(".stage-video");
    #stagePlayback = this.querySelector(".stage-playback");
    #stageEmpty = this.querySelector(".stage-empty");
    #stageEmptyText = this.querySelector(".lbl-stage-empty");
    #annotationCanvas = this.querySelector(".stage-annotation-canvas");
    #countdownOverlay = this.querySelector(".countdown-overlay");
    #countdownNum = this.querySelector(".countdown-number");

    #btnToggleAnnotate = this.querySelector(".btn-toggle-annotate");
    #toolBtns = this.querySelectorAll("[data-tool]");
    #colorSwatches = this.querySelectorAll(".color-swatch");
    #selStrokeWidth = this.querySelector(".sel-stroke-width");
    #btnUndoAnnotate = this.querySelector(".btn-undo-annotate");
    #btnClearAnnotate = this.querySelector(".btn-clear-annotate");

    #sourceTabs = this.querySelectorAll(".source-tab");
    #pnlCameraOptions = this.querySelector(".pnl-camera-options");
    #selCamera = this.querySelector(".sel-camera");
    #pnlPipOptions = this.querySelector(".pnl-pip-options");
    #selPipCorner = this.querySelector(".sel-pip-corner");
    #selPipShape = this.querySelector(".sel-pip-shape");

    #chkMic = this.querySelector(".chk-mic");
    #pnlMicDetails = this.querySelector(".pnl-mic-details");
    #selMic = this.querySelector(".sel-mic");
    #chkNoise = this.querySelector(".chk-noise");
    #btnMuteMic = this.querySelector(".btn-mute-mic");
    #rngMicVol = this.querySelector(".rng-mic-vol");
    #lblMicVol = this.querySelector(".lbl-mic-vol");
    #vuMicSetup = this.querySelector(".vu-mic-setup");

    #pnlSysSound = this.querySelector(".pnl-sys-sound");
    #chkSys = this.querySelector(".chk-sys");
    #btnMuteSys = this.querySelector(".btn-mute-sys");
    #rngSysVol = this.querySelector(".rng-sys-vol");
    #lblSysVol = this.querySelector(".lbl-sys-vol");

    #txtCountdown = this.querySelector(".txt-countdown");
    #selBitrate = this.querySelector(".sel-bitrate");
    #cboQuality = this.querySelector(".cbo-quality");
    #btnRecord = this.querySelector(".btn-record");
    #lblBtnRecord = this.querySelector(".lbl-btn-record");

    #lblTimer = this.querySelector(".lbl-timer");
    #lblSysAudioWarning = this.querySelector(".lbl-sys-audio-warning");
    #btnLiveMuteMic = this.querySelector(".btn-live-mute-mic");
    #rngLiveMicVol = this.querySelector(".rng-live-mic-vol");
    #lblLiveMicVol = this.querySelector(".lbl-live-mic-vol");
    #vuMicLive = this.querySelector(".vu-mic-live");

    #btnLiveMuteSys = this.querySelector(".btn-live-mute-sys");
    #rngLiveSysVol = this.querySelector(".rng-live-sys-vol");
    #lblLiveSysVol = this.querySelector(".lbl-live-sys-vol");
    #vuSysLive = this.querySelector(".vu-sys-live");

    #pnlLivePip = this.querySelector(".pnl-live-pip");
    #selLivePipCorner = this.querySelector(".sel-live-pip-corner");
    #selLivePipShape = this.querySelector(".sel-live-pip-shape");

    #btnPause = this.querySelector(".btn-pause");
    #btnResume = this.querySelector(".btn-resume");
    #btnStop = this.querySelector(".btn-stop");

    #lblResultMeta = this.querySelector(".lbl-result-meta");
    #btnSave = this.querySelector(".btn-save");
    #lblBtnSave = this.querySelector(".lbl-btn-save");
    #btnReload = this.querySelector(".btn-reload");

    #recordingsList = this.querySelector(".recordings-list");
    #lblLibraryCount = this.querySelector(".lbl-library-count");
    #lblLibraryEmpty = this.querySelector(".lbl-library-empty");

    #diagPerm = this.querySelector(".diag-perm");
    #diagPermIcon = this.#diagPerm.querySelector("i");
    #diagPermText = this.#diagPerm.querySelector(".lbl-perm-text");

    #btnOpenOffline = this.querySelector(".btn-open-offline");
    #btnOpenGuide = this.querySelector(".btn-open-guide");
    #diagOffline = this.querySelector(".diag-offline");
    #diagGuide = this.querySelector(".diag-guide");
    #lblOfflineStatus = this.querySelector(".lbl-offline-status");
    #btnCacheOffline = this.querySelector(".btn-cache-offline");
    #lblBtnCacheOffline = this.querySelector(".lbl-btn-cache-offline");
    #btnInstallPwa = this.querySelector(".btn-install-pwa");
    #lblPwaHint = this.querySelector(".lbl-pwa-hint");

    #mode = "display"; // display | user | pip
    #micMuted = false;
    #sysMuted = false;
    #micVolume = 1;
    #sysVolume = 1;
    #currResult = null;
    #currMimeType = "video/webm";
    #currDurationMs = 0;
    #playbackUrl = null;
    #vuRafId = null;
    #annotation = null;
    #pendingRecovery = null;
    #deferredInstallPrompt = null;
    #swRegistration = null;

    constructor() {
      super();
      this.#initTheme();
      this.#initAnnotation();
      this.#fillInCodecs();
      this.#setStep("1");
      this.#bindEvents();
      this.#initOfflineAndPWA();
      this.#onModeChanged();
      this.#refreshDevices();
      this.#startVuLoop();
      this.#checkRecovery();
      this.#refreshLibrary();
    }

    #initTheme() {
      const saved = localStorage.getItem(THEME_STORAGE_KEY) || "ocean-light";
      document.documentElement.setAttribute("data-theme", saved);
      if (this.#themeSelect) {
        this.#themeSelect.value = saved;
      }
    }

    #initAnnotation() {
      this.#annotationCanvas.width = 1280;
      this.#annotationCanvas.height = 720;
      this.#annotation = new AnnotationService(this.#annotationCanvas);
      this.#annotation.enabled = false;
      recordings.setAnnotationCanvas(this.#annotationCanvas);
    }

    #bindEvents() {
      this.#themeSelect?.addEventListener("change", () => {
        const val = this.#themeSelect.value;
        document.documentElement.setAttribute("data-theme", val);
        localStorage.setItem(THEME_STORAGE_KEY, val);
      });

      this.#sourceTabs.forEach((tab) => {
        tab.addEventListener("click", () => {
          this.#mode = tab.getAttribute("data-src") || "display";
          this.#sourceTabs.forEach((t) => {
            const active = t === tab;
            t.classList.toggle("active", active);
            t.setAttribute("aria-selected", String(active));
          });
          this.#onModeChanged();
        });
      });

      this.#selCamera.addEventListener("change", () => this.#updateSetupPreview());
      this.#selMic.addEventListener("change", () => this.#updateSetupPreview());
      this.#chkNoise.addEventListener("change", () => this.#updateSetupPreview());

      this.#selPipCorner.addEventListener("change", () => {
        this.#selLivePipCorner.value = this.#selPipCorner.value;
        recordings.setPipOptions({ corner: this.#selPipCorner.value });
      });
      this.#selPipShape.addEventListener("change", () => {
        this.#selLivePipShape.value = this.#selPipShape.value;
        recordings.setPipOptions({ shape: this.#selPipShape.value });
      });

      this.#selLivePipCorner.addEventListener("change", () => {
        this.#selPipCorner.value = this.#selLivePipCorner.value;
        recordings.setPipOptions({ corner: this.#selLivePipCorner.value });
      });
      this.#selLivePipShape.addEventListener("change", () => {
        this.#selPipShape.value = this.#selLivePipShape.value;
        recordings.setPipOptions({ shape: this.#selLivePipShape.value });
      });

      this.#chkMic.addEventListener("change", () => this.#handleMicToggle());

      this.#rngMicVol.addEventListener("input", () => this.#syncMicVolume(this.#rngMicVol.value));
      this.#rngLiveMicVol.addEventListener("input", () => this.#syncMicVolume(this.#rngLiveMicVol.value));
      this.#btnMuteMic.addEventListener("click", () => this.#toggleMicMute());
      this.#btnLiveMuteMic.addEventListener("click", () => this.#toggleMicMute());

      this.#rngSysVol.addEventListener("input", () => this.#syncSysVolume(this.#rngSysVol.value));
      this.#rngLiveSysVol.addEventListener("input", () => this.#syncSysVolume(this.#rngLiveSysVol.value));
      this.#btnMuteSys.addEventListener("click", () => this.#toggleSysMute());
      this.#btnLiveMuteSys.addEventListener("click", () => this.#toggleSysMute());

      // Annotation controls
      this.#btnToggleAnnotate.addEventListener("click", () => {
        const next = !this.#annotation.enabled;
        this.#annotation.enabled = next;
        this.#btnToggleAnnotate.classList.toggle("active", next);
      });

      this.#toolBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const tool = btn.getAttribute("data-tool");
          this.#annotation.setTool(tool);
          this.#toolBtns.forEach((b) => b.classList.toggle("active", b === btn));
          if (!this.#annotation.enabled) {
            this.#annotation.enabled = true;
            this.#btnToggleAnnotate.classList.add("active");
          }
        });
      });

      this.#colorSwatches.forEach((sw) => {
        sw.addEventListener("click", () => {
          const color = sw.getAttribute("data-color");
          this.#annotation.setColor(color);
          this.#colorSwatches.forEach((s) => s.classList.toggle("active", s === sw));
          if (!this.#annotation.enabled) {
            this.#annotation.enabled = true;
            this.#btnToggleAnnotate.classList.add("active");
          }
        });
      });

      this.#selStrokeWidth.addEventListener("change", () => {
        this.#annotation.setLineWidth(this.#selStrokeWidth.value);
      });
      this.#btnUndoAnnotate.addEventListener("click", () => this.#annotation.undo());
      this.#btnClearAnnotate.addEventListener("click", () => this.#annotation.clear());

      // Recording actions
      this.#btnRecord.addEventListener("click", () => this.#record());
      this.#btnPause.addEventListener("click", () => this.#pause());
      this.#btnResume.addEventListener("click", () => this.#resume());
      this.#btnStop.addEventListener("click", () => this.#stop());
      this.#btnSave.addEventListener("click", () => this.#save());
      this.#btnReload.addEventListener("click", () => this.#resetToSetup());

      // Recovery actions
      this.#btnRestoreRecovery.addEventListener("click", () => this.#restoreRecovery());
      this.#btnDiscardRecovery.addEventListener("click", () => this.#discardRecovery());

      // Offline Setup & User Guide dialogs
      this.#btnOpenOffline?.addEventListener("click", () => {
        this.#updateOfflineStatus();
        this.#diagOffline?.showModal();
      });
      this.#btnOpenGuide?.addEventListener("click", () => {
        this.#diagGuide?.showModal();
      });
      this.querySelectorAll("[data-close-dialog]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cls = btn.getAttribute("data-close-dialog");
          this.querySelector(`.${cls}`)?.close();
        });
      });
      [this.#diagOffline, this.#diagGuide].forEach((dlg) => {
        dlg?.addEventListener("click", (e) => {
          if (e.target === dlg) dlg.close();
        });
      });
      this.#btnCacheOffline?.addEventListener("click", () => this.#cacheOfflineAssets());
      this.#btnInstallPwa?.addEventListener("click", () => this.#installPWA());
    }

    #syncMicVolume(percent) {
      const val = Number(percent);
      this.#micVolume = val / 100;
      this.#rngMicVol.value = String(val);
      this.#rngLiveMicVol.value = String(val);
      this.#lblMicVol.textContent = `${val}%`;
      this.#lblLiveMicVol.textContent = `${val}%`;
      recordings.setMicVolume(this.#micVolume);
    }

    #syncSysVolume(percent) {
      const val = Number(percent);
      this.#sysVolume = val / 100;
      this.#rngSysVol.value = String(val);
      this.#rngLiveSysVol.value = String(val);
      this.#lblSysVol.textContent = `${val}%`;
      this.#lblLiveSysVol.textContent = `${val}%`;
      recordings.setSysVolume(this.#sysVolume);
    }

    #toggleMicMute() {
      this.#micMuted = !this.#micMuted;
      recordings.setMicMuted(this.#micMuted);
      [this.#btnMuteMic, this.#btnLiveMuteMic].forEach((btn) => {
        btn.classList.toggle("muted", this.#micMuted);
        btn.querySelector("i").className = this.#micMuted
          ? "fa-solid fa-microphone-slash"
          : "fa-solid fa-microphone";
      });
    }

    #toggleSysMute() {
      this.#sysMuted = !this.#sysMuted;
      recordings.setSysMuted(this.#sysMuted);
      [this.#btnMuteSys, this.#btnLiveMuteSys].forEach((btn) => {
        btn.classList.toggle("muted", this.#sysMuted);
        btn.querySelector("i").className = this.#sysMuted
          ? "fa-solid fa-volume-xmark"
          : "fa-solid fa-volume-high";
      });
    }

    #fillInCodecs() {
      const frag = new DocumentFragment();
      let supportedCount = 0;
      for (const item of Codecs) {
        if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(item.mime)) {
          const opt = document.createElement("option");
          opt.value = item.mime;
          opt.textContent = item.label;
          frag.append(opt);
          supportedCount++;
        }
      }
      if (supportedCount === 0) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = "Định dạng mặc định của trình duyệt";
        frag.append(opt);
      }
      this.#cboQuality.replaceChildren(frag);
      this.#cboQuality.selectedIndex = 0;
    }

    async #refreshDevices() {
      const devices = await recordings.getDevicesAsync();
      const cams = devices.filter((d) => d.kind === "videoinput");
      const mics = devices.filter((d) => d.kind === "audioinput");

      const fillSelect = (el, list, fallbackLabel) => {
        const prev = el.value;
        el.innerHTML = "";
        if (!list.length) {
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = fallbackLabel;
          el.append(opt);
          return;
        }
        list.forEach((d, idx) => {
          const opt = document.createElement("option");
          opt.value = d.deviceId;
          opt.textContent = d.label || `${fallbackLabel} ${idx + 1}`;
          el.append(opt);
        });
        if (prev && list.some((d) => d.deviceId === prev)) {
          el.value = prev;
        }
      };

      fillSelect(this.#selCamera, cams, "Camera mặc định");
      fillSelect(this.#selMic, mics, "Micrô mặc định");
    }

    async #onModeChanged() {
      const isCam = this.#mode === "user";
      const isPip = this.#mode === "pip";
      const needsCam = isCam || isPip;

      this.#pnlCameraOptions.classList.toggle("d-none", !needsCam);
      this.#pnlPipOptions.classList.toggle("d-none", !isPip);
      this.#pnlSysSound.classList.toggle("d-none", isCam);

      if (this.#mode === "display") {
        this.#lblBtnRecord.textContent = "Bắt đầu quay màn hình";
        this.#stageEmptyText.textContent =
          "Chọn 'Bắt đầu quay màn hình' để chọn Màn hình, Cửa sổ hoặc Tab trình duyệt. Xem trước trực tiếp sẽ hiển thị ngay khi bắt đầu.";
      } else if (isCam) {
        this.#lblBtnRecord.textContent = "Bắt đầu quay Webcam";
        this.#stageEmptyText.textContent = "Đang khởi tạo xem trước Webcam...";
      } else {
        this.#lblBtnRecord.textContent = "Quay Màn hình + Webcam";
        this.#stageEmptyText.textContent =
          "Khung hình Webcam xem trước đang hoạt động. Khi bấm quay, bạn sẽ chọn Màn hình/Tab để ghép chung với Webcam.";
      }

      if (needsCam) {
        const perm = await recordings.checkPermAsync();
        if (!perm.video) {
          const granted = await recordings.reqRecordingPermAsync(false, true);
          if (!granted) {
            await this.#showPermDialog("fa-solid fa-video-slash", "PermCamDenied".loc());
            // Fallback to screen mode cleanly
            this.#mode = "display";
            this.#sourceTabs.forEach((t) => {
              const active = t.getAttribute("data-src") === "display";
              t.classList.toggle("active", active);
              t.setAttribute("aria-selected", String(active));
            });
            this.#onModeChanged();
            return;
          }
          await this.#refreshDevices();
        }
      }

      await this.#updateSetupPreview();
    }

    async #handleMicToggle() {
      const checked = this.#chkMic.checked;
      this.#pnlMicDetails.classList.toggle("d-none", !checked);
      if (checked) {
        const perm = await recordings.checkPermAsync();
        if (!perm.audio) {
          const granted = await recordings.reqRecordingPermAsync(true, false);
          if (!granted) {
            this.#chkMic.checked = false;
            this.#pnlMicDetails.classList.add("d-none");
            await this.#showPermDialog("fa-solid fa-microphone-slash", "PermMicDenied".loc());
            return;
          }
          await this.#refreshDevices();
        }
      }
      await this.#updateSetupPreview();
    }

    async #updateSetupPreview() {
      if (recordings.isInSession) return;
      const needsCam = this.#mode === "user" || this.#mode === "pip";
      const needsMic = this.#chkMic.checked;

      if (!needsCam && !needsMic) {
        recordings.stopPreviewStream();
        this.#stageVideo.srcObject = null;
        this.#stageVideo.classList.add("d-none");
        this.#stageEmpty.classList.remove("d-none");
        this.#stageMeta.textContent = "Sẵn sàng quay ngoại tuyến";
        return;
      }

      const stream = await recordings.startPreviewStream({
        camera: needsCam,
        mic: needsMic,
        cameraId: this.#selCamera.value,
        micId: this.#selMic.value,
        noiseSuppression: this.#chkNoise.checked,
      });

      if (stream && needsCam && stream.getVideoTracks().length > 0) {
        this.#stageVideo.srcObject = stream;
        this.#stageVideo.classList.remove("d-none");
        this.#stagePlayback.classList.add("d-none");
        this.#stageEmpty.classList.add("d-none");
        this.#stageHeading.textContent = "Xem trước trực tiếp (Webcam)";
        this.#stageMeta.textContent =
          this.#mode === "pip" ? "Chế độ Màn hình + Webcam (PiP)" : "Chế độ Webcam";
      } else {
        this.#stageVideo.srcObject = null;
        this.#stageVideo.classList.add("d-none");
        this.#stageEmpty.classList.remove("d-none");
      }
    }

    #startVuLoop() {
      const tick = () => {
        const levels = recordings.getAudioLevels();
        const micPct = Math.round(levels.mic * 100);
        const sysPct = Math.round(levels.sys * 100);
        if (this.#vuMicSetup) this.#vuMicSetup.style.width = `${micPct}%`;
        if (this.#vuMicLive) this.#vuMicLive.style.width = `${micPct}%`;
        if (this.#vuSysLive) this.#vuSysLive.style.width = `${sysPct}%`;
        this.#vuRafId = requestAnimationFrame(tick);
      };
      this.#vuRafId = requestAnimationFrame(tick);
    }

    #setStep(step) {
      this.querySelectorAll("[data-step]").forEach((el) => {
        el.classList.toggle("d-none", el.getAttribute("data-step") !== step);
      });
    }

    async #record() {
      try {
        this.#releasePlaybackUrl();
        this.#stagePlayback.classList.add("d-none");
        this.#stagePlayback.src = "";
        this.#lblSysAudioWarning.classList.add("d-none");

        const countdown = Math.max(0, Number(this.#txtCountdown.value) || 0);
        const bitrate = Number(this.#selBitrate.value) || 5_000_000;
        const sysAudioEnabled = this.#mode !== "user" && this.#chkSys.checked;

        recordings.setPipOptions({
          corner: this.#selPipCorner.value,
          shape: this.#selPipShape.value,
        });
        recordings.setMicVolume(this.#micVolume);
        recordings.setSysVolume(this.#sysVolume);
        recordings.setMicMuted(this.#micMuted);
        recordings.setSysMuted(this.#sysMuted);

        this.#setStep("2");
        this.#pnlLivePip.classList.toggle("d-none", this.#mode !== "pip");
        this.#lblTimer.textContent = "00:00:00";
        this.#showRecordButtons(true, false);

        const session = await recordings.startRecordingAsync(
          {
            mode: this.#mode,
            cameraId: this.#selCamera.value,
            micId: this.#selMic.value,
            micEnabled: this.#chkMic.checked,
            sysAudioEnabled,
            noiseSuppression: this.#chkNoise.checked,
            countdown,
            codec: this.#cboQuality.value,
            videoBitsPerSecond: bitrate,
          },
          (remMs) => {
            const sec = Math.ceil(remMs / 1000);
            if (sec > 0) {
              this.#countdownOverlay.classList.remove("d-none");
              this.#countdownNum.textContent = String(sec);
            } else {
              this.#countdownOverlay.classList.add("d-none");
            }
          },
          (elapsedMs) => {
            this.#lblTimer.textContent = this.#formatTime(elapsedMs);
            this.#stageMeta.textContent = `Đang quay · ${this.#formatTime(elapsedMs)}`;
          },
          (compositeCanvas) => {
            // Show WYSIWYG composite stream in live preview stage
            this.#stageEmpty.classList.add("d-none");
            this.#stageVideo.classList.remove("d-none");
            this.#stageVideo.srcObject = compositeCanvas.captureStream(30);
            this.#stageHeading.textContent = "Đang ghi hình trực tiếp";
            // Keep annotation pointer overlay active without double-drawing translucent highlighter
            this.#annotationCanvas.style.opacity = "0.01";
          }
        );

        this.#countdownOverlay.classList.add("d-none");
        this.#showRecordButtons(true, false);

        // Warn user immediately if they wanted system audio but browser picker didn't share any audio track
        if (sysAudioEnabled && !session.hasSystemAudio) {
          this.#lblSysAudioWarning.classList.remove("d-none");
        }

        const result = await session.finish;
        this.#annotationCanvas.style.opacity = "1";
        this.#annotation.enabled = false;
        this.#btnToggleAnnotate.classList.remove("active");

        if (!result?.chunks?.length) {
          throw new Error("EMPTY");
        }

        const blob = new Blob(result.chunks, { type: result.mimeType });
        await this.#presentCompletedRecording(blob, result.mimeType, result.durationMs, true);
      } catch (err) {
        this.#countdownOverlay.classList.add("d-none");
        this.#annotationCanvas.style.opacity = "1";
        this.#setStep("1");
        if (err?.message !== UserCancelled) {
          this.#stageMeta.textContent = "Không thể bắt đầu quay — vui lòng thử lại";
        }
        await this.#updateSetupPreview();
      }
    }

    async #presentCompletedRecording(blob, mimeType, durationMs = 0, saveToLibrary = true) {
      this.#currResult = blob;
      this.#currMimeType = mimeType || blob.type || "video/webm";
      this.#currDurationMs = durationMs;

      if (saveToLibrary) {
        const record = {
          id: `vid_${Date.now()}`,
          title: `Bản ghi ${new Date().toLocaleString("vi-VN")}`,
          blob,
          mimeType: this.#currMimeType,
          size: blob.size,
          durationMs,
          createdAt: Date.now(),
        };
        await storageService.saveRecording(record).catch(() => {});
        await this.#refreshLibrary();
      }

      this.#releasePlaybackUrl();
      this.#playbackUrl = URL.createObjectURL(blob);

      this.#stageVideo.srcObject = null;
      this.#stageVideo.classList.add("d-none");
      this.#stageEmpty.classList.add("d-none");
      this.#stagePlayback.src = this.#playbackUrl;
      this.#stagePlayback.classList.remove("d-none");

      const sizeText = this.#formatSize(blob.size);
      const timeText = durationMs ? this.#formatTime(durationMs) : "Đã khôi phục";
      this.#stageHeading.textContent = "Xem lại bản ghi";
      this.#stageMeta.textContent = `${timeText} · ${sizeText}`;
      this.#lblResultMeta.textContent = `${timeText} · ${sizeText}`;
      this.#lblBtnSave.textContent = `Tải video xuống (${sizeText})`;

      this.#setStep("3");
    }

    #pause() {
      recordings.pause();
      this.#showRecordButtons(true, true);
    }

    #resume() {
      recordings.resume();
      this.#showRecordButtons(true, false);
    }

    #stop() {
      recordings.stop();
    }

    #showRecordButtons(inSession, pausing) {
      this.#btnStop.classList.toggle("d-none", !inSession);
      this.#btnPause.classList.toggle("d-none", !inSession || pausing);
      this.#btnResume.classList.toggle("d-none", !inSession || !pausing);
    }

    #save() {
      if (!this.#currResult) return;
      this.#downloadVideoBlob(this.#currResult, this.#currMimeType);
    }

    #downloadVideoBlob(blob, mimeType) {
      const ext = (mimeType || blob.type || "").includes("mp4") ? "mp4" : "webm";
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
        now.getHours()
      )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      globalThis.downloadBlob(blob, `recording-${stamp}.${ext}`);
    }

    async #resetToSetup() {
      this.#releasePlaybackUrl();
      this.#stagePlayback.src = "";
      this.#stagePlayback.classList.add("d-none");
      this.#currResult = null;
      this.#annotation.clear();
      this.#setStep("1");
      this.#stageHeading.textContent = "Xem trước trực tiếp";
      await this.#updateSetupPreview();
    }

    #releasePlaybackUrl() {
      if (this.#playbackUrl) {
        URL.revokeObjectURL(this.#playbackUrl);
        this.#playbackUrl = null;
      }
    }

    async #checkRecovery() {
      const sessions = await storageService.getRecoverableSessions().catch(() => []);
      if (sessions.length > 0) {
        this.#pendingRecovery = sessions[0];
        const dateStr = new Date(this.#pendingRecovery.startedAt).toLocaleString("vi-VN");
        this.#recoveryMeta.textContent = `${dateStr} · ${this.#formatSize(
          this.#pendingRecovery.totalSize
        )} (${this.#pendingRecovery.chunkCount} phân đoạn)`;
        this.#recoveryBanner.classList.remove("d-none");
      }
    }

    async #restoreRecovery() {
      if (!this.#pendingRecovery) return;
      const sessionId = this.#pendingRecovery.sessionId;
      const recovered = await storageService.recoverSessionAsBlob(sessionId).catch(() => null);
      await storageService.clearSession(sessionId).catch(() => {});
      this.#pendingRecovery = null;
      this.#recoveryBanner.classList.add("d-none");
      if (recovered?.blob) {
        await this.#presentCompletedRecording(
          recovered.blob,
          recovered.session?.mimeType || "video/webm",
          0,
          true
        );
      }
    }

    async #discardRecovery() {
      if (this.#pendingRecovery) {
        await storageService.clearSession(this.#pendingRecovery.sessionId).catch(() => {});
      }
      this.#pendingRecovery = null;
      this.#recoveryBanner.classList.add("d-none");
    }

    async #refreshLibrary() {
      const items = await storageService.listRecordings().catch(() => []);
      this.#lblLibraryCount.textContent = `${items.length} bản ghi`;
      this.#lblLibraryEmpty.classList.toggle("d-none", items.length > 0);
      this.#recordingsList.innerHTML = "";

      for (const item of items) {
        const card = document.createElement("div");
        card.className = "recording-item";

        const info = document.createElement("div");
        const title = document.createElement("p");
        title.className = "recording-item-title";
        title.textContent = item.title || "Bản ghi video";

        const meta = document.createElement("div");
        meta.className = "recording-item-meta tabular-nums";
        const dur = item.durationMs ? `${this.#formatTime(item.durationMs)} · ` : "";
        meta.textContent = `${dur}${this.#formatSize(item.size || item.blob?.size || 0)}`;
        info.append(title, meta);

        const actions = document.createElement("div");
        actions.className = "recording-item-actions";

        const btnPlay = document.createElement("button");
        btnPlay.type = "button";
        btnPlay.className = "btn-secondary-app";
        btnPlay.style.padding = "0.4rem 0.7rem";
        btnPlay.innerHTML = `<i class="fa-solid fa-play" aria-hidden="true"></i><span>Xem lại</span>`;
        btnPlay.addEventListener("click", () => {
          if (recordings.isInSession) return;
          this.#presentCompletedRecording(item.blob, item.mimeType, item.durationMs, false);
          window.scrollTo({ top: 0, behavior: "smooth" });
        });

        const btnDl = document.createElement("button");
        btnDl.type = "button";
        btnDl.className = "btn-secondary-app";
        btnDl.style.padding = "0.4rem 0.7rem";
        btnDl.innerHTML = `<i class="fa-solid fa-download" aria-hidden="true"></i><span>Tải</span>`;
        btnDl.addEventListener("click", () => {
          this.#downloadVideoBlob(item.blob, item.mimeType);
        });

        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "btn-secondary-app";
        btnDel.style.padding = "0.4rem 0.65rem";
        btnDel.title = "Xóa bản ghi";
        btnDel.innerHTML = `<i class="fa-solid fa-trash-can" aria-hidden="true"></i>`;
        btnDel.addEventListener("click", async () => {
          await storageService.deleteRecording(item.id).catch(() => {});
          await this.#refreshLibrary();
        });

        actions.append(btnPlay, btnDl, btnDel);
        card.append(info, actions);
        this.#recordingsList.append(card);
      }
    }

    #initOfflineAndPWA() {
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true;

      if (!isStandalone) {
        window.addEventListener("beforeinstallprompt", (e) => {
          e.preventDefault();
          this.#deferredInstallPrompt = e;
          this.#btnInstallPwa?.classList.remove("d-none");
        });
      }

      window.addEventListener("appinstalled", () => {
        this.#deferredInstallPrompt = null;
        this.#btnInstallPwa?.classList.add("d-none");
        this.#updateOfflineStatus();
      });

      if ("serviceWorker" in navigator) {
        navigator.serviceWorker
          .register("/sw.js")
          .then((reg) => {
            this.#swRegistration = reg;
            this.#updateOfflineStatus();
          })
          .catch(() => {
            this.#updateOfflineStatus();
          });
      }
    }

    async #updateOfflineStatus() {
      if (!this.#lblOfflineStatus) return;
      if (!("caches" in window)) {
        this.#lblOfflineStatus.textContent =
          "Trình duyệt hiện tại không hỗ trợ Cache API để lưu bộ nhớ ngoại tuyến.";
        return;
      }
      try {
        const cache = await caches.open("screen-recorder-offline-v1");
        const keys = await cache.keys();
        if (keys.length > 0) {
          this.#lblOfflineStatus.innerHTML = `<i class="fa-solid fa-circle-check" style="color:var(--app-success);" aria-hidden="true"></i> Đã lưu <b>${keys.length} tệp thư viện</b> trong bộ nhớ máy — sẵn sàng quay video không cần Internet.`;
        } else {
          this.#lblOfflineStatus.textContent =
            "Chưa tải bộ thư viện về máy. Hãy bấm 'Tải thư viện Offline ngay' để dùng khi mất mạng.";
        }
      } catch {
        this.#lblOfflineStatus.textContent =
          "Bấm 'Tải thư viện Offline ngay' để tải các tệp cần thiết về bộ nhớ trình duyệt.";
      }
    }

    async #cacheOfflineAssets() {
      if (!this.#btnCacheOffline) return;
      this.#btnCacheOffline.disabled = true;
      this.#lblBtnCacheOffline.textContent = "Đang tải thư viện...";

      try {
        let count = 0;
        let total = 0;
        const worker =
          navigator.serviceWorker?.controller || this.#swRegistration?.active;

        if (worker) {
          const result = await new Promise((resolve) => {
            const channel = new MessageChannel();
            channel.port1.onmessage = (ev) => resolve(ev.data);
            worker.postMessage({ type: "PRECACHE_ALL" }, [channel.port2]);
            setTimeout(() => resolve(null), 8000);
          });
          if (result?.ok) {
            count = result.cachedCount;
            total = result.total;
          }
        }

        if (count === 0 && "caches" in window) {
          const fallbackAssets = [
            "/",
            "/pages/popup/popup.html",
            "/pages/popup/popup.css",
            "/css/common.css",
            "/js/PopupPage.js",
            "/js/Services/RecordingService.js",
            "/js/Services/AnnotationService.js",
            "/js/Services/StorageService.js",
            "/js/common/common.js",
            "/js/common/chrome-shim.js",
            "/js/common/link.js",
            "/js/FillLinks.js",
            "/libs/materialweb.min.js",
            "/libs/fontawesome/css/all.min.css",
            "/libs/fontawesome/webfonts/fa-solid-900.woff2",
            "/libs/fontawesome/webfonts/fa-regular-400.woff2",
            "/libs/fontawesome/webfonts/fa-brands-400.woff2",
            "/img/logo.svg",
            "/icons/icon-192.png",
            "/icons/icon-512.png",
            "/manifest.webmanifest",
            "/_locales/vi/messages.json",
          ];
          const cache = await caches.open("screen-recorder-offline-v1");
          total = fallbackAssets.length;
          for (const url of fallbackAssets) {
            try {
              const res = await fetch(url, { cache: "reload" });
              if (res.ok) {
                await cache.put(url, res);
                count++;
              }
            } catch {
              // Skip failed item
            }
          }
        }

        this.#lblBtnCacheOffline.textContent = "Tải lại thư viện Offline";
        this.#lblOfflineStatus.innerHTML = `<i class="fa-solid fa-circle-check" style="color:var(--app-success);" aria-hidden="true"></i> Hoàn tất! Đã tải <b>${count}/${total || count} tệp thư viện</b> về máy. Bạn có thể tắt mạng và sử dụng bình thường.`;
      } catch {
        this.#lblBtnCacheOffline.textContent = "Thử tải lại";
        this.#lblOfflineStatus.textContent =
          "Không thể lưu bộ nhớ đệm trong môi trường hiện tại.";
      } finally {
        this.#btnCacheOffline.disabled = false;
      }
    }

    async #installPWA() {
      if (!this.#deferredInstallPrompt) return;
      await this.#deferredInstallPrompt.prompt();
      const { outcome } = await this.#deferredInstallPrompt.userChoice;
      if (outcome === "accepted") {
        this.#deferredInstallPrompt = null;
        this.#btnInstallPwa?.classList.add("d-none");
      }
    }

    async #showPermDialog(iconClass, message) {
      this.#diagPermIcon.className = iconClass;
      this.#diagPermText.textContent = message;
      return new Promise((resolve) => {
        this.#diagPerm.addEventListener(
          "closed",
          () => resolve(this.#diagPerm.returnValue === "grant"),
          { once: true }
        );
        this.#diagPerm.show();
      });
    }

    #formatSize(bytes) {
      let idx = 0;
      let val = Number(bytes) || 0;
      while (val > 1024 && idx < SizeUnits.length - 1) {
        val /= 1024;
        idx++;
      }
      return `${val.toFixed(2)} ${SizeUnits[idx]}`;
    }

    #formatTime(ms) {
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      return `${this.padding(h)}:${this.padding(m)}:${this.padding(s)}`;
    }

    padding(n) {
      return n.toString().padStart(2, "0");
    }
  }
);

document.loc();