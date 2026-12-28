export type ToolTabId = "programmer" | "units" | "media";
export type ConverterCategory = "data" | "length" | "mass" | "time" | "temp";

export interface UnitDef {
  id: string;
  label: string;
  factor: number; // multiplier to base unit
}

export const UNIT_GROUPS: Record<Exclude<ConverterCategory, "temp">, UnitDef[]> = {
  data: [
    { id: "B", label: "Bytes (B)", factor: 1 },
    { id: "KB", label: "Kilobytes (KB)", factor: 1e3 },
    { id: "MB", label: "Megabytes (MB)", factor: 1e6 },
    { id: "GB", label: "Gigabytes (GB)", factor: 1e9 },
    { id: "TB", label: "Terabytes (TB)", factor: 1e12 },
    { id: "KiB", label: "Kibibytes (KiB)", factor: 1024 },
    { id: "MiB", label: "Mebibytes (MiB)", factor: 1024 ** 2 },
    { id: "GiB", label: "Gibibytes (GiB)", factor: 1024 ** 3 },
  ],
  length: [
    { id: "mm", label: "Millimeters (mm)", factor: 0.001 },
    { id: "cm", label: "Centimeters (cm)", factor: 0.01 },
    { id: "m", label: "Meters (m)", factor: 1 },
    { id: "km", label: "Kilometers (km)", factor: 1000 },
    { id: "in", label: "Inches (in)", factor: 0.0254 },
    { id: "ft", label: "Feet (ft)", factor: 0.3048 },
    { id: "mi", label: "Miles (mi)", factor: 1609.344 },
  ],
  mass: [
    { id: "mg", label: "Milligrams (mg)", factor: 0.001 },
    { id: "g", label: "Grams (g)", factor: 1 },
    { id: "kg", label: "Kilograms (kg)", factor: 1000 },
    { id: "oz", label: "Ounces (oz)", factor: 28.349523125 },
    { id: "lb", label: "Pounds (lb)", factor: 453.59237 },
  ],
  time: [
    { id: "ms", label: "Milliseconds (ms)", factor: 0.001 },
    { id: "s", label: "Seconds (s)", factor: 1 },
    { id: "min", label: "Minutes (min)", factor: 60 },
    { id: "hr", label: "Hours (hr)", factor: 3600 },
    { id: "day", label: "Days (d)", factor: 86400 },
  ],
};

export const TEMP_UNITS = [
  { id: "C", label: "Celsius (°C)" },
  { id: "F", label: "Fahrenheit (°F)" },
  { id: "K", label: "Kelvin (K)" },
];

export const RES_PRESETS = [
  { label: "4K UHD", w: "3840", h: "2160" },
  { label: "1440p", w: "2560", h: "1440" },
  { label: "1080p", w: "1920", h: "1080" },
  { label: "9:16", w: "1080", h: "1920" },
  { label: "1:1", w: "1080", h: "1080" },
];

export const FPS_PRESETS = ["23.976", "24", "30", "60", "120"];

export function convertTemp(value: number, from: string, to: string): number {
  let c = value;
  if (from === "F") c = ((value - 32) * 5) / 9;
  else if (from === "K") c = value - 273.15;

  if (to === "F") return (c * 9) / 5 + 32;
  if (to === "K") return c + 273.15;
  return c;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function LabeledNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span
        className="block font-mono-tech text-[9px] tracking-[0.12em]"
        style={{ color: "var(--ink-faint)" }}
      >
        {label}
      </span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[12px] outline-none"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--rule)",
          color: "var(--ink-primary)",
        }}
      />
    </label>
  );
}

export function ReadoutRow({
  label,
  value,
  accent = false,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  accent?: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-left"
      style={{ borderColor: "var(--rule)" }}
      title="Click to copy"
    >
      <span className="text-[10px]" style={{ color: "var(--ink-muted)" }}>
        {label}
      </span>
      <span
        style={{
          color: copied || accent ? "var(--accent)" : "var(--ink-primary)",
        }}
      >
        {copied ? "COPIED" : value}
      </span>
    </button>
  );
}

