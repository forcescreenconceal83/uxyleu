// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { useEffect } from "react";

// Chrome shows the focus ring again as soon as any key is pressed, so a click
// on "Run details" followed by a desk shortcut ("[" or "]") ringed the button.
// The ring follows how focus arrived instead: a pointer press hides it
// (data-pointer on <html>, see globals.css) until Tab moves focus.
export function FocusIntent() {
  useEffect(() => {
    const root = document.documentElement;
    const pointer = () => root.setAttribute("data-pointer", "");
    const key = (e: KeyboardEvent) => {
      if (e.key === "Tab") root.removeAttribute("data-pointer");
    };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", key, true);
    };
  }, []);
  return null;
}
