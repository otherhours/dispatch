import type { PluginTheme } from "@getpaseo/plugin";
import { isDarkTheme } from "./world/adapter.js";

// Newton Heath colors for the integrated view. Embedded panels inherit Paseo.
const night: PluginTheme = {
  colors: {
    surface0: "#0D1916",
    surface1: "#14251F",
    surface2: "#1D312A",
    border: "#3A5449",
    foreground: "#F5F3E9",
    foregroundMuted: "#B5C9BE",
    accent: "#F0CB78",
    accentForeground: "#0D1916",
    statusSuccess: "#3DDC84",
    statusWarning: "#F2B544",
    statusDanger: "#FF7171",
  },
};
const day: PluginTheme = {
  colors: {
    surface0: "#F7F7EF",
    surface1: "#FFFFFF",
    surface2: "#E7EFE6",
    border: "#C4D2C6",
    foreground: "#12291F",
    foregroundMuted: "#465E51",
    accent: "#13503D",
    accentForeground: "#FFFFFF",
    statusSuccess: "#147241",
    statusWarning: "#875900",
    statusDanger: "#B13236",
  },
};
export function fullscreenTheme(host: PluginTheme, integrated: boolean) {
  if (!integrated) return host;
  return isDarkTheme(host.colors) ? night : day;
}
