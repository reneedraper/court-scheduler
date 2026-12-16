"use client";

import {
  ToggleButton,
  ToggleButtonGroup,
  type Key,
} from "react-aria-components";
import { SPORTS, SPORT_LABEL, type Sport } from "./sport";

type SportPickerProps = {
  /** Controlled: the selected sport. Leave out to let the picker keep it. */
  sport?: Sport;
  defaultSport?: Sport;
  onSportChange?: (sport: Sport) => void;
};

export function SportPicker({
  sport,
  defaultSport = "tennis",
  onSportChange,
}: SportPickerProps) {
  return (
    <ToggleButtonGroup
      aria-label="Sport"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={sport ? [sport] : undefined}
      defaultSelectedKeys={[defaultSport]}
      onSelectionChange={(keys: Set<Key>) => {
        const [next] = keys;
        if (next) onSportChange?.(next as Sport);
      }}
      className="inline-flex rounded-court border-2 border-line p-1"
    >
      {SPORTS.map((option) => (
        <ToggleButton
          key={option}
          id={option}
          className="min-h-11 cursor-default rounded-[2px] px-5 font-display text-lg font-bold tracking-wide text-line uppercase transition-colors hover:bg-line/10 selected:bg-line selected:text-ink"
        >
          {SPORT_LABEL[option]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
