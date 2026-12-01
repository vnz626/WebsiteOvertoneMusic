import {
  Camera,
  Aperture,
  Move3d,
  Sun,
  Mic,
  Monitor,
  HardDrive,
  Video,
  Package,
} from "lucide-react";

/**
 * Mengembalikan komponen ikon Lucide yang sesuai dengan nama kategori peralatan.
 */
export function getCategoryIcon(categoryName = "") {
  const lower = String(categoryName).toLowerCase();
  if (lower.includes("lensa") || lower.includes("lens") || lower.includes("prime")) return Aperture;
  if (lower.includes("gimbal") || lower.includes("stabilizer") || lower.includes("tripod")) return Move3d;
  if (lower.includes("light") || lower.includes("cahaya") || lower.includes("studio")) return Sun;
  if (lower.includes("audio") || lower.includes("mic") || lower.includes("wireless")) return Mic;
  if (lower.includes("monitor") || lower.includes("recorder")) return Monitor;
  if (lower.includes("storage") || lower.includes("memory")) return HardDrive;
  if (lower.includes("camera") || lower.includes("kamera") || lower.includes("cinema")) return Camera;
  if (lower.includes("stream") || lower.includes("broadcast")) return Video;
  return Package;
}
