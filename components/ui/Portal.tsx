"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Pinta los hijos directamente en <body>. Necesario para capas a pantalla
 * completa dentro de secciones con animaciones: un `transform` en un padre
 * hace que `position: fixed` quede atrapado dentro de ese padre.
 */
export function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}
