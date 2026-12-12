import { crc32 } from "node:zlib";
import { expect, test } from "vite-plus/test";
import { artwork } from "../src/art.ts";
import { carName, Fleet } from "../src/fleet.ts";
import { readings } from "../src/snapshot.ts";
import { view } from "../src/views.ts";

test("each reported model has its own silhouette, independent of paint and wheels", () => {
  const models = ["S", "3", "X", "Y", "Cybertruck"];
  const pictures = models.map((model) => artwork({ model }));
  expect(pictures.every(Boolean)).toBe(true);
  expect(new Set(pictures).size).toBe(5);
  for (const [i, model] of ["Model S", "model_3", "MX", "model-y", "CyberTruck"].entries()) {
    expect(artwork({ model })).toBe(pictures[i]);
    expect(carName({ id: "2", data: { model } })).toBe(
      i === 4 ? "Cybertruck" : "Model " + models[i],
    );
  }
});

test("missing and unsupported model values never select a car by name, range or wheels", () => {
  for (const model of [undefined, "", "unknown", "Model Z", "3 or Y", "constructor"]) {
    expect(
      artwork({
        model,
        display_name: "Model S",
        rated_battery_range_km: "310",
        wheel_type: "Gemini19",
        exterior_color: "UltraRed",
      }),
    ).toBeUndefined();
  }
});

test("paint codes and names agree, with neutral shading for unrecognized paint", () => {
  const car = (exterior_color?: string) => artwork({ model: "Y", exterior_color });
  const colors = [
    ["PMNG", "Midnight Silver Metallic"],
    ["PPSW", "PearlWhiteMultiCoat"],
    ["PPSB", "DeepBlue"],
    ["PN00", "Quicksilver"],
    ["PN01", "Stealth Gray"],
    ["PR01", "UltraRed"],
    ["PR00", "MidnightCherryRed"],
    ["PB01", "GlacierBlue"],
  ];
  for (const [code, name] of colors) expect(car(code)).toBe(car(name));
  expect(new Set(colors.map(([code]) => car(code))).size).toBe(colors.length);
  expect(car("retired")).toBe(car());
  expect(car("silver")).not.toBe(car());
  expect(car('red"/><script>')).toBe(car());
});

test("reported wheel families and diameters control rim finish, unknown wheels retain the base design", () => {
  const car = (wheel_type?: string) => artwork({ model: "3", wheel_type });
  expect(car("Pinwheel18CapKit")).toBe(car("Aero18"));
  expect(car("Überturbine21")).toBe(car("Uberturbine21"));
  expect(car("unknown21")).toBe(car());
  const wheels = ["Pinwheel18", "Gemini19", "Sport19", "Induction20", "Turbine22", "Arachnid21"];
  expect(new Set(wheels.map(car)).size).toBe(wheels.length);
});

test("all surfaces follow late, cached and cleared model messages per vehicle", () => {
  const fleet = new Fleet("", false, () => {});
  fleet.reset("connected");
  const send = (field: string, value: string, id = "1") =>
    fleet.receive(fleet.prefix + id + "/" + field, value, true);
  send("rated_battery_range_km", "310");
  send("exterior_color", "DeepBlue");
  const render = () => view(fleet, false, false);
  const compact = render();
  expect(JSON.stringify(compact.widget)).toContain("Rated range");
  send("model", "S");
  const picture = artwork({ model: "S", exterior_color: "DeepBlue" })!;
  const full = render();
  for (const surface of [full.panel, ...Object.values(full.widget)])
    expect(JSON.stringify(surface)).toContain(picture);
  expect(full.panel.props.preferredHeight).toBeGreaterThan(
    Number(compact.panel.props.preferredHeight),
  );
  send("model", "X", "2");
  send("wheel_type", "Arachnid21");
  fleet.reset("connected");
  expect(artwork(readings(fleet.car!))).toBe(
    artwork({ model: "S", exterior_color: "DeepBlue", wheel_type: "Arachnid21" }),
  );
  send("exterior_color", "UltraRed");
  send("model", "Y");
  expect(readings(fleet.car!)).toEqual({
    model: "Y",
    exterior_color: "UltraRed",
    rated_battery_range_km: "310",
  });
  send("model", "Model Y");
  expect(readings(fleet.car!).exterior_color).toBe("UltraRed");
  send("model", "3");
  expect(readings(fleet.car!).exterior_color).toBeUndefined();
  fleet.reset("connected");
  send("model", "nil");
  expect(render().panel.props.preferredHeight).toBe(compact.panel.props.preferredHeight);
  expect(render().tray.title).toBe("310 km");
  expect(readings(fleet.cars.get("2")!)).toEqual({ model: "X" });
});

test("all five local illustrations produce valid palettes across paint and wheel changes", () => {
  for (const model of ["S", "3", "X", "Y", "Cybertruck"]) {
    for (const exterior_color of [undefined, "DeepBlue", "PearlWhite", "UltraRed"]) {
      const src = artwork({ model, exterior_color, wheel_type: "Gemini19" })!;
      expect(src.startsWith("data:image/png;base64,")).toBe(true);
      const png = Buffer.from(src.split(",")[1], "base64");
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png[25]).toBe(3);
      const tag = png.indexOf("PLTE");
      const end = tag + 4 + png.readUInt32BE(tag - 4);
      expect(crc32(png.subarray(tag, end))).toBe(png.readUInt32BE(end));
      // A neutral rendering must not expose any of the blue alloy mask.
      if (!exterior_color) {
        for (let i = tag + 4; i < end; i += 3) {
          if (png[i + 2] - png[i] > 80) throw new Error("Unexpected blue in " + model);
        }
      }
    }
  }
});
