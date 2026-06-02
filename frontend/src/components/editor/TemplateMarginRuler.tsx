import React, { useCallback, useMemo, useRef } from "react";

export const TEMPLATE_WRITABLE_WIDTH_MM = 160;

export type TemplateParagraphIndentMm = {
  left: number;
  firstLine: number;
};

const MIN_LEFT_MM = 0;
const MAX_LEFT_MM = 80;
const MIN_FIRST_LINE_MM = -30;
const MAX_FIRST_LINE_MM = 60;

type Props = {
  pageWidthMm?: number;
  indent: TemplateParagraphIndentMm;
  onIndentChange: (indent: TemplateParagraphIndentMm) => void;
  disabled?: boolean;
};

export const TemplateMarginRuler: React.FC<Props> = ({
  pageWidthMm = TEMPLATE_WRITABLE_WIDTH_MM,
  indent,
  onIndentChange,
  disabled = false,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);

  const mmToPercent = (mm: number) => (mm / pageWidthMm) * 100;

  const startDrag = useCallback(
    (side: "left" | "firstLine") => (e: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled || !trackRef.current) return;
      e.preventDefault();
      (e.target as HTMLButtonElement).setPointerCapture(e.pointerId);

      const track = trackRef.current;

      const onMove = (ev: PointerEvent) => {
        const rect = track.getBoundingClientRect();
        const x = ev.clientX - rect.left;
        const ratio = Math.max(0, Math.min(1, x / rect.width));
        const mm = ratio * pageWidthMm;

        if (side === "left") {
          const left = Math.max(MIN_LEFT_MM, Math.min(mm, MAX_LEFT_MM));
          onIndentChange({ left, firstLine: indent.firstLine });
          return;
        }

        const firstLine = Math.max(
          MIN_FIRST_LINE_MM,
          Math.min(mm - indent.left, MAX_FIRST_LINE_MM),
        );
        onIndentChange({ left: indent.left, firstLine });
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [disabled, indent, onIndentChange, pageWidthMm],
  );

  const ticks = useMemo(() => {
    const items: React.ReactNode[] = [];
    const maxCm = Math.floor(pageWidthMm / 10);

    for (let cm = 0; cm <= maxCm; cm += 1) {
      const leftPct = (cm * 10) / pageWidthMm * 100;
      items.push(
        <span
          key={`cm-${cm}`}
          className="template-margin-ruler__tick template-margin-ruler__tick--major"
          style={{ left: `${leftPct}%` }}
        >
          {cm > 0 ? cm : null}
        </span>,
      );

      if (cm < maxCm) {
        const halfPct = (cm * 10 + 5) / pageWidthMm * 100;
        items.push(
          <span
            key={`half-${cm}`}
            className="template-margin-ruler__tick template-margin-ruler__tick--minor"
            style={{ left: `${halfPct}%` }}
          />,
        );
      }
    }

    return items;
  }, [pageWidthMm]);

  const leftAbs = indent.left;
  const firstLineAbs = Math.max(
    0,
    Math.min(pageWidthMm, indent.left + indent.firstLine),
  );

  return (
    <div className="template-margin-ruler-wrap" aria-hidden={disabled}>
      <div ref={trackRef} className="template-margin-ruler__track">
        <div
          className="template-margin-ruler__shade template-margin-ruler__shade--left"
          style={{ width: `${mmToPercent(leftAbs)}%` }}
        />
        <div
          className="template-margin-ruler__writable"
          style={{
            left: `${mmToPercent(leftAbs)}%`,
            right: "0%",
          }}
        />
        {ticks}
        <button
          type="button"
          className="template-margin-ruler__handle template-margin-ruler__handle--leftIndent"
          style={{ left: `${mmToPercent(leftAbs)}%` }}
          disabled={disabled}
          onPointerDown={startDrag("left")}
          aria-label="Thụt lề trái"
          title="Kéo để chỉnh thụt lề trái"
        />
        <button
          type="button"
          className="template-margin-ruler__handle template-margin-ruler__handle--firstLine"
          style={{ left: `${mmToPercent(firstLineAbs)}%` }}
          disabled={disabled}
          onPointerDown={startDrag("firstLine")}
          aria-label="Thụt đầu dòng"
          title="Kéo để chỉnh thụt đầu dòng"
        />
      </div>
      <div className="template-margin-ruler__legend">
        <span>Thụt trái đoạn: {indent.left.toFixed(0)} mm</span>
        <span>Đầu dòng: {indent.firstLine.toFixed(0)} mm</span>
      </div>
    </div>
  );
};

export default TemplateMarginRuler;
