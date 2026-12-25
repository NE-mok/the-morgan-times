export const LOCAL_ORIGIN = "http://127.0.0.1:8787";
export type RuntimeEnv = { AUTH_BASE_URL: string; DEPLOYMENT_MODE?: string; AUTH_LIMITER?: {limit(input:{key:string}):Promise<{success:boolean}>} };
export function configuredOrigin(env:RuntimeEnv):string {
  const url=new URL(env.AUTH_BASE_URL);
  if (env.AUTH_BASE_URL !== url.origin) throw new Error("Invalid canonical origin");
  if (env.DEPLOYMENT_MODE === "production") {
    if (url.protocol !== "https:" || url.port || !/^the-morgan-times-t07\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname) || !env.AUTH_LIMITER) throw new Error("Invalid production configuration");
  } else if ((env.DEPLOYMENT_MODE !== undefined && env.DEPLOYMENT_MODE !== "local") || url.origin !== LOCAL_ORIGIN) throw new Error("Local only");
  return url.origin;
}
