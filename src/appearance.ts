function key(value = "") {
  return value.toLowerCase().replace(/[\s_-]/g, "");
}

export function vehicleModel(value?: string) {
  const name = key(value);
  if (name === "cybertruck") return "Cybertruck";
  const code = name.replace(/^(model|m)/, "");
  if (code === "3") return "Model 3";
  if (code === "s") return "Model S";
  if (code === "x") return "Model X";
  if (code === "y") return "Model Y";
}

const paints = [
  ["black solidblack pbsb", "#676971", "#24262a", "#08090b"],
  ["obsidianblack pmbl", "#767985", "#30323c", "#0b0b14"],
  ["blackdiamond px02", "#626676", "#1d2029", "#080914"],
  ["midnightsilver steelgrey pmng", "#b6bbc5", "#585f6b", "#22252b"],
  ["stealthgrey pn01", "#919aa6", "#434952", "#181c22"],
  ["silver pmss", "#f6f9ff", "#b7bec8", "#626b75"],
  ["quicksilver pn00", "#e9eaec", "#9e9e9e", "#393a40"],
  ["cosmicsilver pn03", "#ecedeb", "#a6abaf", "#484e54"],
  ["white pearlwhite ppsw", "#ffffff", "#eef1f5", "#959da9"],
  ["blue deepblue ppsb", "#709eee", "#17488e", "#061a42"],
  ["glacierblue pb01", "#e2f5ff", "#92b5cb", "#415e76"],
  ["marineblue pb02", "#5590be", "#164364", "#081d31"],
  ["coastalblue pb03", "#94c7ed", "#42769f", "#152942"],
  ["frostblue pb00", "#e1f5ff", "#a5cedb", "#547481"],
  ["red ppmr", "#ff8883", "#d92122", "#71040c"],
  ["ultrared pr01", "#ff776a", "#bd0b1b", "#4c020a"],
  ["midnightcherryred pr00", "#c16066", "#771128", "#300514"],
  ["green", "#92ad9f", "#325745", "#0d211b"],
  ["brown", "#bea491", "#6f5045", "#2d1d18"],
  ["titanium", "#dbd5cd", "#9b9287", "#48433d"],
  ["stainlesssteel", "#edf0f0", "#abafb0", "#575d60"],
] as const;

export function paint(value?: string) {
  const id = key(value)
    .replace("gray", "grey")
    .replace(/(metallic|multicoat)$/, "");
  return paints.find(([aliases]) => aliases.split(" ").includes(id));
}

export function rim(value?: string) {
  const id = key(value).replace("ü", "u");
  if (/^(aero18|pinwheel|photon|glider)/.test(id)) return "aero";
  if (/^(gemini|apollo|nova|crossflow|helix|tempest|cyberstream|slipstream)/.test(id))
    return "split";
  if (id.startsWith("arachnid")) return "mesh";
  if (/^(stiletto|sport|aeroturbine|performance)/.test(id)) return "sport";
  if (/^(induction|uberturbine|turbine)/.test(id)) return "turbine";
}
