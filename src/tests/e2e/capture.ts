import { AsyncLocalStorage } from "node:async_hooks";

/** One request to a provider. A status of null means that no answer came. */
export interface ProviderCall {
  body?: string;
  status: number | null;
  type?: string;
  url: string;
}

const MAX_BODY = 400_000;
const recording = new AsyncLocalStorage<ProviderCall[]>();
const realFetch = globalThis.fetch;

const recordingFetch = async (...args: Parameters<typeof fetch>) => {
  const [input] = args;
  const call: ProviderCall = {
    status: null,
    url: input instanceof Request ? input.url : String(input),
  };
  recording.getStore()?.push(call);
  const res = await realFetch(...args);
  call.status = res.status;
  call.type = res.headers.get("content-type") ?? "";
  call.body = (await res.clone().text()).slice(0, MAX_BODY);
  return res;
};

globalThis.fetch = Object.assign(recordingFetch, {
  preconnect: realFetch.preconnect,
});

/** Runs a check and keeps what the provider answered to it. */
export async function withCalls<Result>(run: () => Promise<Result>) {
  const calls: ProviderCall[] = [];
  return { calls, result: await recording.run(calls, run) };
}
