export function getDevicePixelSize(
  entry: Pick<ResizeObserverEntry, 'contentRect'> & Partial<Pick<ResizeObserverEntry, 'devicePixelContentBoxSize'>>,
  devicePixelRatio: number
): { width: number; height: number } {
  const fallback = {
    width: entry.contentRect.width * devicePixelRatio,
    height: entry.contentRect.height * devicePixelRatio
  };
  const devicePixels = entry.devicePixelContentBoxSize?.[0];
  if (
    devicePixels &&
    Math.abs(devicePixels.inlineSize - fallback.width) <= 1 &&
    Math.abs(devicePixels.blockSize - fallback.height) <= 1
  ) {
    return { width: devicePixels.inlineSize, height: devicePixels.blockSize };
  }
  return fallback;
}
