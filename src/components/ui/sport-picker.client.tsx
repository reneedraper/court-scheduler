"use client";

import {
  ToggleButton,
  ToggleButtonGroup,
  type Key,
} from "react-aria-components";
import { SPORTS, SPORT_LABEL, type Sport } from "./sport";

type SportPickerProps = {
  defaultSport?: Sport;
  onSportChange?: (sport: Sport) => void;
};

export function SportPicker({
  defaultSport = "tennis",
  onSportChange,
}: SportPickerProps) {
  return (
    <ToggleButtonGroup
      aria-label="Sport"
      selectionMode="single"
      disallowEmptySelection
      defaultSelectedKeys={[defaultSport]}
      onSelectionChange={(keys: Set<Key>) => {
        const [sport] = keys;
        if (sport) onSportChange?.(sport as Sport);
      }}
      className="inline-flex rounded-court border-2 border-line p-1"
    >
      {SPORTS.map((sport) => (
        <ToggleButton
          key={sport}
          id={sport}
          className="min-h-11 cursor-default rounded-[2px] px-5 font-display text-lg font-bold tracking-wide text-line uppercase transition-colors hover:bg-line/10 selected:bg-line selected:text-ink"
        >
          {SPORT_LABEL[sport]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
