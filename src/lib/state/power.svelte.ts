import { config } from "#lib/state/config.svelte.ts";
import { RemoteState } from "#lib/state/remote_state.svelte.ts";
import { shellExec } from "zebar";

export type PendingPower = {
  action: "shutdown" | "restart";
  /** When it happens, in milliseconds since the epoch. */
  at: number;
};

/** Shared, because any bar can show it and the flyout that cancels it comes and goes. */
export const pendingPower = new RemoteState<PendingPower | null>("power", null);

/** Shuts down or restarts after `power.delay` seconds, which can be cancelled. */
export async function schedulePower(action: PendingPower["action"]) {
  const flag = action === "shutdown" ? "/s" : "/r";
  const delay = config.power.delay;
  await shellExec("shutdown", [flag, "/t", String(delay)]);
  pendingPower.value = { action, at: Date.now() + delay * 1000 };
}

export async function cancelPower() {
  await shellExec("shutdown", ["/a"]);
  pendingPower.value = null;
}
