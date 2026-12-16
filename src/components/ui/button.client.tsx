"use client";

import {
  Button as AriaButton,
  composeRenderProps,
  type ButtonProps as AriaButtonProps,
} from "react-aria-components";
import { buttonStyles, type ButtonStyleProps } from "./button-styles";

export type ButtonProps = AriaButtonProps & ButtonStyleProps;

export function Button({
  variant,
  size,
  fullWidth,
  className,
  ...props
}: ButtonProps) {
  return (
    <AriaButton
      {...props}
      className={composeRenderProps(className, (className) =>
        buttonStyles({ variant, size, fullWidth, className }),
      )}
    />
  );
}
