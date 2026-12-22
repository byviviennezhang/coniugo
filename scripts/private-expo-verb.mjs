import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawn } from "node:child_process";
import { isIPv4 } from "node:net";

const root = fileURLToPath(new URL("..", import.meta.url));
const host = process.env.CONIUGO_HOST;
if (!host || !isIPv4(host) || !/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host))
  throw Error("Set CONIUGO_HOST to the Tailscale IPv4 address.");
const api = new URL(process.env.EXPO_PUBLIC_VERB_API_BASE);
if (api.protocol !== "https:" || api.username || api.password)
  throw Error("Use a private HTTPS origin without credentials.");
const mobile = path.join(root, "mobile"),
  cli = path.join(mobile, "node_modules/expo/bin/cli");
const owner = execFileSync(process.execPath, [cli, "whoami"], {
  cwd: mobile,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
}).trim();
if (!owner || owner === "Not logged in")
  throw Error("Use the existing Expo sign-in on the Mac mini.");
const env = {
  ...process.env,
  EXPO_OWNER: owner,
  EXPO_PUBLIC_VERB_API_BASE: api.origin,
  EXPO_PACKAGER_PROXY_URL: `http://${host}:8084`,
  REACT_NATIVE_PACKAGER_HOSTNAME: host,
};
console.log(`Coniugo Expo link: exp://${host}:8084`);
const child = spawn(
  process.execPath,
  [cli, "start", "--go", "--localhost", "--port", "18084"],
  { cwd: mobile, env, stdio: "inherit" },
);
child.on("error", (e) => {
  console.error(e.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
