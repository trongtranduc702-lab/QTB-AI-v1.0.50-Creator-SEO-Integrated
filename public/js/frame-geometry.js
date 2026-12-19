(function (global) {
  'use strict';

  const clamp = (value, min, max) => {
    const n = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));
  };

  function axisPosition(containerSize, itemSize, percent) {
    const p = clamp(percent, 0, 100) / 100;
    return (containerSize - itemSize) * p;
  }

  function compute(options) {
    const stageWidth = Math.max(0, Number(options.stageWidth) || 0);
    const stageHeight = Math.max(0, Number(options.stageHeight) || 0);
    const videoWidth = Math.max(0, Number(options.videoWidth) || 0);
    const videoHeight = Math.max(0, Number(options.videoHeight) || 0);
    if (!stageWidth || !stageHeight || !videoWidth || !videoHeight) return null;

    const layoutMode = options.layoutMode === 'fit' ? 'fit' : 'fill';
    const zoom = clamp(options.zoomPct == null ? 100 : options.zoomPct, 40, 180) / 100;
    const x = clamp(options.xPct == null ? 50 : options.xPct, 0, 100);
    const y = clamp(options.yPct == null ? 50 : options.yPct, 0, 100);
    const sourceRatio = videoWidth / videoHeight;

    if (layoutMode === 'fill') {
      // Contain inside 92% of the canvas first, then apply user zoom.
      // This mirrors the FFmpeg render path used by background + Vietsub.
      let width = stageWidth * 0.92;
      let height = width / sourceRatio;
      if (height > stageHeight * 0.92) {
        height = stageHeight * 0.92;
        width = height * sourceRatio;
      }
      width *= zoom;
      height *= zoom;

      return {
        layoutMode,
        width,
        height,
        left: axisPosition(stageWidth, width, x),
        top: axisPosition(stageHeight, height, y),
        objectFit: 'contain',
        objectPosition: '50% 50%',
        x,
        y,
        zoom,
        // Derivative of left/top w.r.t. percent. Used for 1:1 pixel dragging.
        dragPxPerPercentX: (stageWidth - width) / 100,
        dragPxPerPercentY: (stageHeight - height) / 100,
        overflowX: Math.abs(stageWidth - width),
        overflowY: Math.abs(stageHeight - height)
      };
    }

    // Fixed 16:9 crop box centered in the output canvas.
    let width = stageWidth * zoom;
    let height = width * 9 / 16;
    const maxHeight = stageHeight * 0.92 * zoom;
    if (height > maxHeight) {
      height = maxHeight;
      width = height * 16 / 9;
    }

    const coverScale = Math.max(width / videoWidth, height / videoHeight);
    const renderedWidth = videoWidth * coverScale;
    const renderedHeight = videoHeight * coverScale;
    const cropOverflowX = Math.max(0, renderedWidth - width);
    const cropOverflowY = Math.max(0, renderedHeight - height);

    return {
      layoutMode,
      width,
      height,
      left: (stageWidth - width) / 2,
      top: (stageHeight - height) / 2,
      objectFit: 'cover',
      objectPosition: `${x}% ${y}%`,
      x,
      y,
      zoom,
      renderedWidth,
      renderedHeight,
      cropOverflowX,
      cropOverflowY,
      // Moving the visible image right means reducing object-position X.
      dragPxPerPercentX: cropOverflowX ? -cropOverflowX / 100 : 0,
      dragPxPerPercentY: cropOverflowY ? -cropOverflowY / 100 : 0,
      overflowX: cropOverflowX,
      overflowY: cropOverflowY
    };
  }

  function percentDeltaFromPixels(pixelDelta, pxPerPercent) {
    const d = Number(pxPerPercent) || 0;
    if (Math.abs(d) < 0.0001) return 0;
    return Number(pixelDelta || 0) / d;
  }

  global.QTBFrameGeometry = Object.freeze({ clamp, axisPosition, compute, percentDeltaFromPixels });
})(window);
