// The random 256-bit credential lives only in Vault. Bind its verifier to this project.
export const projectUrl = "https://omchlnwbwvebshcdepqa.supabase.co";
export const vaultVerifier =
  "7df0917990e9574a506ec5fa26bce4a780ce31afa3b256e3252277abce8e5eb3";

async function digest(value: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(
    new Uint8Array(hash),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
}
export async function authentic(
  token: string,
  secret: string | undefined,
  verifier: string | undefined,
) {
  if (token.length < 32 || (secret !== undefined && secret.length < 32)) {
    return false;
  }
  const expected = secret ? await digest(secret) : verifier;
  if (expected?.length !== 64) return false;
  const received = await digest(token);
  let diff = 0;
  for (let i = 0; i < 64; i++) {
    diff |= received.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
