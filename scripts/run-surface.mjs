import { spawn } from "node:child_process";
import path from "node:path";

const [, , mode = "dev", target = "both"] = process.argv;

const VALID_MODES = new Set(["dev", "build", "start"]);
const VALID_TARGETS = new Set(["customer", "admin", "api", "both", "all"]);

if (!VALID_MODES.has(mode) || !VALID_TARGETS.has(target)) {
  console.error(
    "Usage: node scripts/run-surface.mjs <dev|build|start> <customer|admin|api|both|all>"
  );
  process.exit(1);
}

const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
const tsxBin = path.resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");

function surfaceEnv(surface) {
  const isAdmin = surface === "admin";
  const isApi = surface === "api";
  const port = isApi
    ? process.env.API_PORT || "4000"
    : isAdmin
      ? process.env.ADMIN_PORT || "3001"
      : process.env.CUSTOMER_PORT || "3000";
  const url = isApi
    ? process.env.API_URL || `http://localhost:${port}`
    : isAdmin
      ? process.env.ADMIN_APP_URL || `http://localhost:${port}`
      : process.env.CUSTOMER_APP_URL || `http://localhost:${port}`;

  return {
    ...process.env,
    APP_SURFACE: surface,
    PORT: port,
    APP_URL: url,
    NEXT_PUBLIC_APP_URL: url,
    BETTER_AUTH_URL: url,
    CUSTOMER_APP_URL: process.env.CUSTOMER_APP_URL || "http://localhost:3000",
    ADMIN_APP_URL: process.env.ADMIN_APP_URL || "http://localhost:3001",
    API_URL: process.env.API_URL || "http://localhost:4000",
    NEXT_PUBLIC_CUSTOMER_APP_URL: process.env.NEXT_PUBLIC_CUSTOMER_APP_URL || "http://localhost:3000",
    NEXT_PUBLIC_ADMIN_APP_URL: process.env.NEXT_PUBLIC_ADMIN_APP_URL || "http://localhost:3001",
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000",
  };
}

function buildArgs(surface) {
  const env = surfaceEnv(surface);
  if (surface === "api") {
    return {
      args:
        mode === "dev"
          ? [tsxBin, "watch", "src/api-server/index.ts"]
          : [tsxBin, "src/api-server/index.ts"],
      env,
    };
  }
  if (mode === "dev") {
    return { args: [nextBin, "dev", "-p", env.PORT], env };
  }
  if (mode === "start") {
    return { args: [nextBin, "start", "-p", env.PORT], env };
  }
  return { args: [nextBin, "build"], env };
}

function runOne(surface) {
  const { args, env } = buildArgs(surface);
  const child = spawn(process.execPath, args, {
    env,
    stdio: ["inherit", "pipe", "pipe"],
  });

  const prefix =
    surface === "api" ? "[api:4000]" : surface === "admin" ? "[admin:3001]" : "[customer:3000]";
  const forward = (stream, out) => {
    let buffer = "";
    stream.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.length > 0) out.write(`${prefix} ${line}\n`);
      }
    });
    stream.on("end", () => {
      if (buffer.length > 0) out.write(`${prefix} ${buffer}\n`);
    });
  };

  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);
  return child;
}

async function main() {
  if (target !== "both" && target !== "all") {
    const child = runOne(target);
    const stop = (sig) => {
      if (!child.killed) child.kill(sig);
    };
    process.on("SIGINT", () => stop("SIGINT"));
    process.on("SIGTERM", () => stop("SIGTERM"));
    child.on("exit", (code) => process.exit(code ?? 0));
    return;
  }

  if (mode === "build") {
    for (const surface of ["customer", "admin"]) {
      await new Promise((resolve, reject) => {
        const child = runOne(surface);
        child.on("exit", (code) => {
          if (code === 0) resolve();
          else reject(new Error(`${surface} build exited with code ${code}`));
        });
      });
    }
    return;
  }

  const surfaces =
    mode === "dev" || mode === "start" ? ["api", "customer", "admin"] : ["customer", "admin"];
  const children = surfaces.map((s) => runOne(s));

  let shuttingDown = false;
  const shutdown = (sig, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const c of children) {
      if (!c.killed) c.kill(sig);
    }
    setTimeout(() => process.exit(exitCode), 500);
  };

  process.on("SIGINT", () => shutdown("SIGINT", 0));
  process.on("SIGTERM", () => shutdown("SIGTERM", 0));

  for (const c of children) {
    c.on("exit", (code) => {
      if (!shuttingDown) shutdown("SIGTERM", code ?? 1);
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
