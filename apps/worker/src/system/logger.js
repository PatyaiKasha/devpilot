/**
 * One JSON object per line. Callers log IDs, codes and counts: never prompts,
 * file contents, CLI output or account details.
 */
export function createLogger(write = (line) => console.log(line)) {
  const log = (level) => (message, fields = {}) =>
    write(JSON.stringify({ time: new Date().toISOString(), level, message, ...fields }));
  return { info: log('info'), warn: log('warn'), error: log('error') };
}
