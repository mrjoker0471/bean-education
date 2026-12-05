import { afterAll, describe, expect, test } from "bun:test";
import { spawn as nodeSpawn, spawnSync as nodeSpawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Model B auth toolkit tests (owner-approved 2026-12-02).
// All network paths run against a local fake GitHub API via BEAN_GITHUB_API_BASE.
// No real credentials are used or needed; production defaults are unchanged.
// NOTE: children are spawned ASYNCHRONOUSLY on purpose - the fake API server
// lives in THIS process, and a synchronous spawn would deadlock its event loop.

const MINT = "scripts/ops/auth/bean-auth-mint-token";
const HELPER = "scripts/ops/auth/bean-git-credential";
const STATUS = "scripts/ops/auth/bean-auth-status";
const SESSION = "scripts/ops/auth/bean-session-start";
const GHWRAP = "scripts/ops/auth/gh-wrapper.sh";
const STAGE = "scripts/ops/auth/STAGE.sh";
const EXCHANGE = "scripts/ops/auth/bean-app-manifest-exchange";

const bashScripts = [HELPER, STATUS, SESSION, GHWRAP, STAGE, EXCHANGE];
const allScripts = [MINT, ...bashScripts];

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const work = mkdtempSync(join(tmpdir(), "bean-auth-test-"));
const keyPath = join(work, "app-key.pem");
writeFileSync(keyPath, privateKey, { mode: 0o600 });
const dummyKey = join(work, "dummy-key.pem");
writeFileSync(dummyKey, "not-a-real-key-only-presence-probe\n", { mode: 0o600 });
const patFile = join(work, "pat.txt");
writeFileSync(patFile, "ghp_patfixture123\n", { mode: 0o600 });

interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

function spawnAsync(
  cmd: string,
  args: string[],
  opts: { env?: Record<string, string>; input?: string },
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child: ChildProcess = nodeSpawn(cmd, args, { env: opts.env });
    let out = "";
    let err = "";
    child.stdout?.on("data", (d) => (out += String(d)));
    child.stderr?.on("data", (d) => (err += String(d)));
    child.on("error", (e) => resolve({ status: -1, stdout: out, stderr: err + String(e) }));
    child.on("close", (code) => resolve({ status: code ?? -1, stdout: out, stderr: err }));
    if (opts.input !== undefined) {
      child.stdin?.write(opts.input);
      child.stdin?.end();
    }
  });
}

let postHits = 0;
let getHits = 0;
let lastAuthHeader: string | null = null;
let mintStatus = 201;
let installationsPayload: Array<{ id: number }> | null = [{ id: 999001 }];

const server = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url);
    lastAuthHeader = req.headers.get("authorization");
    if (url.pathname === "/app/installations" && req.method === "GET") {
      getHits++;
      return Response.json(installationsPayload ?? []);
    }
    if (url.pathname.endsWith("/access_tokens") && req.method === "POST") {
      postHits++;
      if (mintStatus !== 201) return new Response("{}", { status: mintStatus });
      return Response.json(
        {
          token: "ghs_faketoken123",
          expires_at: "2026-01-01T01:00:00Z",
          permissions: { contents: "write", pull_requests: "write", metadata: "read" },
        },
        { status: 201 },
      );
    }
    return new Response("{}", { status: 404 });
  },
});
const apiBase = `http://127.0.0.1:${server.port}`;

afterAll(() => {
  server.stop(true);
});

function mintEnv(extra: Record<string, string>): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  delete env.BEAN_GITHUB_TOKEN_FILE;
  delete env.BEAN_GITHUB_APP_KEY_FILE;
  delete env.BEAN_GITHUB_APP_ID;
  delete env.BEAN_GITHUB_APP_ID_FILE;
  delete env.BEAN_GITHUB_APP_INSTALLATION_ID;
  delete env.BEAN_GITHUB_APP_INSTALLATION_ID_FILE;
  for (const [k, v] of Object.entries(extra)) env[k] = v;
  return env;
}

function resetApi() {
  postHits = 0;
  getHits = 0;
  lastAuthHeader = null;
  mintStatus = 201;
  installationsPayload = [{ id: 999001 }];
}

function runMint(env: Record<string, string>): Promise<RunResult> {
  return spawnAsync(process.execPath, [MINT], { env });
}

const facilityPaths = [
  "/run/secrets/github_app_private_key",
  "/run/secrets/github_token",
  "/run/secrets/gh_token",
];
// The durable user-token facility (~/.config/bean-git/gh-token) is the approved
// Model A source in AUTH-ARCHITECTURE — bean-auth-status reports it as part of
// the facility. The "facility NOT PRESENT" tests below assert behaviour under
// the precondition that NO credential source exists at all; on a machine where
// the owner has completed the persistent authorization the precondition is
// false, so those tests must skip (skipIf) exactly like the /run/secrets cases.
const facilityAbsent =
  facilityPaths.every((p) => !existsSync(p)) && !existsSync("/home/z/.config/bean-git/gh-token");
const ghRealStaged = existsSync("/home/z/.local/bin/gh-real");

describe("ops auth toolkit - static contract", () => {
  for (const f of allScripts) {
    test(`${f} exists and is non-empty`, () => {
      expect(readSrc(f).length).toBeGreaterThan(0);
    });
  }
  for (const f of bashScripts) {
    test(`${f} passes bash -n parse`, () => {
      const r = spawnSyncBash(["-n", f]);
      expect(r.status).toBe(0);
    });
  }

  test("helper implements Model B x-access-token presentation", () => {
    expect(readSrc(HELPER)).toContain("x-access-token");
    expect(readSrc(HELPER)).toContain("fail-closed, no fallback");
  });

  test("helper preserves Model A mrjoker0471 attribution fallback", () => {
    expect(readSrc(HELPER)).toContain("username=mrjoker0471");
    expect(readSrc(HELPER)).toContain("/run/secrets/github_token");
  });

  test("minter defaults to the production GitHub API", () => {
    expect(readSrc(MINT)).toContain("https://api.github.com");
  });

  test("minter reads the App ID from the owner-only config store fallback", () => {
    expect(readSrc(MINT)).toContain("/home/z/.config/bean-git/github_app_id");
  });

  test("manifest exchange hits the official conversion endpoint", () => {
    expect(readSrc(EXCHANGE)).toContain(
      "https://api.github.com/app-manifests/${code}/conversions",
    );
  });

  test("manifest exchange stores credentials mode 600 and never displays the PEM", () => {
    const src = readSrc(EXCHANGE);
    expect(src).toContain("umask 077");
    expect(src).toContain("chmod 600");
    expect(src).toContain("NEVER displayed");
    expect(src).toContain("single-use");
  });

  test("no auth script has force-push capability", () => {
    for (const f of allScripts) {
      expect(/--force|--force-with-lease|-f\s+origin/.test(readSrc(f))).toBe(false);
    }
  });

  test("minter maps every failure mode to an owner action", () => {
    const src = readSrc(MINT);
    expect(src).toContain("owner action: verify the App ID and regenerate the private key");
    expect(src).toContain("owner action: reinstall the BEAN App");
    expect(src).toContain("owner action: install the BEAN App on repository mrjoker0471/bean-education");
    expect(src).toContain("owner action: review the App installation status and permissions");
  });
});

describe("ops auth minter - Model B against local fake API", () => {
  test("mints an installation token with a verifiable RS256 JWT", async () => {
    resetApi();
    const r = await runMint(
      mintEnv({
        BEAN_GITHUB_API_BASE: apiBase,
        BEAN_GITHUB_APP_ID: "123456789",
        BEAN_GITHUB_APP_INSTALLATION_ID: "999001",
        BEAN_GITHUB_APP_KEY_FILE: keyPath,
      }),
    );
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe("ghs_faketoken123");
    expect(lastAuthHeader).toStartWith("Bearer ");
    const [h, p, s] = (lastAuthHeader as string).replace("Bearer ", "").split(".");
    const head = JSON.parse(Buffer.from(h, "base64url").toString()) as { alg: string };
    const payload = JSON.parse(Buffer.from(p, "base64url").toString()) as {
      iss: string;
      iat: number;
      exp: number;
    };
    expect(head.alg).toBe("RS256");
    expect(payload.iss).toBe("123456789");
    expect(payload.exp - payload.iat).toBeLessThanOrEqual(600);
    const ok = createVerify("RSA-SHA256")
      .update(`${h}.${p}`)
      .verify(publicKey, Buffer.from(s, "base64url"));
    expect(ok).toBe(true);
  });

  test("--verify prints expiry and permissions but never the token", async () => {
    resetApi();
    const r = await spawnAsync(
      process.execPath,
      [MINT, "--verify"],
      {
        env: mintEnv({
          BEAN_GITHUB_API_BASE: apiBase,
          BEAN_GITHUB_APP_ID: "123456789",
          BEAN_GITHUB_APP_INSTALLATION_ID: "999001",
          BEAN_GITHUB_APP_KEY_FILE: keyPath,
        }),
      },
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("expires_at=");
    expect(r.stdout).toContain("contents,metadata,pull_requests");
    expect(r.stdout).not.toContain("ghs_");
  });

  test("auto-discovers a single installation when the installation ID is absent", async () => {
    resetApi();
    const r = await runMint(
      mintEnv({
        BEAN_GITHUB_API_BASE: apiBase,
        BEAN_GITHUB_APP_ID: "123456789",
        BEAN_GITHUB_APP_KEY_FILE: keyPath,
      }),
    );
    expect(r.status).toBe(0);
    expect(getHits).toBe(1);
    expect(postHits).toBe(1);
    expect(r.stdout.trim()).toBe("ghs_faketoken123");
  });

  test("refuses to guess between multiple installations", async () => {
    resetApi();
    installationsPayload = [{ id: 111 }, { id: 222 }];
    const r = await runMint(
      mintEnv({
        BEAN_GITHUB_API_BASE: apiBase,
        BEAN_GITHUB_APP_ID: "123456789",
        BEAN_GITHUB_APP_KEY_FILE: keyPath,
      }),
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("multiple installations found");
    expect(r.stderr).toContain("111, 222");
  });

  test("maps HTTP 401 to a key/App-ID mismatch owner action", async () => {
    resetApi();
    mintStatus = 401;
    const r = await runMint(
      mintEnv({
        BEAN_GITHUB_API_BASE: apiBase,
        BEAN_GITHUB_APP_ID: "123456789",
        BEAN_GITHUB_APP_INSTALLATION_ID: "999001",
        BEAN_GITHUB_APP_KEY_FILE: keyPath,
      }),
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("HTTP 401");
    expect(r.stderr).toContain("owner action");
    expect(r.stdout).not.toContain("ghs_");
  });

  test("maps HTTP 404 to a reinstall owner action", async () => {
    resetApi();
    mintStatus = 404;
    const r = await runMint(
      mintEnv({
        BEAN_GITHUB_API_BASE: apiBase,
        BEAN_GITHUB_APP_ID: "123456789",
        BEAN_GITHUB_APP_INSTALLATION_ID: "999001",
        BEAN_GITHUB_APP_KEY_FILE: keyPath,
      }),
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("HTTP 404");
    expect(r.stderr).toContain("reinstall");
  });

  test("rejects a non-numeric App ID before any network call", async () => {
    resetApi();
    const r = await runMint(
      mintEnv({
        BEAN_GITHUB_API_BASE: apiBase,
        BEAN_GITHUB_APP_ID: "not-numeric",
        BEAN_GITHUB_APP_KEY_FILE: keyPath,
      }),
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("App ID must be numeric");
    expect(getHits).toBe(0);
    expect(postHits).toBe(0);
  });

  test("fails closed when no private key source exists", async () => {
    resetApi();
    const r = await runMint(
      mintEnv({ BEAN_GITHUB_API_BASE: apiBase, BEAN_GITHUB_APP_ID: "123456789" }),
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("no App private key source");
    expect(postHits).toBe(0);
  });
});

describe("ops auth credential helper - git pipe contract", () => {
  const stubDir = join(work, "bin");
  const stubMint = join(stubDir, "stub-mint");
  const brokenMint = join(stubDir, "broken-mint");
  mkdirSync(stubDir, { recursive: true });
  writeFileSync(stubMint, "#!/usr/bin/env bash\nprintf 'ghs_stubtoken\\n'\n", { mode: 0o755 });
  writeFileSync(brokenMint, "#!/usr/bin/env bash\nexit 1\n", { mode: 0o755 });

  function helperEnv(extra: Record<string, string>): Record<string, string> {
    const env = { ...process.env } as Record<string, string>;
    delete env.GH_TOKEN;
    delete env.GITHUB_TOKEN;
    delete env.BEAN_GITHUB_TOKEN_FILE;
    delete env.BEAN_GITHUB_APP_KEY_FILE;
    for (const [k, v] of Object.entries(extra)) env[k] = v;
    return env;
  }

  test("Model B: mints and presents username=x-access-token", async () => {
    const r = await spawnAsync("bash", [HELPER, "get"], {
      env: helperEnv({
        BEAN_GITHUB_APP_KEY_FILE: dummyKey,
        BEAN_AUTH_MINT_BIN: stubMint,
      }),
      input: "protocol=https\nhost=github.com\n\n",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("username=x-access-token");
    expect(r.stdout).toContain("password=ghs_stubtoken");
    expect(r.stdout).toContain("host=github.com");
  });

  test("Model B broken: fail-closed with no credential output and no fallback", async () => {
    const r = await spawnAsync("bash", [HELPER, "get"], {
      env: helperEnv({
        BEAN_GITHUB_APP_KEY_FILE: dummyKey,
        BEAN_AUTH_MINT_BIN: brokenMint,
      }),
      input: "protocol=https\nhost=github.com\n\n",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("fail-closed, no fallback");
  });

  test("Model A: user token facility presents username=mrjoker0471", async () => {
    const r = await spawnAsync("bash", [HELPER, "get"], {
      env: helperEnv({ BEAN_GITHUB_TOKEN_FILE: patFile }),
      input: "protocol=https\nhost=github.com\n\n",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("username=mrjoker0471");
    expect(r.stdout).toContain("password=ghp_patfixture123");
  });

  test("emits nothing for non-github hosts", async () => {
    const r = await spawnAsync("bash", [HELPER, "get"], {
      env: helperEnv({
        BEAN_GITHUB_APP_KEY_FILE: dummyKey,
        BEAN_AUTH_MINT_BIN: stubMint,
      }),
      input: "protocol=https\nhost=gitlab.com\n\n",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
  });

  test.skipIf(!facilityAbsent)(
    "fail-closed with empty output when no credential source exists",
    async () => {
      const r = await spawnAsync("bash", [HELPER, "get"], {
        env: helperEnv({}),
        input: "protocol=https\nhost=github.com\n\n",
      });
      expect(r.status).toBe(0);
      expect(r.stdout).toBe("");
    },
  );
});

describe("ops auth status + session probes", () => {
  test.skipIf(!facilityAbsent)("facility NOT PRESENT exits 2", async () => {
    const env = { ...process.env } as Record<string, string>;
    delete env.GH_TOKEN;
    delete env.GITHUB_TOKEN;
    delete env.BEAN_GITHUB_TOKEN_FILE;
    delete env.BEAN_GITHUB_APP_KEY_FILE;
    const r = await spawnAsync("bash", [STATUS], { env });
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("facility: NOT PRESENT");
  });

  test.skipIf(!ghRealStaged || !facilityAbsent)(
    "Model A probe with an invalid fixture token fails honestly (exit 4)",
    async () => {
      const env = { ...process.env } as Record<string, string>;
      delete env.GH_TOKEN;
      delete env.GITHUB_TOKEN;
      delete env.BEAN_GITHUB_APP_KEY_FILE;
      env.BEAN_GITHUB_TOKEN_FILE = patFile;
      const r = await spawnAsync("bash", [STATUS], { env });
      expect(r.status).toBe(4);
      expect(r.stdout).toContain("auth probe FAILED");
    },
  );

  test("session-start runs and reports resume points", async () => {
    const r = await spawnAsync("bash", [SESSION], {});
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("BEAN session start");
    // Hermetic assertions: the script has two environment branches
    // (local clone present vs. clone-missing/restore guidance) and every
    // checkpoint reference below is emitted by BOTH branches, so this test
    // is green in workspaces and in CI runners alike.
    expect(r.stdout).toContain("=== resume point ===");
    expect(r.stdout).toContain("b110e14");
    expect(r.stdout).toContain("77d3816");
  });
});

function spawnSyncBash(args: string[]): RunResult {
  // bash -n never touches the network; synchronous spawn is safe here.
  const r = nodeSpawnSync("bash", args, { encoding: "utf8" });
  return { status: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function readSrc(f: string): string {
  return readFileSync(f, "utf8");
}

process.on("exit", () => {
  rmSync(work, { recursive: true, force: true });
});
