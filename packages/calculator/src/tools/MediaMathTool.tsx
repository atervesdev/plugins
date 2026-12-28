import { FPS_PRESETS, LabeledNum, ReadoutRow, RES_PRESETS } from "./shared";

export interface MediaCalcMetrics {
  ratio: string;
  decimalRatio: string;
  scaledH: number;
  mp: string;
  totalPx: string;
  estMB: string;
  estGB: string;
  recMbps: string;
  msPerFrame: string;
  totalFrames: string;
  shutter: string;
  boxW: number;
  boxH: number;
}

interface MediaMathToolProps {
  resW: string;
  setResW: (v: string) => void;
  resH: string;
  setResH: (v: string) => void;
  targetW: string;
  setTargetW: (v: string) => void;
  bitrateMbps: string;
  setBitrateMbps: (v: string) => void;
  durationSec: string;
  setDurationSec: (v: string) => void;
  targetMb: string;
  setTargetMb: (v: string) => void;
  fps: string;
  setFps: (v: string) => void;
  mediaCalc: MediaCalcMetrics;
  copiedKey: string | null;
  copyText: (key: string, val: string) => void;
}

export function MediaMathTool({
  resW,
  setResW,
  resH,
  setResH,
  targetW,
  setTargetW,
  bitrateMbps,
  setBitrateMbps,
  durationSec,
  setDurationSec,
  targetMb,
  setTargetMb,
  fps,
  setFps,
  mediaCalc,
  copiedKey,
  copyText,
}: MediaMathToolProps) {
  return (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Left Column: Resolution, Aspect Ratio & Blueprint Preview */}
            <div
              className="flex-1 p-6 border-r overflow-y-auto space-y-5"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-muted)" }}
                >
                  RESOLUTION &amp; ASPECT RATIO
                </span>
                <div className="flex items-center gap-1 flex-wrap">
                  {RES_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setResW(p.w);
                        setResH(p.h);
                      }}
                      className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        borderColor:
                          resW === p.w && resH === p.h
                            ? "var(--accent)"
                            : "var(--rule)",
                        color:
                          resW === p.w && resH === p.h
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visual Aspect Frame Blueprint */}
              <div
                className="h-[144px] rounded-[2px] border flex items-center justify-center relative"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <div
                  className="border flex flex-col items-center justify-center gap-0.5 transition-all duration-150"
                  style={{
                    width: mediaCalc.boxW,
                    height: mediaCalc.boxH,
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--accent-soft)",
                  }}
                >
                  <span
                    className="font-mono-tech text-[13px]"
                    style={{ color: "var(--accent)" }}
                  >
                    {mediaCalc.ratio}
                  </span>
                  <span
                    className="font-mono-tech text-[9.5px]"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {resW}×{resH}
                  </span>
                </div>
                <span
                  className="absolute bottom-2 right-3 font-mono-tech text-[9.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {mediaCalc.decimalRatio}:1 · {mediaCalc.mp} MP
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <LabeledNum label="SOURCE WIDTH" value={resW} onChange={setResW} />
                <LabeledNum label="SOURCE HEIGHT" value={resH} onChange={setResH} />
                <LabeledNum
                  label="SCALE TARGET W"
                  value={targetW}
                  onChange={setTargetW}
                />
              </div>

              <div
                className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <ReadoutRow
                  label="SCALED DIMENSIONS"
                  value={`${targetW} × ${mediaCalc.scaledH} px`}
                  accent
                  copied={copiedKey === "scaled"}
                  onCopy={() =>
                    copyText("scaled", `${targetW}x${mediaCalc.scaledH}`)
                  }
                />
                <ReadoutRow
                  label="TOTAL PIXELS"
                  value={`${mediaCalc.totalPx} (${mediaCalc.mp} MP)`}
                  copied={copiedKey === "px"}
                  onCopy={() => copyText("px", mediaCalc.totalPx)}
                />
              </div>
            </div>

            {/* Right Column: Bitrate, File Size & Frame Timing */}
            <div className="flex-1 p-6 overflow-y-auto space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-muted)" }}
                >
                  BITRATE, FILE SIZE &amp; FPS
                </span>
                <div className="flex items-center gap-1">
                  {[
                    { label: "8 MB", mb: "8" },
                    { label: "25 MB", mb: "25" },
                    { label: "50 MB", mb: "50" },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setTargetMb(p.mb)}
                      className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        borderColor:
                          targetMb === p.mb ? "var(--accent)" : "var(--rule)",
                        color:
                          targetMb === p.mb
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <LabeledNum
                  label="BITRATE (MBPS)"
                  value={bitrateMbps}
                  onChange={setBitrateMbps}
                />
                <LabeledNum
                  label="DURATION (SEC)"
                  value={durationSec}
                  onChange={setDurationSec}
                />
                <LabeledNum
                  label="TARGET SIZE (MB)"
                  value={targetMb}
                  onChange={setTargetMb}
                />
              </div>

              <div
                className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <ReadoutRow
                  label="ESTIMATED FILE SIZE"
                  value={`${mediaCalc.estMB} MB (${mediaCalc.estGB} GB)`}
                  accent
                  copied={copiedKey === "mb"}
                  onCopy={() => copyText("mb", mediaCalc.estMB)}
                />
                <ReadoutRow
                  label={`BITRATE FOR ${targetMb} MB`}
                  value={`${mediaCalc.recMbps} Mbps`}
                  copied={copiedKey === "rec"}
                  onCopy={() => copyText("rec", mediaCalc.recMbps)}
                />
              </div>

              {/* Frame Timing */}
              <div
                className="pt-4 border-t space-y-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    FRAME TIMING
                  </span>
                  <div className="flex items-center gap-1">
                    {FPS_PRESETS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFps(f)}
                        className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor:
                            fps === f ? "var(--accent)" : "var(--rule)",
                          color:
                            fps === f ? "var(--accent)" : "var(--ink-muted)",
                        }}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule)",
                  }}
                >
                  <ReadoutRow
                    label="FRAME DURATION"
                    value={`${mediaCalc.msPerFrame} ms / frame`}
                    copied={copiedKey === "ms"}
                    onCopy={() => copyText("ms", mediaCalc.msPerFrame)}
                  />
                  <ReadoutRow
                    label="TOTAL FRAMES"
                    value={mediaCalc.totalFrames}
                    copied={copiedKey === "frames"}
                    onCopy={() => copyText("frames", mediaCalc.totalFrames)}
                  />
                  <ReadoutRow
                    label="180° SHUTTER RULE"
                    value={mediaCalc.shutter}
                    copied={copiedKey === "shutter"}
                    onCopy={() => copyText("shutter", mediaCalc.shutter)}
                  />
                </div>
              </div>
            </div>
          </div>
  );
}
