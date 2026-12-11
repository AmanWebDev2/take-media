/**
 * Adapted from Ruixen UI UrlInput, Copyright (c) 2025 Ruixen UI.
 * https://ruixen.com/r/url-input.json
 * MIT license: ./LICENSE.md. Controlled state, native labels and app paste handling
 * replace the demo's sound, favicon requests and entrance animation.
 */
import type { ComponentProps, ReactNode, Ref } from "react"

export function UrlInput({
  inputRef,
  icon,
  trailingAction,
  invalid,
  ...props
}: Omit<ComponentProps<"input">, "type"> & {
  inputRef: Ref<HTMLInputElement>
  icon: ReactNode
  trailingAction: ReactNode
  invalid?: boolean
}) {
  return (
    <div className={invalid ? "link-input-wrap has-error" : "link-input-wrap"}>
      <span className="url-input-symbol" aria-hidden="true">
        {icon}
      </span>
      <input {...props} ref={inputRef} type="text" />
      {trailingAction}
    </div>
  )
}
