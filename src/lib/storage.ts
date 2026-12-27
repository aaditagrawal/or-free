// Storage may already be full on upgrade or unavailable in private browsing.
// Persistence failures must not prevent rendering or changing preferences.
export function readStored(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep the in-memory state.
  }
}
