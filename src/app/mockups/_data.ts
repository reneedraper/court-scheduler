import type { DayOption } from "@/components/ui/day-picker.client";
import type { TimeSlotGroup } from "@/components/ui/time-slot-picker.client";
import type { TimeChoiceGroup } from "@/features/availability/time-list";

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

/** Tennis is always 60 minutes, as in the app. */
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
        id: "0900-60",
        label: "9:00–10:00 AM",
        startLabel: "9:00 AM",
        durationMinutes: 60,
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
        id: "1900-60",
        label: "7:00–8:00 PM",
        startLabel: "7:00 PM",
        durationMinutes: 60,
      },
    ],
  },
];

/** A 45-minute pickleball time someone just missed, in Denver (UTC−7). */
export const MISSED = {
  sport: "pickleball",
  dateLabel: "Wednesday, December 16",
  timeLabel: "9:00–9:45 AM",
} as const;

function choice(start: string, end: string, label: string, startLabel: string) {
  return {
    id: `${start}/${end}`,
    label,
    startLabel,
    durationMinutes: 45,
    start,
    end,
  };
}

/** The 4 nearest open times of the same length, as the app picks them. */
export const NEAREST_TIMES: TimeChoiceGroup[] = [
  {
    partOfDay: "morning",
    label: "Nearest open times",
    slots: [
      choice(
        "2026-12-16T15:00:00Z",
        "2026-12-16T15:45:00Z",
        "8:00–8:45 AM",
        "8:00 AM",
      ),
      choice(
        "2026-12-16T15:15:00Z",
        "2026-12-16T16:00:00Z",
        "8:15–9:00 AM",
        "8:15 AM",
      ),
      choice(
        "2026-12-16T16:45:00Z",
        "2026-12-16T17:30:00Z",
        "9:45–10:30 AM",
        "9:45 AM",
      ),
      choice(
        "2026-12-16T17:00:00Z",
        "2026-12-16T17:45:00Z",
        "10:00–10:45 AM",
        "10:00 AM",
      ),
    ],
  },
];

/** The time being booked through the mockups: tennis, 60 minutes. */
export const CHOSEN = {
  sport: "tennis",
  dateLabel: "Wednesday, December 16",
  timeLabel: "9:00–10:00 AM",
} as const;

/** Where the real result screens link to, kept inside /mockups. */
export const MOCKUP_PATHS = {
  times: "/mockups/times",
  book: "/mockups/book",
  myBookings: "/mockups/my-bookings",
} as const;
