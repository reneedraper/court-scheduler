"use client";

import { useState } from "react";

import { formatPhoneAsTyped, toE164 } from "@/features/identity/phone";

import { TextField, type TextFieldProps } from "./text-field.client";

export type PhoneFieldProps = Omit<
  TextFieldProps,
  "value" | "defaultValue" | "onChange" | "type" | "validate" | "inputMode"
> & {
  defaultValue?: string;
};

/**
 * A US phone field that formats as you type ("(303) 555-0142") and won't
 * submit until the number is a valid 10-digit US number. The server must
 * still check it with toE164: anything from a browser can be forged.
 *
 * Trade-off: reformatting on every change moves the caret to the end when
 * editing the middle of the number. Rare for a phone field, and simpler
 * than tracking the caret through the inserted punctuation.
 */
export function PhoneField({ defaultValue = "", ...props }: PhoneFieldProps) {
  const [value, setValue] = useState(() => formatPhoneAsTyped(defaultValue));

  return (
    <TextField
      {...props}
      type="tel"
      inputMode="tel"
      value={value}
      onChange={(next) => setValue(formatPhoneAsTyped(next))}
      validate={(current) =>
        current && !toE164(current) ? "Enter a 10-digit US number." : null
      }
    />
  );
}
