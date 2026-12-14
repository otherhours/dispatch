// React Native also declares timers with numeric handles in the shared TS project.
export function unref(timer: NodeJS.Timeout | number) {
  if (typeof timer !== "number") timer.unref();
}
