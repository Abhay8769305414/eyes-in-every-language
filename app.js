(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Configuration & Constants
  // ---------------------------------------------------------------------------
  const BG_COLOR = "#08080c";
  const BG_RGB = { r: 8, g: 8, b: 12 };

  // Wide, comfortable eye crop framing BOTH outer eye corners, eyebrows,
  // eyelids, nose bridge, and upper cheeks inside the safe zone.
  const DEFAULT_CROP = { zoom: 1.35, panX: 0.51, panY: 0.68, aspect: 1.78 };
  const CUSTOM_CROP = { zoom: 1.0, panX: 0.5, panY: 0.5, aspect: null };

  const DEFAULT_TONE = {
    shadowLift: 66, // 10–100% (higher = brighter lifted shadows, default ≈ gamma 0.64)
    clarity: 58,    // 0–100% (local unsharp mask & contour crispness)
    maskWidth: 84   // 45–100% (wide horizontal elliptical fade width)
  };

  // Legible, organic typographic density presets (no TV static!)
  const DENSITY_PRESETS = {
    1: { label: "Large", rowsTarget: 52, fontScale: 0.9, gapX: 0.34 },
    2: { label: "Balanced", rowsTarget: 68, fontScale: 0.9, gapX: 0.3 },
    3: { label: "Portrait", rowsTarget: 86, fontScale: 0.91, gapX: 0.26 },
    4: { label: "Fine", rowsTarget: 110, fontScale: 0.92, gapX: 0.22 },
    5: { label: "Ultra", rowsTarget: 136, fontScale: 0.92, gapX: 0.18 }
  };

  // Cinematic camera zoom-out timeline (seconds)
  const PHASE1_END = 1.5;   // Deep close-up hold (12.5× → 11.0×)
  const PHASE2_END = 5.4;   // Smooth pull-back to 1.0× fit
  const CAM_START_ZOOM = 12.5;
  const CAM_HOLD_END_ZOOM = 11.0;

  // High-DPI offscreen bake width (razor-sharp typography)
  const BAKE_MAX_WIDTH = 2600;

  const FONT_STACK = `"Cormorant Garamond", "Noto Sans", "Segoe UI", "Apple SD Gothic Neo", "Hiragino Sans", "Microsoft YaHei", "Nirmala UI", "Noto Naskh Arabic", "Abyssinica SIL", "Ebrima", sans-serif`;

  // ---------------------------------------------------------------------------
  // DOM Elements
  // ---------------------------------------------------------------------------
  const canvasWrap = document.getElementById("canvasWrap");
  const canvas = document.getElementById("mosaicCanvas");
  const ctx = canvas.getContext("2d", { alpha: false });

  const cropPreviewCanvas = document.getElementById("cropPreviewCanvas");
  const cropPreviewCtx = cropPreviewCanvas.getContext("2d");

  const controlsToggle = document.getElementById("controlsToggle");
  const controlsDrawer = document.getElementById("controlsDrawer");
  const densitySlider = document.getElementById("densitySlider");
  const densityValue = document.getElementById("densityValue");

  const shadowLiftSlider = document.getElementById("shadowLiftSlider");
  const shadowLiftValue = document.getElementById("shadowLiftValue");
  const claritySlider = document.getElementById("claritySlider");
  const clarityValue = document.getElementById("clarityValue");
  const maskWidthSlider = document.getElementById("maskWidthSlider");
  const maskWidthValue = document.getElementById("maskWidthValue");
  const resetToneBtn = document.getElementById("resetToneBtn");

  const colorModeButtons = document.querySelectorAll(".seg-btn[data-mode]");
  const zoomSlider = document.getElementById("zoomSlider");
  const zoomValue = document.getElementById("zoomValue");
  const panXSlider = document.getElementById("panXSlider");
  const panXValue = document.getElementById("panXValue");
  const panYSlider = document.getElementById("panYSlider");
  const panYValue = document.getElementById("panYValue");
  const resetCropBtn = document.getElementById("resetCropBtn");
  const vignetteToggle = document.getElementById("vignetteToggle");
  const uploadTriggerBtn = document.getElementById("uploadTriggerBtn");
  const imageUpload = document.getElementById("imageUpload");
  const downloadBtn = document.getElementById("downloadBtn");
  const dockDownloadBtn = document.getElementById("dockDownloadBtn");

  const zoomCaption = document.getElementById("zoomCaption");
  const replayBtn = document.getElementById("replayBtn");
  const peekBtn = document.getElementById("peekBtn");

  const panelEmpty = document.getElementById("panelEmpty");
  const panelDetail = document.getElementById("panelDetail");
  const detailSwatch = document.getElementById("detailSwatch");
  const detailPhrase = document.getElementById("detailPhrase");
  const detailLanguage = document.getElementById("detailLanguage");
  const detailPronunciation = document.getElementById("detailPronunciation");
  const detailNuance = document.getElementById("detailNuance");
  const unpinBtn = document.getElementById("unpinBtn");
  const langCountStat = document.getElementById("langCountStat");
  const wordCountStat = document.getElementById("wordCountStat");

  const dropOverlay = document.getElementById("dropOverlay");

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const languages = window.LOVE_LANGUAGES || [];
  langCountStat.textContent = `${languages.length} languages`;

  let sourceImage = new Image();
  let isDefaultImage = true;
  let imageReady = false;

  const state = {
    density: 3,
    colorMode: "gold", // "gold" | "original" | "white"
    shadowLift: DEFAULT_TONE.shadowLift,
    clarity: DEFAULT_TONE.clarity,
    maskWidth: DEFAULT_TONE.maskWidth,
    zoom: DEFAULT_CROP.zoom,
    panX: DEFAULT_CROP.panX,
    panY: DEFAULT_CROP.panY,
    vignette: true,
    peekAlpha: 0,
    peekTarget: 0,
    peekLocked: false
  };

  let viewW = 800;
  let viewH = 600;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Fitted portrait draw bounds on screen at 1.0x camera zoom
  let portraitRect = { x: 0, y: 0, w: 720, h: 404 };

  // Invisible offscreen pixel-sampling canvas (NEVER drawn visibly except Peek)
  const sampleCanvas = document.createElement("canvas");
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  let sampleW = 0;
  let sampleH = 0;
  let samplePixels = null;
  let rawLumMap = null;
  let blurLumMap = null;

  // High-DPI baked pure typographic portrait canvas (60fps!)
  const bakedCanvas = document.createElement("canvas");
  const bakedCtx = bakedCanvas.getContext("2d");
  const textMaskCanvas = document.createElement("canvas");
  const textMaskCtx = textMaskCanvas.getContext("2d");
  const inkLayerCanvas = document.createElement("canvas");
  const inkLayerCtx = inkLayerCanvas.getContext("2d");
  const compositeScratch = document.createElement("canvas");
  const compositeScratchCtx = compositeScratch.getContext("2d");
  const smallInkCanvas = document.createElement("canvas");
  const smallInkCtx = smallInkCanvas.getContext("2d");
  let bakedReady = false;

  // Placed word metadata (compact objects for O(1) hover & crisp vector close-up)
  let words = [];
  let shimmerWords = [];
  let spatialGrid = new Map();
  const GRID_COLS = 56;
  const GRID_ROWS = 36;

  // Cached phrase aspect ratios
  let phraseAspect = [];

  // Pointer & hover
  const pointer = { x: -9999, y: -9999, active: false };
  let hoveredWord = null;
  let pinnedWord = null;
  let displayedWord = null;

  // Camera zoom-out animation state
  let animTime = 0;
  let zoomStartTime = 0;
  let camZoom = CAM_START_ZOOM;
  // Focus on the luminous inner eye/bridge region so gorgeous phrases fill Phase 1
  const camFocusU = 0.44;
  const camFocusV = 0.52;

  let lastFrameTime = performance.now();
  let resizeTimer = null;
  let rebuildTimer = null;
  let recolorRaf = null;

  // ---------------------------------------------------------------------------
  // Math, Easing & Portrait Tone Mapping Helpers
  // ---------------------------------------------------------------------------
  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeInOutQuart(t) {
    return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  // Smooth separable 2-pass box blur on luminance map for clean unsharp masking
  // (sharpens eyelids, eyelashes, irises & eyebrows without noisy JPEG blocks!)
  function computeLuminanceMaps() {
    const n = sampleW * sampleH;
    rawLumMap = new Float32Array(n);
    const temp = new Float32Array(n);
    blurLumMap = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const p = i * 4;
      rawLumMap[i] = (0.299 * samplePixels[p] + 0.587 * samplePixels[p + 1] + 0.114 * samplePixels[p + 2]) / 255;
    }

    const r = 3; // crisp portrait micro-contrast radius
    // Horizontal pass
    for (let y = 0; y < sampleH; y++) {
      const rowOff = y * sampleW;
      for (let x = 0; x < sampleW; x++) {
        let sum = 0;
        let cnt = 0;
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(sampleW - 1, x + r);
        for (let k = x0; k <= x1; k++) {
          sum += rawLumMap[rowOff + k];
          cnt++;
        }
        temp[rowOff + x] = sum / cnt;
      }
    }
    // Vertical pass
    for (let y = 0; y < sampleH; y++) {
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(sampleH - 1, y + r);
      for (let x = 0; x < sampleW; x++) {
        let sum = 0;
        let cnt = 0;
        for (let k = y0; k <= y1; k++) {
          sum += temp[k * sampleW + x];
          cnt++;
        }
        blurLumMap[y * sampleW + x] = sum / cnt;
      }
    }
  }

  // Wide horizontal elliptical vignette:
  // Inner 75% is 100% unmasked (opacity: 1.0), fading gently ONLY at the far outer edges!
  function getVignetteFactor(u, v) {
    if (!state.vignette) return 1;
    // Scale maskWidth smoothly around wide horizontal portrait defaults (rx=0.48, ry=0.46)
    const widthScale = lerp(0.7, 1.12, (state.maskWidth - 45) / 55);
    const rx = 0.48 * widthScale;
    const ry = 0.46 * lerp(0.84, 1.08, (state.maskWidth - 45) / 55);
    const ex = (u - 0.5) / rx;
    const ey = (v - 0.5) / ry;
    const dist = Math.sqrt(ex * ex + ey * ey);
    if (dist <= 0.75) return 1.0;
    return 1.0 - smoothstep(0.75, 1.08, dist);
  }

  // Balanced portrait tone mapping:
  // 1) Local unsharp mask (clarity) keeps eyelids, eyelashes, irises & brows crisp.
  // 2) Gamma lift (default ~0.64) reveals dark outer eye corners & shaded eye sockets.
  // 3) Soft highlight shoulder tames peak nose bridge & forehead glow.
  // 4) Non-zero visibility floor inside the face mask keeps shaded features readable
  //    while letting true pure-black pupil centers stay cleanly dark!
  function toneMapPixel(idx, u, v) {
    const raw = rawLumMap[idx];
    const detail = raw - blurLumMap[idx];

    // Unsharp mask strength driven by Contrast / Clarity slider
    const unsharpAmt = (state.clarity / 100) * 2.5;
    const sharpened = clamp(raw + detail * unsharpAmt, 0, 1);

    // Shadow Lift / Brightness drives gamma (higher slider = lower gamma = brighter shadows)
    const gamma = lerp(1.12, 0.44, (state.shadowLift - 10) / 90);
    // Gentle black anchor at 0.015 (NOT 0.14!) so outer eye corners & brows are preserved
    const norm = clamp((sharpened - 0.015) / 0.94, 0, 1);
    const lifted = Math.pow(norm, gamma);

    // Subtle contour separation driven by Clarity without crushing shadows
    const contrastMix = (state.clarity / 100) * 0.24;
    const softS = lifted * lifted * (3 - 2 * lifted);
    const contoured = lerp(lifted, softS, contrastMix);

    // Soft highlight shoulder tames nose bridge & forehead blowout
    const tamed = clamp(contoured / (0.86 + 0.22 * contoured), 0, 1);

    const vig = getVignetteFactor(u, v);
    let val = tamed * vig;

    // Non-zero minimum visibility floor inside the face mask (skip only truly pure-black pupils/fringes)
    const isTrueBlackPupil = raw < 0.045;
    if (!isTrueBlackPupil && vig > 0.08) {
      const floor = lerp(0.06, 0.2, (state.shadowLift - 10) / 90) * vig;
      if (val < floor) val = floor;
    }

    return { val, vig, raw };
  }

  // Compute ink RGB strictly from tone-mapped luminance & color mode
  function computeInkRGB(rawR, rawG, rawB, lum) {
    if (state.colorMode === "gold") {
      // Shaded features -> readable antique bronze / muted sepia gold
      // Midtones -> warm soft gold
      // Highlights (sclera, catchlights, cheeks) -> champagne gold (#f5e4c3)
      if (lum < 0.04) {
        return BG_RGB;
      }
      if (lum < 0.46) {
        const t = (lum - 0.04) / 0.42;
        return {
          r: Math.round(lerp(56, 178, t)),
          g: Math.round(lerp(42, 142, t)),
          b: Math.round(lerp(28, 92, t))
        };
      }
      if (lum < 0.78) {
        const t = (lum - 0.46) / 0.32;
        return {
          r: Math.round(lerp(178, 224, t)),
          g: Math.round(lerp(142, 192, t)),
          b: Math.round(lerp(92, 138, t))
        };
      }
      const t = (lum - 0.78) / 0.22;
      return {
        r: Math.round(lerp(224, 246, t)),
        g: Math.round(lerp(192, 229, t)),
        b: Math.round(lerp(138, 196, t))
      };
    }

    if (state.colorMode === "white") {
      const bright = Math.pow(clamp(lum, 0, 1), 0.85);
      return {
        r: Math.round(clamp(lerp(22, 246, bright), 8, 255)),
        g: Math.round(clamp(lerp(22, 245, bright), 8, 255)),
        b: Math.round(clamp(lerp(28, 242, bright), 12, 255))
      };
    }

    // Original Eye Colors (text ink only!)
    const gray = 0.299 * rawR + 0.587 * rawG + 0.114 * rawB;
    const sat = 1.2;
    const er = clamp(gray + (rawR - gray) * sat, 0, 255);
    const eg = clamp(gray + (rawG - gray) * sat, 0, 255);
    const eb = clamp(gray + (rawB - gray) * sat, 0, 255);
    // Normalize chroma then scale by our lifted portrait luminance
    const maxC = Math.max(1, er, eg, eb);
    const nr = (er / maxC) * 245;
    const ng = (eg / maxC) * 245;
    const nb = (eb / maxC) * 245;
    const mix = clamp(Math.pow(lum, 0.76) * 1.05, 0, 1);
    return {
      r: Math.round(clamp(lerp(18, nr, mix), 8, 255)),
      g: Math.round(clamp(lerp(16, ng, mix), 8, 255)),
      b: Math.round(clamp(lerp(20, nb, mix), 12, 255))
    };
  }

  function rgbCss(r, g, b) {
    return `rgb(${r}, ${g}, ${b})`;
  }

  function createShuffledDeck() {
    const deck = [];
    for (let i = 0; i < languages.length; i++) deck.push(i);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck;
  }

  // ---------------------------------------------------------------------------
  // Measure Phrase Width/Height Ratios Once
  // ---------------------------------------------------------------------------
  function measurePhraseAspects() {
    const mCanvas = document.createElement("canvas");
    const mCtx = mCanvas.getContext("2d");
    const testSize = 24;
    mCtx.font = `500 ${testSize}px ${FONT_STACK}`;

    phraseAspect = languages.map((entry) => {
      if ("direction" in mCtx) mCtx.direction = entry.rtl ? "rtl" : "ltr";
      const w = Math.max(testSize * 1.1, mCtx.measureText(entry.text).width);
      return w / testSize;
    });
  }

  // ---------------------------------------------------------------------------
  // Crop Geometry & Offscreen Sampling (Photo stays strictly offscreen!)
  // ---------------------------------------------------------------------------
  function getCropSourceRect() {
    const iw = sourceImage.naturalWidth || sourceImage.width;
    const ih = sourceImage.naturalHeight || sourceImage.height;

    const sw = Math.min(iw, iw / state.zoom);
    let sh;
    if (isDefaultImage && DEFAULT_CROP.aspect) {
      sh = sw / DEFAULT_CROP.aspect;
      if (sh > ih) sh = ih;
    } else {
      sh = Math.min(ih, ih / state.zoom);
    }

    const cx = clamp(state.panX, 0, 1) * iw;
    const cy = clamp(state.panY, 0, 1) * ih;
    const sx = clamp(cx - sw / 2, 0, Math.max(0, iw - sw));
    const sy = clamp(cy - sh / 2, 0, Math.max(0, ih - sh));
    return { sx, sy, sw, sh };
  }

  function updateCropPreview() {
    if (!imageReady) return;
    const pw = cropPreviewCanvas.width;
    const ph = cropPreviewCanvas.height;
    cropPreviewCtx.fillStyle = BG_COLOR;
    cropPreviewCtx.fillRect(0, 0, pw, ph);

    const iw = sourceImage.naturalWidth;
    const ih = sourceImage.naturalHeight;
    const scale = Math.min(pw / iw, ph / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (pw - dw) / 2;
    const dy = (ph - dh) / 2;

    cropPreviewCtx.globalAlpha = 0.36;
    cropPreviewCtx.drawImage(sourceImage, dx, dy, dw, dh);
    cropPreviewCtx.globalAlpha = 1;

    const rect = getCropSourceRect();
    const rx = dx + rect.sx * scale;
    const ry = dy + rect.sy * scale;
    const rw = rect.sw * scale;
    const rh = rect.sh * scale;

    cropPreviewCtx.drawImage(sourceImage, rect.sx, rect.sy, rect.sw, rect.sh, rx, ry, rw, rh);
    cropPreviewCtx.strokeStyle = "#e5c38b";
    cropPreviewCtx.lineWidth = 1.5;
    cropPreviewCtx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
  }

  function computePortraitRect() {
    if (!imageReady) return;
    const crop = getCropSourceRect();
    const cropAspect = crop.sw / crop.sh;
    const isMobile = window.innerWidth <= 900;

    // Generous horizontal padding so both outer eye corners & temples sit safely inside view
    const maxW = viewW * (isMobile ? 0.94 : 0.92);
    const maxH = viewH * (isMobile ? 0.72 : 0.8);

    let w = maxW;
    let h = w / cropAspect;
    if (h > maxH) {
      h = maxH;
      w = h * cropAspect;
    }

    const offsetY = isMobile ? viewH * 0.02 : -viewH * 0.015;
    portraitRect = {
      x: (viewW - w) / 2,
      y: (viewH - h) / 2 + offsetY,
      w,
      h
    };
  }

  function samplePixelIndex(u, v) {
    const px = clamp(Math.floor(u * (sampleW - 1)), 0, sampleW - 1);
    const py = clamp(Math.floor(v * (sampleH - 1)), 0, sampleH - 1);
    return py * sampleW + px;
  }

  // Build the high-contrast ink map using lifted portrait tone mapping
  function buildInkLayer(bakeW, bakeH) {
    smallInkCanvas.width = sampleW;
    smallInkCanvas.height = sampleH;
    const inkImgData = smallInkCtx.createImageData(sampleW, sampleH);
    const out = inkImgData.data;

    for (let y = 0; y < sampleH; y++) {
      const v = y / (sampleH - 1);
      for (let x = 0; x < sampleW; x++) {
        const u = x / (sampleW - 1);
        const idx = y * sampleW + x;
        const p = idx * 4;
        const r = samplePixels[p];
        const g = samplePixels[p + 1];
        const b = samplePixels[p + 2];

        const { val, vig, raw } = toneMapPixel(idx, u, v);
        const ink = computeInkRGB(r, g, b, val);

        out[p] = ink.r;
        out[p + 1] = ink.g;
        out[p + 2] = ink.b;

        // Smooth alpha curve: keeps outer eye corners, brows & shaded cheeks visible,
        // fades ONLY outer vignette edges and true pure-black pupil centers to #08080c!
        const alphaBase = raw < 0.045 ? val * 1.15 : lerp(0.28, 1.0, val);
        out[p + 3] = Math.round(clamp(alphaBase * vig * 255, 0, 255));
      }
    }

    smallInkCtx.putImageData(inkImgData, 0, 0);
    inkLayerCtx.clearRect(0, 0, bakeW, bakeH);
    inkLayerCtx.imageSmoothingEnabled = true;
    inkLayerCtx.imageSmoothingQuality = "high";
    inkLayerCtx.drawImage(smallInkCanvas, 0, 0, bakeW, bakeH);
  }

  function compositeBakedPortrait() {
    const bakeW = bakedCanvas.width;
    const bakeH = bakedCanvas.height;

    compositeScratch.width = bakeW;
    compositeScratch.height = bakeH;
    compositeScratchCtx.globalCompositeOperation = "source-over";
    compositeScratchCtx.clearRect(0, 0, bakeW, bakeH);
    compositeScratchCtx.drawImage(textMaskCanvas, 0, 0);
    compositeScratchCtx.globalCompositeOperation = "source-in";
    compositeScratchCtx.drawImage(inkLayerCanvas, 0, 0);

    // Pure solid #08080c backdrop (ZERO background photo pixels!)
    bakedCtx.globalCompositeOperation = "source-over";
    bakedCtx.fillStyle = BG_COLOR;
    bakedCtx.fillRect(0, 0, bakeW, bakeH);
    bakedCtx.drawImage(compositeScratch, 0, 0);

    // Gentle warm bloom pass strictly on the ink letters for luminous champagne depth
    bakedCtx.save();
    bakedCtx.globalCompositeOperation = "lighter";
    bakedCtx.globalAlpha = state.colorMode === "white" ? 0.12 : 0.16;
    bakedCtx.drawImage(compositeScratch, 0, 0);
    bakedCtx.restore();
  }

  // ---------------------------------------------------------------------------
  // Build Pure Typographic Portrait (Legible, Organic & Unmistakably Her Eyes)
  // ---------------------------------------------------------------------------
  function buildTypographicPortrait({ replayZoom = false } = {}) {
    if (!imageReady || phraseAspect.length === 0) return;

    updateCropPreview();
    computePortraitRect();

    const crop = getCropSourceRect();
    const cropAspect = crop.sw / crop.sh;
    const preset = DENSITY_PRESETS[state.density];

    // 1. Sample cropped photo into invisible offscreen buffer & compute smooth blur map
    sampleW = 420;
    sampleH = Math.max(180, Math.round(sampleW / cropAspect));
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
    sampleCtx.imageSmoothingEnabled = true;
    sampleCtx.imageSmoothingQuality = "high";
    sampleCtx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, sampleW, sampleH);
    samplePixels = sampleCtx.getImageData(0, 0, sampleW, sampleH).data;
    computeLuminanceMaps();

    // 2. Size high-DPI bake canvases
    const bakeW = BAKE_MAX_WIDTH;
    const bakeH = Math.max(700, Math.round(bakeW / cropAspect));
    bakedCanvas.width = bakeW;
    bakedCanvas.height = bakeH;
    textMaskCanvas.width = bakeW;
    textMaskCanvas.height = bakeH;
    inkLayerCanvas.width = bakeW;
    inkLayerCanvas.height = bakeH;

    // 3. Build lifted, unsharp-masked ink layer
    buildInkLayer(bakeW, bakeH);

    // 4. Pack legible, organically staggered "I love you" phrases across the face mask!
    // Every word inside the wide elliptical vignette is drawn onto textMaskCanvas so
    // the outer eye corners, eyebrows, eyelids & cheeks stay readable and crisp.
    textMaskCtx.clearRect(0, 0, bakeW, bakeH);
    textMaskCtx.fillStyle = "#ffffff";
    textMaskCtx.textBaseline = "middle";

    const rows = preset.rowsTarget;
    const rowH = bakeH / rows;
    const baseFontPx = rowH * preset.fontScale;

    let deck = createShuffledDeck();
    let deckIdx = 0;

    const newWords = [];
    const newShimmer = [];

    function nextLangIdx() {
      if (deckIdx >= deck.length) {
        deck = createShuffledDeck();
        deckIdx = 0;
      }
      return deck[deckIdx++];
    }

    const fontReg = `500 ${baseFontPx.toFixed(1)}px ${FONT_STACK}`;
    const fontBold = `700 ${(baseFontPx * 1.03).toFixed(1)}px ${FONT_STACK}`;

    for (let row = 0; row < rows; row++) {
      const cy = (row + 0.5) * rowH;
      const v = clamp(cy / bakeH, 0, 1);

      // Organic horizontal stagger per row so zero vertical seams form
      let cx = -((row * 71) % 180) - Math.random() * 48;

      while (cx < bakeW + 80) {
        const langIdx = nextLangIdx();
        const entry = languages[langIdx];
        const estW = Math.max(baseFontPx * 1.1, phraseAspect[langIdx] * baseFontPx);
        const centerX = cx + estW * 0.5;
        const u = clamp(centerX / bakeW, 0, 1);

        const vig = getVignetteFactor(u, v);
        if (vig > 0.04) {
          const idx = samplePixelIndex(u, v);
          const { val, raw } = toneMapPixel(idx, u, v);
          const p = idx * 4;
          const ink = computeInkRGB(samplePixels[p], samplePixels[p + 1], samplePixels[p + 2], val);

          const isBold = val > 0.58;
          // Keep text mask crisp & readable everywhere inside the face safe zone
          const maskAlpha = raw < 0.045
            ? clamp(0.16 + val * 0.7, 0.14, 0.7)
            : clamp(0.42 + val * 0.58, 0.42, 1.0);

          textMaskCtx.globalAlpha = maskAlpha;
          textMaskCtx.font = isBold ? fontBold : fontReg;
          if ("direction" in textMaskCtx) {
            textMaskCtx.direction = entry.rtl ? "rtl" : "ltr";
          }
          const drawX = entry.rtl ? cx + estW : cx;
          textMaskCtx.textAlign = entry.rtl ? "right" : "left";
          textMaskCtx.fillText(entry.text, drawX, cy);

          const wordObj = {
            langIdx,
            u,
            v,
            uStart: cx / bakeW,
            wNorm: estW / bakeW,
            hNorm: baseFontPx / bakeH,
            lum: val,
            rawLum: raw,
            isBold,
            r: ink.r,
            g: ink.g,
            b: ink.b
          };
          newWords.push(wordObj);

          // Subtle twinkling champagne shimmer on selected eye catchlight & skin highlights
          if (val > 0.62 && newShimmer.length < 56 && Math.random() < 0.035) {
            newShimmer.push({
              u,
              v,
              r: ink.r,
              g: ink.g,
              b: ink.b,
              size: 0.9 + Math.random() * 1.4,
              phase: Math.random() * Math.PI * 2,
              speed: 0.75 + Math.random() * 1.1
            });
          }
        }

        // Clean organic spacing between phrases so letters remain legible up close
        cx += estW + baseFontPx * preset.gapX;
      }
    }

    textMaskCtx.globalAlpha = 1;

    // 5. Composite pure letterforms × lifted ink map onto solid #08080c
    compositeBakedPortrait();

    words = newWords;
    shimmerWords = newShimmer;
    bakedReady = true;

    buildSpatialGrid();
    wordCountStat.textContent = `${words.length.toLocaleString()} words`;

    if (pinnedWord) {
      pinnedWord = null;
      unpinBtn.classList.remove("visible");
    }
    hoveredWord = null;
    updateSidePanel(null);

    if (replayZoom) {
      startZoomOut();
    }
  }

  // Ultra-fast real-time re-tone & recolor when dragging Shadow Lift, Clarity,
  // Mask Width, or toggling Ink Color Mode (reuses existing textMaskCanvas!)
  function refreshToneAndInk() {
    if (!bakedReady || !samplePixels) return;
    if (recolorRaf) return;

    recolorRaf = requestAnimationFrame(() => {
      recolorRaf = null;
      buildInkLayer(bakedCanvas.width, bakedCanvas.height);
      compositeBakedPortrait();

      // Keep word ink colors in sync for live zoom close-ups & side panel swatch
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const idx = samplePixelIndex(w.u, w.v);
        const { val, raw } = toneMapPixel(idx, w.u, w.v);
        const p = idx * 4;
        const ink = computeInkRGB(samplePixels[p], samplePixels[p + 1], samplePixels[p + 2], val);
        w.lum = val;
        w.rawLum = raw;
        w.r = ink.r;
        w.g = ink.g;
        w.b = ink.b;
      }
      for (let i = 0; i < shimmerWords.length; i++) {
        const s = shimmerWords[i];
        const idx = samplePixelIndex(s.u, s.v);
        const { val } = toneMapPixel(idx, s.u, s.v);
        const p = idx * 4;
        const ink = computeInkRGB(samplePixels[p], samplePixels[p + 1], samplePixels[p + 2], val);
        s.r = ink.r;
        s.g = ink.g;
        s.b = ink.b;
      }

      if (displayedWord) {
        updateSidePanel(displayedWord);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Spatial Hash Grid (Instant O(1) Hover Detection)
  // ---------------------------------------------------------------------------
  function buildSpatialGrid() {
    spatialGrid.clear();
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const cStart = clamp(Math.floor(w.uStart * GRID_COLS), 0, GRID_COLS - 1);
      const cEnd = clamp(Math.floor((w.uStart + w.wNorm) * GRID_COLS), 0, GRID_COLS - 1);
      const rIdx = clamp(Math.floor(w.v * GRID_ROWS), 0, GRID_ROWS - 1);
      for (let c = cStart; c <= cEnd; c++) {
        const key = rIdx * GRID_COLS + c;
        let bucket = spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          spatialGrid.set(key, bucket);
        }
        bucket.push(w);
      }
    }
  }

  function findHoveredWord(px, py) {
    if (!bakedReady) return null;
    const rect = getActiveDrawRect(camZoom, 1);
    const u = (px - rect.x) / rect.w;
    const v = (py - rect.y) / rect.h;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;

    const cg = clamp(Math.floor(u * GRID_COLS), 0, GRID_COLS - 1);
    const rg = clamp(Math.floor(v * GRID_ROWS), 0, GRID_ROWS - 1);

    let best = null;
    let bestScore = Infinity;

    for (let dr = -1; dr <= 1; dr++) {
      const rr = rg + dr;
      if (rr < 0 || rr >= GRID_ROWS) continue;
      for (let dc = -1; dc <= 1; dc++) {
        const cc = cg + dc;
        if (cc < 0 || cc >= GRID_COLS) continue;
        const bucket = spatialGrid.get(rr * GRID_COLS + cc);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const w = bucket[i];
          const dx = (w.u - u) * rect.w;
          const dy = (w.v - v) * rect.h;
          const dist = Math.hypot(dx * 0.72, dy * 1.45);
          if (dist < bestScore) {
            bestScore = dist;
            best = w;
          }
        }
      }
    }
    return bestScore < 32 ? best : null;
  }

  // ---------------------------------------------------------------------------
  // Cinematic Camera Zoom-Out Math
  // ---------------------------------------------------------------------------
  function startZoomOut() {
    zoomStartTime = animTime;
    camZoom = CAM_START_ZOOM;
    zoomCaption.classList.add("visible");
  }

  function computeCameraZoom(elapsed) {
    if (elapsed <= PHASE1_END) {
      const t = clamp(elapsed / PHASE1_END, 0, 1);
      return lerp(CAM_START_ZOOM, CAM_HOLD_END_ZOOM, easeOutCubic(t));
    }
    if (elapsed <= PHASE2_END) {
      const t = clamp((elapsed - PHASE1_END) / (PHASE2_END - PHASE1_END), 0, 1);
      const eased = easeInOutQuart(t);
      return Math.exp(lerp(Math.log(CAM_HOLD_END_ZOOM), 0, eased));
    }
    return 1.0;
  }

  function getActiveDrawRect(zoom, breathScale) {
    const effZoom = zoom * breathScale;
    const w = portraitRect.w * effZoom;
    const h = portraitRect.h * effZoom;

    const focusT = clamp(Math.log(zoom) / Math.log(CAM_START_ZOOM), 0, 1);
    const fx = lerp(0.5, camFocusU, focusT);
    const fy = lerp(0.5, camFocusV, focusT);

    const screenCenterX = portraitRect.x + portraitRect.w * 0.5;
    const screenCenterY = portraitRect.y + portraitRect.h * 0.5;

    return {
      x: screenCenterX - fx * w,
      y: screenCenterY - fy * h,
      w,
      h
    };
  }

  // Live razor-sharp vector typography during deep zoom-in (Phase 1 & early Phase 2)
  function drawLiveVectorCloseUp(rect, alpha) {
    if (alpha <= 0.01) return;

    const uMin = Math.max(0, (0 - rect.x) / rect.w - 0.08);
    const uMax = Math.min(1, (viewW - rect.x) / rect.w + 0.08);
    const vMin = Math.max(0, (0 - rect.y) / rect.h - 0.06);
    const vMax = Math.min(1, (viewH - rect.y) / rect.h + 0.06);

    ctx.save();
    ctx.textBaseline = "middle";

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if ((w.uStart + w.wNorm) < uMin || w.uStart > uMax || w.v < vMin || w.v > vMax) continue;
      if (w.lum < 0.04) continue;

      const entry = languages[w.langIdx];
      const fontPx = w.hNorm * rect.h;
      if (fontPx < 4.5) continue;

      const x = rect.x + (entry.rtl ? (w.uStart + w.wNorm) : w.uStart) * rect.w;
      const y = rect.y + w.v * rect.h;

      ctx.font = `${w.isBold ? 700 : 500} ${fontPx.toFixed(1)}px ${FONT_STACK}`;
      ctx.textAlign = entry.rtl ? "right" : "left";
      if ("direction" in ctx) {
        ctx.direction = entry.rtl ? "rtl" : "ltr";
      }

      ctx.globalAlpha = alpha * clamp(0.32 + w.lum * 0.68, 0.28, 1);
      ctx.fillStyle = rgbCss(w.r, w.g, w.b);

      if (w.lum > 0.6 && fontPx > 14) {
        ctx.shadowColor = `rgba(${w.r}, ${w.g}, ${w.b}, 0.5)`;
        ctx.shadowBlur = Math.min(18, fontPx * 0.42);
      } else {
        ctx.shadowBlur = 0;
      }

      ctx.fillText(entry.text, x, y);
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Side Panel Updates
  // ---------------------------------------------------------------------------
  function updateSidePanel(word) {
    if (word === displayedWord && word !== null) {
      const css = rgbCss(word.r, word.g, word.b);
      detailSwatch.style.background = css;
      detailSwatch.style.color = css;
      return;
    }
    displayedWord = word;

    if (!word) {
      panelEmpty.classList.remove("hidden");
      panelDetail.classList.add("hidden");
      return;
    }

    const entry = languages[word.langIdx];
    const css = rgbCss(word.r, word.g, word.b);
    detailSwatch.style.background = css;
    detailSwatch.style.color = css;
    detailPhrase.textContent = entry.text;
    detailPhrase.dir = entry.rtl ? "rtl" : "ltr";
    detailLanguage.textContent = entry.language;
    detailPronunciation.textContent = entry.pronunciation;
    detailNuance.textContent = entry.meaning;

    panelEmpty.classList.add("hidden");
    panelDetail.classList.remove("hidden");
  }

  // ---------------------------------------------------------------------------
  // Main Locked 60fps Render Loop
  // ---------------------------------------------------------------------------
  function renderFrame(now) {
    const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
    lastFrameTime = now;
    animTime += dt;

    // Pure solid #08080c canvas background (ZERO background photo!)
    ctx.globalAlpha = 1;
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, viewW, viewH);

    if (bakedReady) {
      const elapsed = animTime - zoomStartTime;
      camZoom = computeCameraZoom(elapsed);

      if (elapsed > 3.5 && zoomCaption.classList.contains("visible")) {
        zoomCaption.classList.remove("visible");
      }

      const settled = elapsed >= PHASE2_END;
      const breathScale = settled ? 1 + 0.004 * Math.sin(animTime * 0.72) : 1;
      const drawRect = getActiveDrawRect(camZoom, breathScale);

      // Smooth hybrid cross-fade: crisp live vector phrases at deep zoom (2.8×–12.5×),
      // ultra-crisp 2600px pre-baked canvas at 1.0×–2.8× (60fps!)
      const vectorMix = smoothstep(2.6, 4.4, camZoom);
      const bakedMix = 1 - vectorMix * 0.92;

      if (bakedMix > 0.01) {
        ctx.save();
        ctx.globalAlpha = bakedMix;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(bakedCanvas, drawRect.x, drawRect.y, drawRect.w, drawRect.h);
        ctx.restore();
      }

      if (vectorMix > 0.01) {
        drawLiveVectorCloseUp(drawRect, vectorMix);
      }

      // Subtle ambient shimmer glints on bright highlight words after zoom-out completes
      if (settled && shimmerWords.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < shimmerWords.length; i++) {
          const s = shimmerWords[i];
          const pulse = Math.pow(0.5 + 0.5 * Math.sin(animTime * s.speed + s.phase), 4);
          if (pulse < 0.14) continue;
          const sx = drawRect.x + s.u * drawRect.w;
          const sy = drawRect.y + s.v * drawRect.h;
          const rad = 2.8 * s.size;
          const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
          grad.addColorStop(0, `rgba(${s.r}, ${s.g}, ${s.b}, ${(pulse * 0.36).toFixed(3)})`);
          grad.addColorStop(1, "rgba(8, 8, 12, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Source photo is NEVER drawn unless holding/clicking the "Peek" button!
      state.peekAlpha = lerp(state.peekAlpha, state.peekTarget, Math.min(1, dt * 9));
      if (state.peekAlpha > 0.01 && imageReady) {
        const crop = getCropSourceRect();
        ctx.save();
        ctx.globalAlpha = state.peekAlpha * 0.72;
        ctx.drawImage(
          sourceImage,
          crop.sx,
          crop.sy,
          crop.sw,
          crop.sh,
          drawRect.x,
          drawRect.y,
          drawRect.w,
          drawRect.h
        );
        ctx.restore();
      }

      // Hover detection via spatial hash grid
      if (pointer.active && camZoom < 2.8) {
        hoveredWord = findHoveredWord(pointer.x, pointer.y);
      } else {
        hoveredWord = null;
      }

      const activeWord = pinnedWord || hoveredWord;
      if (activeWord !== displayedWord) {
        updateSidePanel(activeWord);
      }

      if (activeWord && camZoom < 2.8) {
        drawHoverHighlight(activeWord, drawRect);
      }
    }

    ctx.globalAlpha = 1;
    requestAnimationFrame(renderFrame);
  }

  function drawHoverHighlight(w, rect) {
    const entry = languages[w.langIdx];
    const x = clamp(rect.x + w.u * rect.w, 80, viewW - 80);
    const y = clamp(rect.y + w.v * rect.h, 40, viewH - 40);
    const fontSize = 22;
    const isPinned = w === pinnedWord;

    ctx.save();
    ctx.translate(x, y);

    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 74);
    glow.addColorStop(0, "rgba(229, 195, 139, 0.34)");
    glow.addColorStop(0.55, "rgba(229, 195, 139, 0.08)");
    glow.addColorStop(1, "rgba(8, 8, 12, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `600 ${fontSize}px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if ("direction" in ctx) {
      ctx.direction = entry.rtl ? "rtl" : "ltr";
    }
    const textW = ctx.measureText(entry.text).width;
    const padX = 14;
    const pillW = Math.min(viewW - 40, textW + padX * 2);
    const pillH = fontSize + 14;

    ctx.fillStyle = "rgba(8, 8, 12, 0.88)";
    ctx.strokeStyle = isPinned ? "rgba(245, 228, 195, 0.88)" : "rgba(229, 195, 139, 0.52)";
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();

    ctx.shadowColor = "rgba(245, 228, 195, 0.85)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#fff8eb";
    ctx.fillText(entry.text, 0, 1);

    ctx.restore();
  }

  function roundRectPath(context, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    context.beginPath();
    context.moveTo(x + rad, y);
    context.arcTo(x + w, y, x + w, y + h, rad);
    context.arcTo(x + w, y + h, x, y + h, rad);
    context.arcTo(x, y + h, x, y, rad);
    context.arcTo(x, y, x + w, y, rad);
    context.closePath();
  }

  // ---------------------------------------------------------------------------
  // High-Resolution Download PNG Export (Pure Typographic Portrait Only!)
  // ---------------------------------------------------------------------------
  function downloadPortraitPng() {
    if (!bakedReady) return;
    const exportCanvas = document.createElement("canvas");
    const padX = Math.round(bakedCanvas.width * 0.05);
    const padY = Math.round(bakedCanvas.height * 0.07);
    exportCanvas.width = bakedCanvas.width + padX * 2;
    exportCanvas.height = bakedCanvas.height + padY * 2;
    const eCtx = exportCanvas.getContext("2d");

    eCtx.fillStyle = BG_COLOR;
    eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    eCtx.drawImage(bakedCanvas, padX, padY);

    const link = document.createElement("a");
    link.download = "eyes-in-every-language.png";
    link.href = exportCanvas.toDataURL("image/png");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ---------------------------------------------------------------------------
  // Canvas Resize Handling
  // ---------------------------------------------------------------------------
  function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    viewW = Math.max(200, Math.floor(rect.width));
    viewH = Math.max(200, Math.floor(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function handleWindowResize() {
    resizeCanvas();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      computePortraitRect();
    }, 120);
  }

  // ---------------------------------------------------------------------------
  // Image Loading (Embedded Default + Custom Upload / Drag-and-Drop)
  // ---------------------------------------------------------------------------
  function loadImageDataUri(dataUri, isDefault = false) {
    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      isDefaultImage = isDefault;
      imageReady = true;

      const preset = isDefault ? DEFAULT_CROP : CUSTOM_CROP;
      state.zoom = preset.zoom;
      state.panX = preset.panX;
      state.panY = preset.panY;
      syncCropSlidersUI();

      buildTypographicPortrait({ replayZoom: true });
    };
    img.onerror = () => {
      console.error("Failed to load image.");
    };
    img.src = dataUri;
  }

  function handleImageFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target && typeof e.target.result === "string") {
        loadImageDataUri(e.target.result, false);
      }
    };
    reader.readAsDataURL(file);
  }

  function syncCropSlidersUI() {
    zoomSlider.value = state.zoom.toFixed(2);
    zoomValue.textContent = `${state.zoom.toFixed(2)}×`;
    panXSlider.value = Math.round(state.panX * 100);
    panXValue.textContent = `${Math.round(state.panX * 100)}%`;
    panYSlider.value = Math.round(state.panY * 100);
    panYValue.textContent = `${Math.round(state.panY * 100)}%`;
  }

  function syncToneSlidersUI() {
    shadowLiftSlider.value = state.shadowLift;
    shadowLiftValue.textContent = `${state.shadowLift}%`;
    claritySlider.value = state.clarity;
    clarityValue.textContent = `${state.clarity}%`;
    maskWidthSlider.value = state.maskWidth;
    maskWidthValue.textContent = `${state.maskWidth}%`;
  }

  function schedulePortraitRebuild() {
    updateCropPreview();
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      buildTypographicPortrait({ replayZoom: false });
    }, 100);
  }

  // ---------------------------------------------------------------------------
  // Event Listeners
  // ---------------------------------------------------------------------------
  function updatePointer(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
    pointer.active = true;
  }

  canvas.addEventListener("pointermove", updatePointer);

  canvas.addEventListener("pointerdown", (e) => {
    updatePointer(e);
    if (camZoom >= 2.8) return;
    const hit = findHoveredWord(pointer.x, pointer.y);
    if (hit) {
      if (pinnedWord === hit) {
        pinnedWord = null;
        unpinBtn.classList.remove("visible");
      } else {
        pinnedWord = hit;
        unpinBtn.classList.add("visible");
        updateSidePanel(hit);
      }
    } else if (pinnedWord) {
      pinnedWord = null;
      unpinBtn.classList.remove("visible");
    }
  });

  canvas.addEventListener("pointerleave", () => {
    pointer.active = false;
    hoveredWord = null;
  });

  unpinBtn.addEventListener("click", () => {
    pinnedWord = null;
    unpinBtn.classList.remove("visible");
    updateSidePanel(hoveredWord);
  });

  // Controls Drawer Toggle
  controlsToggle.addEventListener("click", () => {
    const expanded = controlsToggle.getAttribute("aria-expanded") === "true";
    controlsToggle.setAttribute("aria-expanded", String(!expanded));
    controlsDrawer.classList.toggle("collapsed", expanded);
    if (!expanded) {
      updateCropPreview();
    }
  });

  // Density / Word Size slider
  densitySlider.addEventListener("input", () => {
    state.density = Number(densitySlider.value);
    densityValue.textContent = DENSITY_PRESETS[state.density].label;
    schedulePortraitRebuild();
  });

  // Likeness & Tone sliders (instant 60fps real-time updates!)
  shadowLiftSlider.addEventListener("input", () => {
    state.shadowLift = Number(shadowLiftSlider.value);
    shadowLiftValue.textContent = `${state.shadowLift}%`;
    refreshToneAndInk();
  });

  claritySlider.addEventListener("input", () => {
    state.clarity = Number(claritySlider.value);
    clarityValue.textContent = `${state.clarity}%`;
    refreshToneAndInk();
  });

  maskWidthSlider.addEventListener("input", () => {
    state.maskWidth = Number(maskWidthSlider.value);
    maskWidthValue.textContent = `${state.maskWidth}%`;
    schedulePortraitRebuild();
  });

  resetToneBtn.addEventListener("click", () => {
    state.shadowLift = DEFAULT_TONE.shadowLift;
    state.clarity = DEFAULT_TONE.clarity;
    state.maskWidth = DEFAULT_TONE.maskWidth;
    syncToneSlidersUI();
    buildTypographicPortrait({ replayZoom: false });
  });

  // Ink Color Mode toggle
  colorModeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      colorModeButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.colorMode = btn.dataset.mode;
      refreshToneAndInk();
    });
  });

  // Crop sliders
  zoomSlider.addEventListener("input", () => {
    state.zoom = Number(zoomSlider.value);
    zoomValue.textContent = `${state.zoom.toFixed(2)}×`;
    schedulePortraitRebuild();
  });

  panXSlider.addEventListener("input", () => {
    state.panX = Number(panXSlider.value) / 100;
    panXValue.textContent = `${panXSlider.value}%`;
    schedulePortraitRebuild();
  });

  panYSlider.addEventListener("input", () => {
    state.panY = Number(panYSlider.value) / 100;
    panYValue.textContent = `${panYSlider.value}%`;
    schedulePortraitRebuild();
  });

  resetCropBtn.addEventListener("click", () => {
    const target = isDefaultImage ? DEFAULT_CROP : CUSTOM_CROP;
    state.zoom = target.zoom;
    state.panX = target.panX;
    state.panY = target.panY;
    syncCropSlidersUI();
    schedulePortraitRebuild();
  });

  // Vignette switch
  vignetteToggle.addEventListener("change", () => {
    state.vignette = vignetteToggle.checked;
    buildTypographicPortrait({ replayZoom: false });
  });

  // Upload Custom Image
  uploadTriggerBtn.addEventListener("click", () => imageUpload.click());
  imageUpload.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleImageFile(file);
    imageUpload.value = "";
  });

  // Download PNG
  downloadBtn.addEventListener("click", downloadPortraitPng);
  dockDownloadBtn.addEventListener("click", downloadPortraitPng);

  // Drag & Drop anywhere on window
  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.add("active");
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.remove("active");
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.remove("active");
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  });

  // Replay cinematic camera zoom-out
  replayBtn.addEventListener("click", () => {
    if (!bakedReady) return;
    pinnedWord = null;
    unpinBtn.classList.remove("visible");
    startZoomOut();
  });

  // Peek button: quick click toggles, press-and-hold peeks while held
  let peekDownTime = 0;
  let peekHolding = false;
  peekBtn.addEventListener("pointerdown", () => {
    peekDownTime = performance.now();
    peekHolding = true;
    state.peekTarget = 1;
    peekBtn.classList.add("active");
  });
  window.addEventListener("pointerup", () => {
    if (!peekHolding) return;
    const heldMs = performance.now() - peekDownTime;
    peekHolding = false;
    if (heldMs >= 220) {
      state.peekLocked = false;
      state.peekTarget = 0;
      peekBtn.classList.remove("active");
    } else {
      state.peekLocked = !state.peekLocked;
      state.peekTarget = state.peekLocked ? 1 : 0;
      peekBtn.classList.toggle("active", state.peekLocked);
    }
  });
  peekBtn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      state.peekLocked = !state.peekLocked;
      state.peekTarget = state.peekLocked ? 1 : 0;
      peekBtn.classList.toggle("active", state.peekLocked);
    }
  });

  window.addEventListener("resize", handleWindowResize);

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------
  function init() {
    resizeCanvas();
    measurePhraseAspects();
    syncToneSlidersUI();

    if (window.DEFAULT_EYES_DATA_URI) {
      loadImageDataUri(window.DEFAULT_EYES_DATA_URI, true);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!imageReady) return;
        measurePhraseAspects();
        buildTypographicPortrait({ replayZoom: false });
      });
    }

    lastFrameTime = performance.now();
    requestAnimationFrame(renderFrame);
  }

  init();
})();
