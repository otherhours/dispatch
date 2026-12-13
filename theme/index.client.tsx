import type { PluginClientContext } from "@getpaseo/plugin/client";

export default function contribute(client: PluginClientContext) {
  client.addTheme({
    id: "newton-heath-dark",
    name: "Newton Heath Dark",
    appearance: "dark",
    colors: {
      background: "#0D1916",
      foreground: "#F5F3E9",
      raised: "#14251F",
      control: "#1D312A",
      border: "#3A5449",
      accent: "#F0CB78",
      mutedForeground: "#B5C9BE",
      ring: "#D3AC5B",
      sidebar: "#0A1512",
      sidebarHover: "#152E25",
      sidebarSelected: "#214637",
      surface3: "#1A332A",
      surface4: "#274337",
      foregroundExtraMuted: "#9EB8AB",
    },
  });

  client.addTheme({
    id: "newton-heath-light",
    name: "Newton Heath Light",
    appearance: "light",
    colors: {
      background: "#FBFAF5",
      foreground: "#152E25",
      raised: "#FFFFFF",
      control: "#ECF1EA",
      border: "#C4D0C6",
      accent: "#12513B",
      mutedForeground: "#435C51",
      ring: "#805813",
      sidebar: "#F1F3EB",
      sidebarHover: "#E3ECE1",
      sidebarSelected: "#F5E6BA",
      surface3: "#E9F0E7",
      surface4: "#DFE9DF",
      foregroundExtraMuted: "#53695F",
    },
  });

  return () => {};
}
