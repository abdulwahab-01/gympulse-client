"use client";

import { useState } from "react";

interface TrainerShiftFieldsProps {
  defaultShift?: string;
  defaultPtFee?: string;
  defaultClassFee?: string;
  compact?: boolean;
}

export function TrainerShiftFields({
  defaultShift = "",
  defaultPtFee = "",
  defaultClassFee = "",
  compact = false,
}: TrainerShiftFieldsProps) {
  const initial =
    defaultShift === "morning" || defaultShift === "evening"
      ? defaultShift
      : "";
  const [shift, setShift] = useState<string>(initial);

  const inputClass = compact
    ? "w-full p-2 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
    : "w-full p-2 border rounded-lg bg-background/80 text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/40";

  return (
    <div className="space-y-2 rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-2.5">
      <div>
        <label className="block text-[11px] font-medium text-cyan-400 mb-1">
          Gym Trainer Shift (PT & Morning Class)
        </label>
        <select
          name="trainer_shift"
          value={shift}
          onChange={(e) => setShift(e.target.value)}
          className={inputClass}
        >
          <option value="">No Trainer (Regular Gym)</option>
          <option value="morning">Morning Trainer (PT + Class)</option>
          <option value="evening">Evening Trainer (PT Only)</option>
        </select>
      </div>

      {shift !== "" && (
        <div
          className={`grid ${
            shift === "morning" ? "grid-cols-2" : "grid-cols-1"
          } gap-2`}
        >
          <div>
            <label className="block text-[11px] text-muted-foreground mb-1">
              PT Fee (Rs) — {shift === "morning" ? "Morning" : "Evening"}
            </label>
            <input
              name="pt_fee"
              type="number"
              min={0}
              defaultValue={defaultPtFee}
              placeholder="Auto / 0"
              className={inputClass}
            />
          </div>

          {shift === "morning" && (
            <div>
              <label className="block text-[11px] text-amber-400 font-medium mb-1">
                Class Fee (Morning Only)
              </label>
              <input
                name="class_fee"
                type="number"
                min={0}
                defaultValue={defaultClassFee}
                placeholder="0"
                className={inputClass}
              />
            </div>
          )}
        </div>
      )}

      {shift === "evening" && (
        <p className="text-[10px] text-muted-foreground">
          Class section is available only with <strong>Morning Trainer</strong>.
        </p>
      )}
    </div>
  );
}
