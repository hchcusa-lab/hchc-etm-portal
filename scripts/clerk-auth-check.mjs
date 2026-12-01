import path from "node:path";
import { fileURLToPath } from "node:url";

export async function checkClerkDevelopmentKeys(env = process.env, request = fetch) {
  const publishableKey = env.CLERK_PUBLISHABLE_KEY;
  const secretKey = env.CLERK_SECRET_KEY;
  if (!publishableKey || !secretKey) {
    throw new Error("Run this check where CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY are already configured. Do not paste credentials into chat.");
  }
  if (!publishableKey.startsWith("pk_test_") || !secretKey.startsWith("sk_test_")) {
    throw new Error("This check accepts development credentials only; production credentials were not used.");
  }
  if (env.VITE_CLERK_PUBLISHABLE_KEY && env.VITE_CLERK_PUBLISHABLE_KEY !== publishableKey) {
    throw new Error("The frontend and backend publishable keys do not match.");
  }
  const encodedHost = publishableKey.slice(8);
  const decodedHost = Buffer.from(encodedHost, "base64").toString("utf8");
  if (!decodedHost.endsWith("$")) throw new Error("The development publishable key has an invalid format.");
  const host = decodedHost.slice(0, -1);
  if (!/^[a-z0-9-]+\.clerk\.accounts\.dev$/.test(host)) {
    throw new Error("The development publishable key does not identify a supported Clerk development host.");
  }

  try {
    const backendOptions = () => ({
      headers: { Authorization: `Bearer ${secretKey}` },
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
    const [instanceResponse, backendResponse, frontendResponse] = await Promise.all([
      request("https://api.clerk.com/v1/instance", backendOptions()),
      request("https://api.clerk.com/v1/jwks", backendOptions()),
      request(`https://${host}/.well-known/jwks.json`, {
        redirect: "error",
        signal: AbortSignal.timeout(12_000),
      }),
    ]);
    if (![instanceResponse, backendResponse, frontendResponse].every(response => response.ok)) {
      throw new Error();
    }
    const [instance, backendKeys, frontendKeys] = await Promise.all([
      instanceResponse.json(), backendResponse.json(), frontendResponse.json(),
    ]);
    if (instance?.environment_type !== "development") throw new Error();
    const matchingKeys = Array.isArray(backendKeys?.keys) && Array.isArray(frontendKeys?.keys)
      && backendKeys.keys.some(backend => backend?.kty === "RSA" && typeof backend.n === "string"
        && typeof backend.e === "string" && typeof backend.kid === "string"
        && frontendKeys.keys.some(frontend => frontend?.kty === "RSA"
          && frontend.kid === backend.kid && frontend.n === backend.n && frontend.e === backend.e));
    if (!matchingKeys) throw new Error();
    return {
      developmentInstanceConfirmed: true,
      keyPairMatches: true,
      frontendConfigured: Boolean(env.VITE_CLERK_PUBLISHABLE_KEY),
    };
  } catch {
    throw new Error("Clerk development credential verification failed. Check key pairing, revocation, or connectivity. Credential values and provider responses were not logged.");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkClerkDevelopmentKeys().then(result => {
    console.log(JSON.stringify(result));
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
