/** The server answers 401 to a device that reached Rivendell through Tailscale but was never paired (or was removed). */
export function needsPairing(status: number): boolean {
  return status === 401;
}
