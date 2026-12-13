import type { PluginServerContribution } from "@getpaseo/plugin/server";
import { dispatchRpc } from "./shared/rpc";
import { createDispatch } from "./server/gitlab";

const contribute: PluginServerContribution = server => {
  const lifetime = new AbortController();
  const snapshot = createDispatch(undefined, undefined, lifetime.signal);
  server.handle(dispatchRpc, () => snapshot());
  return () => lifetime.abort();
};

export default contribute;
