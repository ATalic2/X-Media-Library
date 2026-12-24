export function scanErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/extension context invalidated|receiving end does not exist|message port closed/i.test(message)) {
    return 'X Media Library was reloaded. Reload this X tab, then scan again.';
  }

  return `Scan failed: ${message}`;
}
