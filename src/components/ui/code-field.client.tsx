"use client";

import {
  FieldError,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
} from "react-aria-components";
import { fieldStyles } from "./field-styles";

type CodeFieldProps = {
  /** Number of digits in the one-time code. */
  length?: number;
  description?: string;
  errorMessage?: string;
  isInvalid?: boolean;
  name?: string;
  /** Focus on mount: only when the code is the one thing left to fill in. */
  autoFocus?: boolean;
};

export function CodeField({
  length = 6,
  description,
  errorMessage,
  isInvalid,
  name = "code",
  autoFocus,
}: CodeFieldProps) {
  const styles = fieldStyles();
  return (
    <AriaTextField
      name={name}
      autoFocus={autoFocus}
      isRequired
      isInvalid={isInvalid}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={length}
      pattern={`[0-9]{${length}}`}
      className={styles.root()}
    >
      <Label className={styles.label()}>Code</Label>
      <Input
        spellCheck={false}
        placeholder={"0".repeat(length)}
        className={styles.input({
          className:
            "text-center font-display text-4xl font-extrabold tracking-[0.4em] tabular-nums",
        })}
      />
      {description ? (
        <Text slot="description" className={styles.description()}>
          {description}
        </Text>
      ) : null}
      <FieldError className={styles.error()}>{errorMessage}</FieldError>
    </AriaTextField>
  );
}
