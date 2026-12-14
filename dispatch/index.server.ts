import type { PluginServerContribution } from "@getpaseo/plugin/server";
import { dispatchRpc, failuresRpc } from "./shared/rpc";
import { createDispatch } from "./server/gitlab";

const contribute: PluginServerContribution = server => {
  const lifetime = new AbortController();
  const inbox = createDispatch(undefined, undefined, lifetime.signal);
  server.handle(dispatchRpc, () => inbox.snapshot());
  server.handle(failuresRpc, input => inbox.failures(input));
  return () => lifetime.abort();
};

export default contribute;
