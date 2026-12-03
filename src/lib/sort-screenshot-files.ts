/**
 * Order Upwork screenshots for OCR: filename timestamps first, else file lastModified, then name.
 */
function timestampFromFilename(name: string): number | null {
  const base = name.replace(/\.[^.]+$/, "");

  // macOS: Screenshot_2026-11-24_at_1.11.21_PM
  const macShot =
    /(\d{4})-(\d{2})-(\d{2})_at_(\d{1,2})\.(\d{2})\.(\d{2})_(AM|PM)/i.exec(base);
  if (macShot) {
    let hour = Number(macShot[4]);
    const minute = Number(macShot[5]);
    const second = Number(macShot[6]);
    const pm = macShot[7].toUpperCase() === "PM";
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
    const d = new Date(
      Number(macShot[1]),
      Number(macShot[2]) - 1,
      Number(macShot[3]),
      hour,
      minute,
      second,
    );
    const t = d.getTime();
    return Number.isFinite(t) ? t : null;
  }

  const iso =
    /(\d{4})-(\d{2})-(\d{2})[ T](\d{2})[.:,-](\d{2})(?:[.:,-](\d{2}))?/i.exec(base);
  if (iso) {
    const d = new Date(
      Number(iso[1]),
      Number(iso[2]) - 1,
      Number(iso[3]),
      Number(iso[4]),
      Number(iso[5]),
      Number(iso[6] ?? 0),
    );
    const t = d.getTime();
    return Number.isFinite(t) ? t : null;
  }

  const ymdhms = /(\d{4})(\d{2})(\d{2})[_-]?(\d{2})(\d{2})(\d{2})/.exec(base);
  if (ymdhms) {
    const d = new Date(
      Number(ymdhms[1]),
      Number(ymdhms[2]) - 1,
      Number(ymdhms[3]),
      Number(ymdhms[4]),
      Number(ymdhms[5]),
      Number(ymdhms[6]),
    );
    const t = d.getTime();
    return Number.isFinite(t) ? t : null;
  }

  const ms13 = /(?:^|[^\d])(\d{13})(?:[^\d]|$)/.exec(base);
  if (ms13) {
    const t = Number(ms13[1]);
    return Number.isFinite(t) ? t : null;
  }

  const sec10 = /(?:^|[^\d])(\d{10})(?:[^\d]|$)/.exec(base);
  if (sec10) {
    const t = Number(sec10[1]) * 1000;
    return Number.isFinite(t) ? t : null;
  }

  return null;
}

export function sortScreenshotFiles(files: File[]): File[] {
  return [...files]
    .map((file, pickIndex) => ({ file, pickIndex }))
    .sort((a, b) => {
      const ta = timestampFromFilename(a.file.name) ?? a.file.lastModified;
      const tb = timestampFromFilename(b.file.name) ?? b.file.lastModified;
      if (ta !== tb) return ta - tb;
      if (a.pickIndex !== b.pickIndex) return a.pickIndex - b.pickIndex;
      return a.file.name.localeCompare(b.file.name);
    })
    .map(({ file }) => file);
}