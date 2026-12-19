"use client";

import { useEffect } from "react";

export default function ConsoleSignature() {
  useEffect(() => {
    console.log("%cmidflow.%c  made by Prafulla Shrestha", "font:800 28px Archivo,Arial,sans-serif;color:#17150F", "font:12px ui-monospace,monospace;color:#B83A0A");
  }, []);
  return null;
}
