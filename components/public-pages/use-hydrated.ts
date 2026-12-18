import { useSyncExternalStore } from "react";

/** The hydration state never changes after mount, so there is nothing to subscribe to. */
const subscribe = () => () => {};

/**
 * Hydration gate for the Feature Spec 03 interactive islands (design:
 * "Hydration gate (`useHydrated`)").
 *
 * `useSyncExternalStore` returns the server snapshot (`false`) during server
 * rendering and during hydration, and the client snapshot (`true`) after
 * hydration. The first client render therefore equals the server HTML, so
 * there is no hydration mismatch and no `useEffect` is needed. In a plain
 * client render with no hydration it returns `true` immediately.
 *
 * No "use client" directive: this module is only imported by Client
 * Components. It reads no `window`, `matchMedia`, `Math.random` or `Date`.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
