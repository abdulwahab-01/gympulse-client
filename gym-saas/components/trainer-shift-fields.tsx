"use client";

import { useState } from "react";

export type TrainingOption =
  | ""
  | "morning_pt"
  | "morning_class"
  | "evening_pt";

interface TrainerShiftFieldsProps {
  defaultOption?: string;
  defaultAmount?: string;
  compact?: boolean;
}

export function TrainerShiftFields({
  defaultOption = "",
  defaultAmount = "",
  compact = false,
}: TrainerShiftFieldsProps) {
  const initial: TrainingOption =
    defaultOption === "morning_pt" ||
    defaultOption === "morning_class" ||
    defaultOption === "evening_pt"
      ? defaultOption
      : "";

  const [option, setOption] = useState<TrainingOption>(initial);

  const inputClass = compact
    ? "w-full p-2 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
    : "w-full p-2 border rounded-lg bg-background/80 text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/40";

  return (
    <div className="space-y-2 rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-2.5">
      <div>
        <label className="block text-[11px] font-medium text-cyan-400 mb-1">
          Personal Training / Class (Separate from Gym Plan)
        </label>
        <select
          name="training_option"
          value={option}
          onChange={(e) => setOption(e.target.value as TrainingOption)}
          className={inputClass}
        >
          <option value="">None (Regular Gym Only — PT: N/A)</option>
          <option value="morning_pt">Morning — Personal Training</option>
          <option value="morning_class">Morning — Class (Group)</option>
          <option value="evening_pt">Evening — Personal Training</option>
        </select>
      </div>

      {(option === "morning_pt" || option === "evening_pt") && (
        <div>
          <label className="block text-[11px] text-muted-foreground mb-1">
            Personal Training Fee (Rs or Nil) —{" "}
            {option === "morning_pt" ? "Morning Trainer" : "Evening Trainer"}
          </label>
          <input
            name="pt_fee"
            type="text"
            autoComplete="off"
            defaultValue={defaultAmount}
            placeholder="e.g. 5000 or Nil"
            className={inputClass}
          />
        </div>
      )}

      {option === "morning_class" && (
        <div>
          <label className="block text-[11px] text-amber-400 font-medium mb-1">
            Class Fee (Rs or Nil) — Morning Group Class Only
          </label>
          <input
            name="class_fee"
            type="text"
            autoComplete="off"
            defaultValue={defaultAmount}
            placeholder="e.g. 2000 or Nil"
            className={inputClass}
          />
        </div>
      )}

      <p className="text-[10px] text-muted-foreground leading-snug">
        {option === "morning_class"
          ? "Type an amount (counts under Morning Training, not Net Profit) or type Nil."
          : option === "morning_pt"
          ? "Type an amount (counts under Morning Training, not Net Profit) or type Nil."
          : option === "evening_pt"
          ? "Type an amount (counts under Evening Training, not Net Profit) or type Nil."
          : "Leave on None if the member is not taking PT or Class."}
      </p>
    </div>
  );
}
