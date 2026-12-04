const $ = id => document.getElementById(id);

const video = $("video");
const input = $("videoInput");
const canvas = document.createElement("canvas");
const ctx = canvas.getContext("2d", {
  willReadFrequently: true
});
const sampleCanvas = document.createElement("canvas");
const sampleContext = sampleCanvas.getContext("2d", {
  willReadFrequently: true
});
const quantizeCanvas = document.createElement("canvas");
const quantizeContext = quantizeCanvas.getContext("2d", {
  willReadFrequently: true
});

const ASCII_CHARS =
  " .'`^\",:;Il!i~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";

let videoURL = null;
let outputURL = null;
let cancelRequested = false;
let previewTimer = null;
let videoReady = false;
let isConverting = false;

function setStatus(message) {
  $("status").textContent = message;
}

function getRecorderMimeType(format) {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
  const candidates =
    format === "mp4"
      ? ["video/mp4;codecs=avc1.42E01E", "video/mp4"]
      : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

  return candidates.find(type => MediaRecorder.isTypeSupported(type)) || "";
}

function updateFormatSupport() {
  const canRecord = Boolean(
    window.MediaRecorder && HTMLCanvasElement.prototype.captureStream
  );
  const mp4Available = canRecord && Boolean(getRecorderMimeType("mp4"));
  const webmAvailable = canRecord && Boolean(getRecorderMimeType("webm"));

  $("format").querySelector('[value="webm"]').disabled = !webmAvailable;
  $("format").querySelector('[value="mp4"]').disabled = !mp4Available;

  if (!webmAvailable && !mp4Available) {
    $("formatHelp").textContent = "This browser supports GIF export only.";
  } else if (!mp4Available) {
    $("formatHelp").textContent =
      "Video export uses your browser's built-in encoder; MP4 is unavailable here.";
  } else if (!webmAvailable) {
    $("formatHelp").textContent =
      "Video export uses your browser's built-in encoder; WebM is unavailable here.";
  } else {
    $("formatHelp").textContent =
      "MP4 and WebM availability depends on your browser's built-in encoders.";
  }

  updateConvertLabel();
}

function updateConvertLabel() {
  const format = $("format").value;
  const label = format === "gif" ? "GIF" : format.toUpperCase();
  $("convert").textContent = `Generate ${label}`;
  $("download").textContent = `Download ${label}`;
  $("download").download = `ascii.${format}`;
  $("convert").disabled = !videoReady || $("format").selectedOptions[0].disabled;
}

function resetOutputPreview() {
  if (outputURL) {
    URL.revokeObjectURL(outputURL);
    outputURL = null;
  }

  $("gifPreview").replaceChildren();

  const placeholder = document.createElement("span");
  placeholder.className = "muted";
  placeholder.textContent = "Your generated animation will appear here.";
  $("gifPreview").appendChild(placeholder);

  $("download").removeAttribute("href");
  $("download").classList.add("hidden");
  $("progress").value = 0;
}

function updateLabels() {
  $("widthValue").textContent = $("width").value;
  $("fontValue").textContent = $("fontSize").value;
  $("fpsValue").textContent = $("fps").value;
  $("contrastValue").textContent =
    `${(Number($("contrast").value) / 100).toFixed(1)}×`;
}

["width", "fontSize", "fps", "contrast"].forEach(id => {
  $(id).addEventListener("input", updateLabels);
});

["width", "fontSize", "colored", "invert", "asciiSet", "contrast", "background"].forEach(id => {
  $(id).addEventListener(
    id === "width" || id === "fontSize" || id === "contrast" || id === "asciiSet"
      ? "input"
      : "change",
    renderPreview
  );
});

updateFormatSupport();

function loadVideo(file) {
  if (isConverting) {
    setStatus("Wait for the current export to finish or cancel it first.");
    return;
  }

  if (!file || !file.type.startsWith("video/")) {
    setStatus("Please select a supported video file.");
    return;
  }

  videoReady = false;
  updateConvertLabel();
  resetOutputPreview();
  if (videoURL) URL.revokeObjectURL(videoURL);

  videoURL = URL.createObjectURL(file);
  video.src = videoURL;

  $("fileTitle").textContent = file.name;

  video.onloadedmetadata = () => {
    videoReady = true;
    updateConvertLabel();

    setStatus(
      `Video: ${video.videoWidth} × ${video.videoHeight} · ` +
        `${video.duration.toFixed(2)} seconds`
    );

    renderPreview();
  };

  video.onerror = () => {
    setStatus("Unable to decode this video in your browser.");
  };

  video.load();
}

input.addEventListener("change", () => {
  loadVideo(input.files[0]);
});

const dropzone = $("dropzone");

dropzone.addEventListener("dragover", event => {
  event.preventDefault();
  dropzone.classList.add("dragging");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragging");
});

dropzone.addEventListener("drop", event => {
  event.preventDefault();
  dropzone.classList.remove("dragging");
  loadVideo(event.dataTransfer.files[0]);
});

function getDimensions() {
  const originalWidth = video.videoWidth;
  const originalHeight = video.videoHeight;
  const width = Number($("width").value);
  const fontSize = Number($("fontSize").value);

  ctx.font = `${fontSize}px monospace`;
  const charWidth = ctx.measureText("M").width;
  const charHeight = fontSize * 1.2;

  const height = Math.max(
    1,
    Math.round(
      (width * originalHeight * charWidth) / (originalWidth * charHeight)
    )
  );

  return {
    width,
    height,
    charWidth,
    charHeight
  };
}

function renderASCII(source) {
  const { width, height, charWidth, charHeight } = getDimensions();

  const fontSize = Number($("fontSize").value);
  const colored = $("colored").checked;
  const invert = $("invert").checked;
  const contrast = Number($("contrast").value) / 100;
  const background = $("background").value;

  const customChars = $("asciiSet").value;
  const charsToUse = [...customChars].length
    ? [...customChars]
    : [...ASCII_CHARS];

  sampleCanvas.width = width;
  sampleCanvas.height = height;
  sampleContext.drawImage(source, 0, 0, width, height);
  const pixels = sampleContext.getImageData(0, 0, width, height).data;

  const outputWidth = Math.ceil(width * charWidth);
  const outputHeight = Math.ceil(height * charHeight);

  canvas.width = outputWidth;
  canvas.height = outputHeight;

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, outputWidth, outputHeight);

  ctx.font = `${fontSize}px monospace`;
  ctx.textBaseline = "top";

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;

      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];

      let brightness =
        (0.2126 * r + 0.7152 * g + 0.0722 * b - 128) * contrast + 128;
      brightness = Math.max(0, Math.min(255, brightness));

      if (invert) brightness = 255 - brightness;

      const index = Math.min(
        charsToUse.length - 1,
        Math.floor((brightness / 256) * charsToUse.length)
      );

      const char = charsToUse[index];

      ctx.fillStyle = colored
        ? `rgb(${r},${g},${b})`
        : `rgb(${brightness | 0},${brightness | 0},${brightness | 0})`;

      ctx.fillText(char, x * charWidth, y * charHeight);
    }
  }

  return canvas;
}

function renderPreview() {
  if (isConverting || !video.videoWidth || video.readyState < 2) return;

  clearTimeout(previewTimer);

  previewTimer = setTimeout(() => {
    try {
      renderASCII(video);
    } catch (error) {
      console.error(error);
    }
  }, 80);
}

video.addEventListener("seeked", renderPreview);
video.addEventListener("loadeddata", renderPreview);

/*
  Minimal GIF89a encoder.

  Uses a 3-3-2 RGB palette and LZW compression.
  Each frame is independently encoded.
*/

function encodeGIF(frames, width, height, delay) {
  const bytes = [];

  const push = (...values) => bytes.push(...values);

  const u16 = value => {
    push(value & 255, (value >> 8) & 255);
  };

  const text = value => {
    for (const char of value) push(char.charCodeAt(0));
  };

  text("GIF89a");
  u16(width);
  u16(height);

  // Global color table: 256 RGB colors.
  push(0xf7, 0, 0);

  for (let i = 0; i < 256; i++) {
    const r = (((i >> 5) & 7) * 255) / 7;
    const g = (((i >> 2) & 7) * 255) / 7;
    const b = ((i & 3) * 255) / 3;

    push(r | 0, g | 0, b | 0);
  }

  // Infinite looping.
  push(0x21, 0xff, 0x0b);
  text("NETSCAPE2.0");
  push(3, 1, 0, 0, 0);

  for (const frame of frames) {
    // Graphic control extension.
    push(0x21, 0xf9, 4, 0);

    u16(Math.max(2, Math.round(delay / 10)));

    push(0, 0);

    // Image descriptor.
    push(0x2c);
    u16(0);
    u16(0);
    u16(width);
    u16(height);
    push(0);

    // Minimum LZW code size.
    push(8);

    const pixels = frame;
    const minCodeSize = 8;
    const clearCode = 1 << minCodeSize;
    const endCode = clearCode + 1;

    let codeSize = minCodeSize + 1;
    let nextCode = endCode + 1;

    let dictionary = new Map();

    function resetDictionary() {
      dictionary = new Map();

      for (let i = 0; i < clearCode; i++) {
        dictionary.set(String(i), i);
      }

      codeSize = minCodeSize + 1;
      nextCode = endCode + 1;
    }

    const compressed = [];

    let bitBuffer = 0;
    let bitCount = 0;

    function writeCode(code) {
      bitBuffer |= code << bitCount;
      bitCount += codeSize;

      while (bitCount >= 8) {
        compressed.push(bitBuffer & 255);
        bitBuffer >>>= 8;
        bitCount -= 8;
      }
    }

    resetDictionary();
    writeCode(clearCode);

    let prefix = String(pixels[0]);

    for (let i = 1; i < pixels.length; i++) {
      const symbol = String(pixels[i]);
      const combined = prefix + "," + symbol;

      if (dictionary.has(combined)) {
        prefix = combined;
        continue;
      }

      writeCode(dictionary.get(prefix));

      if (nextCode < 4096) {
        dictionary.set(combined, nextCode++);

        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        writeCode(clearCode);
        resetDictionary();
      }

      prefix = symbol;
    }

    writeCode(dictionary.get(prefix));
    writeCode(endCode);

    if (bitCount > 0) {
      compressed.push(bitBuffer & 255);
    }

    // GIF data sub-blocks are at most 255 bytes.
    for (let i = 0; i < compressed.length; i += 255) {
      const block = compressed.slice(i, i + 255);

      push(block.length);
      push(...block);
    }

    push(0);
  }

  push(0x3b);

  return new Uint8Array(bytes);
}

function quantizeFrame(source, width, height) {
  quantizeCanvas.width = width;
  quantizeCanvas.height = height;
  quantizeContext.drawImage(source, 0, 0, width, height);
  const rgba = quantizeContext.getImageData(0, 0, width, height).data;

  const indices = new Uint8Array(width * height);

  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    indices[p] =
      ((rgba[i] >> 5) << 5) | ((rgba[i + 1] >> 5) << 2) | (rgba[i + 2] >> 6);
  }

  return indices;
}

function seekTo(time) {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(new Error("Unable to seek video."));
    };

    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };

    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);

    video.currentTime = time;
  });
}

$("format").addEventListener("change", updateConvertLabel);

async function recordVideo(format, fps, frameCount) {
  const mimeType = getRecorderMimeType(format);
  if (!mimeType) {
    throw new Error(`${format.toUpperCase()} recording is not supported by this browser.`);
  }

  renderASCII(video);
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: format === "mp4" ? 4_000_000 : 6_000_000
  });
  const chunks = [];
  const recording = new Promise((resolve, reject) => {
    recorder.addEventListener("dataavailable", event => {
      if (event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener("error", event => {
      reject(event.error || new Error("Video recording failed."));
    });
    recorder.addEventListener("stop", () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || mimeType }));
    });
  });

  try {
    recorder.start();
    for (let i = 0; i < frameCount; i++) {
      if (cancelRequested) break;

      const frameStarted = performance.now();
      const time = Math.min(i / fps, Math.max(0, video.duration - 0.001));
      await seekTo(time);
      renderASCII(video);

      $("progress").value = ((i + 1) / frameCount) * 100;
      setStatus(`Rendering frame ${i + 1} / ${frameCount}`);
      const remainingFrameTime = 1000 / fps - (performance.now() - frameStarted);
      if (remainingFrameTime > 0) {
        await new Promise(resolve => setTimeout(resolve, remainingFrameTime));
      }
    }

    if (recorder.state === "recording") recorder.stop();
    return await recording;
  } catch (error) {
    if (recorder.state === "recording") recorder.stop();
    throw error;
  } finally {
    stream.getTracks().forEach(track => track.stop());
  }
}

$("cancel").addEventListener("click", () => {
  cancelRequested = true;
  setStatus("Cancelling...");
});

$("convert").addEventListener("click", async () => {
  if (!video.videoWidth) return;

  resetOutputPreview();

  cancelRequested = false;
  isConverting = true;

  $("convert").disabled = true;
  $("cancel").classList.remove("hidden");
  $("progress").classList.remove("hidden");
  $("progress").value = 0;

  const format = $("format").value;
  const fps = Number($("fps").value);
  const maxDuration = Number($("duration").value);
  const duration = Math.min(video.duration, maxDuration || video.duration);
  const frameCount = Math.max(1, Math.ceil(duration * fps));
  const delay = 1000 / fps;

  try {
    let blob;
    if (format === "gif") {
      const frames = [];
      for (let i = 0; i < frameCount; i++) {
        if (cancelRequested) break;

        const time = Math.min(i / fps, Math.max(0, video.duration - 0.001));
        await seekTo(time);
        renderASCII(video);
        frames.push(quantizeFrame(canvas, canvas.width, canvas.height));

        $("progress").value = ((i + 1) / frameCount) * 100;
        setStatus(`Rendering frame ${i + 1} / ${frameCount}`);
        await new Promise(resolve => setTimeout(resolve, 0));
      }

      if (cancelRequested) {
        setStatus("Conversion cancelled.");
        return;
      }
      if (!frames.length) throw new Error("No frames generated.");

      setStatus("Encoding GIF...");
      blob = new Blob(
        [encodeGIF(frames, canvas.width, canvas.height, delay)],
        { type: "image/gif" }
      );
    } else {
      blob = await recordVideo(format, fps, frameCount);
      if (cancelRequested) {
        setStatus("Conversion cancelled.");
        return;
      }
    }

    outputURL = URL.createObjectURL(blob);
    const preview = format === "gif"
      ? document.createElement("img")
      : document.createElement("video");
    preview.src = outputURL;
    preview.alt = format === "gif" ? "Generated ASCII GIF" : "Generated ASCII video";
    if (preview instanceof HTMLVideoElement) {
      preview.controls = true;
      preview.loop = true;
      preview.muted = true;
      preview.autoplay = true;
      preview.playsInline = true;
    }

    $("gifPreview").replaceChildren(preview);
    $("download").href = outputURL;
    $("download").classList.remove("hidden");

    setStatus(
      `Done! ${frameCount} frames · ` +
        `${(blob.size / 1024 / 1024).toFixed(2)} MB`
    );
  } catch (error) {
    console.error(error);
    setStatus(`Error: ${error.message}`);
  } finally {
    $("cancel").classList.add("hidden");
    $("progress").classList.add("hidden");
    cancelRequested = false;
    isConverting = false;
    updateConvertLabel();
  }
});

updateLabels();
