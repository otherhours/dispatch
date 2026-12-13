import { ConnectError, type ConnectProvider } from "./connect-provider.ts";

// Keep the persisted provider ID readable. No Apple helper is bundled or launched.
export function createAppleAppsProvider(_pluginDirectory: () => Promise<string>): ConnectProvider {
  const unavailable = async (): Promise<never> => { throw new ConnectError("failed"); };
  return {
    async inspect() { return "platform_unsupported"; },
    authorize: unavailable,
    tools: unavailable,
    read: unavailable,
  };
}
