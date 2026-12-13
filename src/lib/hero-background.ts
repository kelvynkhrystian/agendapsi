export function resolveHeroBackgroundColor(settings?: {
  heroBgMode?: string | null;
  heroBgCustomColor?: string | null;
  heroBgDetectedColor?: string | null;
  heroMobileBgDetectedColor?: string | null;
} | null): string {
  const colors = [
    settings?.heroBgMode === "MANUAL" ? settings.heroBgCustomColor : null,
    settings?.heroBgDetectedColor,
    settings?.heroMobileBgDetectedColor,
  ];

  return colors.find((color) => color && /^#[0-9a-f]{6}$/i.test(color))?.toUpperCase() ?? "#FAF7F2";
}
