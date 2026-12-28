import { useMemo, useState } from "react";
import { Binary, Film, Scale } from "lucide-react";
import { formatNumber } from "./engine";
import { MediaMathTool } from "./tools/MediaMathTool";
import { ProgrammerTool } from "./tools/ProgrammerTool";
import {
  convertTemp,
  gcd,
  TEMP_UNITS,
  UNIT_GROUPS,
  type ConverterCategory,
  type ToolTabId,
} from "./tools/shared";
import { UnitConverterTool } from "./tools/UnitConverterTool";

export function ToolsPanel() {
  const [activeTool, setActiveTool] = useState<ToolTabId>("programmer");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1100);
  };

  // 1. Programmer / Bitwise state
  const [bitWidth, setBitWidth] = useState<8 | 16 | 32>(16);
  const [progVal, setProgVal] = useState<number>(255);
  const [maskInput, setMaskInput] = useState<string>("0x0F");

  const mask = bitWidth === 32 ? 0xffffffff : (1 << bitWidth) - 1;
  const maskedVal = (progVal & mask) >>> 0;

  const signedVal = useMemo(() => {
    const signBit = 1 << (bitWidth - 1);
    if (bitWidth === 32) return maskedVal | 0;
    return (maskedVal & signBit) !== 0 ? maskedVal - (1 << bitWidth) : maskedVal;
  }, [maskedVal, bitWidth]);

  const parsedB = useMemo(() => {
    const trimmed = maskInput.trim();
    if (!trimmed) return 0;
    const n = /^0x/i.test(trimmed)
      ? parseInt(trimmed.slice(2), 16)
      : /^0b/i.test(trimmed)
      ? parseInt(trimmed.slice(2), 2)
      : parseInt(trimmed, 10);
    return Number.isNaN(n) ? 0 : (n & mask) >>> 0;
  }, [maskInput, mask]);

  const setFromBase = (raw: string, radix: 16 | 10 | 8 | 2) => {
    const cleaned = raw.replace(/[\s_]/g, "");
    if (!cleaned) {
      setProgVal(0);
      return;
    }
    const parsed = parseInt(cleaned, radix);
    if (!Number.isNaN(parsed)) {
      setProgVal((parsed & mask) >>> 0);
    }
  };

  const toggleBit = (bitIndex: number) => {
    setProgVal(((maskedVal ^ (1 << bitIndex)) & mask) >>> 0);
  };

  const bitIndices = useMemo(
    () => Array.from({ length: bitWidth }, (_, i) => bitWidth - 1 - i),
    [bitWidth]
  );

  const hexStr = maskedVal.toString(16).toUpperCase();
  const decStr = maskedVal.toString(10);
  const octStr = maskedVal.toString(8);
  const binStr = maskedVal.toString(2).padStart(bitWidth, "0");

  // 2. Unit converter state
  const [unitCat, setUnitCat] = useState<ConverterCategory>("data");
  const [unitAmount, setUnitAmount] = useState("1024");
  const [fromUnit, setFromUnit] = useState("MB");
  const [toUnit, setToUnit] = useState("GiB");

  const unitList = useMemo(
    () => (unitCat === "temp" ? TEMP_UNITS : UNIT_GROUPS[unitCat]),
    [unitCat]
  );

  const handleCategoryChange = (next: ConverterCategory) => {
    setUnitCat(next);
    if (next === "temp") {
      setFromUnit("C");
      setToUnit("F");
      setUnitAmount("24");
    } else {
      const list = UNIT_GROUPS[next];
      setFromUnit(list[1]?.id ?? list[0].id);
      setToUnit(list[2]?.id ?? list[0].id);
      setUnitAmount("1");
    }
  };

  const allUnitConversions = useMemo(() => {
    const num = Number(unitAmount);
    if (Number.isNaN(num)) {
      return unitList.map((u) => ({ ...u, formatted: "—", raw: "" }));
    }
    if (unitCat === "temp") {
      return TEMP_UNITS.map((u) => {
        const val = convertTemp(num, fromUnit, u.id);
        return {
          ...u,
          formatted: formatNumber(val, { grouping: true, maxDecimals: 4 }),
          raw: formatNumber(val, { grouping: false, maxDecimals: 6 }),
        };
      });
    }
    const list = UNIT_GROUPS[unitCat];
    const fromDef = list.find((u) => u.id === fromUnit) ?? list[0];
    return list.map((u) => {
      const val = (num * fromDef.factor) / u.factor;
      return {
        ...u,
        formatted: formatNumber(val, { grouping: true, maxDecimals: 6 }),
        raw: formatNumber(val, { grouping: false, maxDecimals: 8 }),
      };
    });
  }, [unitAmount, unitCat, fromUnit, unitList]);

  const primaryUnitResult =
    allUnitConversions.find((u) => u.id === toUnit)?.formatted ?? "—";

  // 3. Creator / Media Specs state
  const [resW, setResW] = useState("1920");
  const [resH, setResH] = useState("1080");
  const [targetW, setTargetW] = useState("1280");
  const [bitrateMbps, setBitrateMbps] = useState("8");
  const [durationSec, setDurationSec] = useState("120");
  const [targetMb, setTargetMb] = useState("25");
  const [fps, setFps] = useState("60");

  const mediaCalc = useMemo(() => {
    const w = Math.max(1, Number(resW) || 1);
    const h = Math.max(1, Number(resH) || 1);
    const tw = Math.max(1, Number(targetW) || 1);
    const g = gcd(w, h);
    const scaledH = Math.round((tw * h) / w);
    const mp = (w * h) / 1e6;

    const mbps = Math.max(0, Number(bitrateMbps) || 0);
    const dur = Math.max(1, Number(durationSec) || 1);
    const estMB = (mbps * dur) / 8;
    const tMb = Math.max(0.1, Number(targetMb) || 0.1);
    const recMbps = (tMb * 8) / dur;

    const fpsNum = Math.max(1, Number(fps) || 1);
    const msPerFrame = 1000 / fpsNum;
    const totalFrames = Math.round(dur * fpsNum);
    const shutterDen = Math.round(fpsNum * 2);

    // Aspect preview box dimensions (fit inside 168x108)
    const ratio = w / h;
    let boxW = 160;
    let boxH = Math.round(boxW / ratio);
    if (boxH > 100) {
      boxH = 100;
      boxW = Math.round(boxH * ratio);
    }

    return {
      ratio: `${Math.round(w / g)}:${Math.round(h / g)}`,
      decimalRatio: formatNumber(ratio, { maxDecimals: 3 }),
      scaledH,
      mp: formatNumber(mp, { maxDecimals: 2 }),
      totalPx: formatNumber(w * h, { grouping: true }),
      estMB: formatNumber(estMB, { grouping: true, maxDecimals: 2 }),
      estGB: formatNumber(estMB / 1024, { maxDecimals: 3 }),
      recMbps: formatNumber(recMbps, { maxDecimals: 2 }),
      msPerFrame: formatNumber(msPerFrame, { maxDecimals: 2 }),
      totalFrames: formatNumber(totalFrames, { grouping: true }),
      shutter: `1/${shutterDen}s`,
      boxW: Math.max(28, boxW),
      boxH: Math.max(28, boxH),
    };
  }, [resW, resH, targetW, bitrateMbps, durationSec, targetMb, fps]);

  const toolItems: {
    id: ToolTabId;
    code: string;
    title: string;
    preview: string;
    icon: typeof Binary;
  }[] = [
    {
      id: "programmer",
      code: "01",
      title: "Programmer & Bitwise",
      preview: `0x${hexStr} · ${decStr}`,
      icon: Binary,
    },
    {
      id: "units",
      code: "02",
      title: "Unit Converter",
      preview: `${unitAmount || "0"} ${fromUnit} → ${primaryUnitResult} ${toUnit}`,
      icon: Scale,
    },
    {
      id: "media",
      code: "03",
      title: "Studio Media Math",
      preview: `${mediaCalc.ratio} · ${mediaCalc.estMB} MB`,
      icon: Film,
    },
  ];

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Left Master Tool Rail (matches Graph's clean split-pane weight) */}
      <aside
        className="w-[252px] shrink-0 border-r flex flex-col overflow-hidden select-none"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <div
          className="px-3.5 py-2.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--rule)" }}
        >
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            UTILITIES (03)
          </span>
          <span
            className="font-mono-tech text-[9px]"
            style={{ color: "var(--ink-faint)" }}
          >
            TOOLS
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {toolItems.map((item) => {
            const Icon = item.icon;
            const active = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTool(item.id)}
                className="w-full p-2.5 rounded-[2px] border text-left transition-colors cursor-pointer space-y-1 relative"
                style={{
                  backgroundColor: active
                    ? "var(--bg-elevated)"
                    : "transparent",
                  borderColor: active ? "var(--rule-strong)" : "var(--rule)",
                }}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px]"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="font-mono-tech text-[9.5px] shrink-0"
                      style={{
                        color: active ? "var(--accent)" : "var(--ink-faint)",
                      }}
                    >
                      {item.code}
                    </span>
                    <Icon
                      className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                      style={{
                        color: active
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                      }}
                    />
                    <span
                      className="text-[12px] truncate"
                      style={{
                        color: active
                          ? "var(--ink-primary)"
                          : "var(--ink-secondary)",
                        fontWeight: active ? 400 : 300,
                      }}
                    >
                      {item.title}
                    </span>
                  </div>
                </div>
                <div
                  className="pl-[26px] font-mono-tech text-[10px] truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {item.preview}
                </div>
              </button>
            );
          })}
        </div>

        <div
          className="px-3.5 py-2.5 border-t font-mono-tech text-[9.5px]"
          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
        >
          CLICK ANY VALUE TO COPY
        </div>
      </aside>

      {/* Right Full-Bleed Detail Stage */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {activeTool === "programmer" && (
          <ProgrammerTool
            bitWidth={bitWidth}
            setBitWidth={setBitWidth}
            progVal={progVal}
            setProgVal={setProgVal}
            maskInput={maskInput}
            setMaskInput={setMaskInput}
            mask={mask}
            maskedVal={maskedVal}
            signedVal={signedVal}
            parsedB={parsedB}
            bitIndices={bitIndices}
            hexStr={hexStr}
            decStr={decStr}
            octStr={octStr}
            binStr={binStr}
            copiedKey={copiedKey}
            copyText={copyText}
            setFromBase={setFromBase}
            toggleBit={toggleBit}
          />
        )}

        {activeTool === "units" && (
          <UnitConverterTool
            unitCat={unitCat}
            unitAmount={unitAmount}
            setUnitAmount={setUnitAmount}
            fromUnit={fromUnit}
            setFromUnit={setFromUnit}
            toUnit={toUnit}
            setToUnit={setToUnit}
            unitList={unitList}
            allUnitConversions={allUnitConversions}
            primaryUnitResult={primaryUnitResult}
            copiedKey={copiedKey}
            copyText={copyText}
            handleCategoryChange={handleCategoryChange}
          />
        )}

        {activeTool === "media" && (
          <MediaMathTool
            resW={resW}
            setResW={setResW}
            resH={resH}
            setResH={setResH}
            targetW={targetW}
            setTargetW={setTargetW}
            bitrateMbps={bitrateMbps}
            setBitrateMbps={setBitrateMbps}
            durationSec={durationSec}
            setDurationSec={setDurationSec}
            targetMb={targetMb}
            setTargetMb={setTargetMb}
            fps={fps}
            setFps={setFps}
            mediaCalc={mediaCalc}
            copiedKey={copiedKey}
            copyText={copyText}
          />
        )}
      </div>
    </div>
  );
}
