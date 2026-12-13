import type { PluginServerContext } from "@getpaseo/plugin/server";
import { dispatchRpc } from "./shared/rpc";
import { createDispatch } from "./server/gitlab";

export default function contribute(server: PluginServerContext) {
  const snapshot = createDispatch();
  server.handle(dispatchRpc, () => snapshot());
}
