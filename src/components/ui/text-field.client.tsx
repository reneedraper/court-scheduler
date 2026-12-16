"use client";

import {
  FieldError,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from "react-aria-components";
import { fieldStyles } from "./field-styles";

export type TextFieldProps = Omit<AriaTextFieldProps, "className"> & {
  label: string;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
  className?: string;
};

export function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  className,
  ...props
}: TextFieldProps) {
  const styles = fieldStyles();
  return (
    <AriaTextField {...props} className={styles.root({ className })}>
      <Label className={styles.label()}>{label}</Label>
      <Input placeholder={placeholder} className={styles.input()} />
      {description ? (
        <Text slot="description" className={styles.description()}>
          {description}
        </Text>
      ) : null}
      <FieldError className={styles.error()}>{errorMessage}</FieldError>
    </AriaTextField>
  );
}
