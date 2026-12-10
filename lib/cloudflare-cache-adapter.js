import { getRequestExecutionContext } from "vinext/shims/request-context";
import { WorkersCacheApiHandler } from "./cloudflare-cache-handler.js";

export default function createCloudflareCacheAdapter({ options } = {}) {
  return new WorkersCacheApiHandler({
    ...options,
    getExecutionContext: getRequestExecutionContext,
  });
}
