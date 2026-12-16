import type { DayOption } from "@/components/ui/day-picker.client";
import type { TimeSlotGroup } from "@/components/ui/time-slot-picker.client";

/** Fake data for the mockups only. Nothing here comes from a club API. */

export const DAYS: DayOption[] = [
  {
    value: "2026-12-16",
    weekday: "Wed",
    day: "16",
    fullLabel: "Wednesday, December 16",
  },
  {
    value: "2026-12-17",
    weekday: "Thu",
    day: "17",
    fullLabel: "Thursday, December 17",
  },
  {
    value: "2026-12-18",
    weekday: "Fri",
    day: "18",
    fullLabel: "Friday, December 18",
  },
  {
    value: "2026-12-19",
    weekday: "Sat",
    day: "19",
    fullLabel: "Saturday, December 19",
  },
  {
    value: "2026-12-20",
    weekday: "Sun",
    day: "20",
    fullLabel: "Sunday, December 20",
  },
  {
    value: "2026-12-21",
    weekday: "Mon",
    day: "21",
    fullLabel: "Monday, December 21",
  },
  {
    value: "2026-12-22",
    weekday: "Tue",
    day: "22",
    fullLabel: "Tuesday, December 22",
  },
];

export const TIME_GROUPS: TimeSlotGroup[] = [
  {
    label: "Morning",
    slots: [
      {
        id: "0700-60",
        label: "7:00–8:00 AM",
        startLabel: "7:00 AM",
        durationMinutes: 60,
      },
      {
        id: "0800-60",
        label: "8:00–9:00 AM",
        startLabel: "8:00 AM",
        durationMinutes: 60,
      },
      {
        id: "0900-90",
        label: "9:00–10:30 AM",
        startLabel: "9:00 AM",
        durationMinutes: 90,
      },
      {
        id: "1030-60",
        label: "10:30–11:30 AM",
        startLabel: "10:30 AM",
        durationMinutes: 60,
      },
    ],
  },
  {
    label: "Afternoon",
    slots: [
      {
        id: "1300-60",
        label: "1:00–2:00 PM",
        startLabel: "1:00 PM",
        durationMinutes: 60,
      },
      {
        id: "1500-60",
        label: "3:00–4:00 PM",
        startLabel: "3:00 PM",
        durationMinutes: 60,
      },
    ],
  },
  {
    label: "Evening",
    slots: [
      {
        id: "1800-60",
        label: "6:00–7:00 PM",
        startLabel: "6:00 PM",
        durationMinutes: 60,
      },
      {
        id: "1900-90",
        label: "7:00–8:30 PM",
        startLabel: "7:00 PM",
        durationMinutes: 90,
      },
    ],
  },
];

export const NEAREST_TIMES: TimeSlotGroup[] = [
  {
    label: "Nearest open times",
    slots: [
      {
        id: "0800-60",
        label: "8:00–9:00 AM",
        startLabel: "8:00 AM",
        durationMinutes: 60,
      },
      {
        id: "1030-60",
        label: "10:30–11:30 AM",
        startLabel: "10:30 AM",
        durationMinutes: 60,
      },
      {
        id: "1300-60",
        label: "1:00–2:00 PM",
        startLabel: "1:00 PM",
        durationMinutes: 60,
      },
    ],
  },
];

export const CHOSEN = {
  sport: "tennis",
  dateLabel: "Wednesday, December 16",
  timeLabel: "9:00–10:30 AM",
} as const;
