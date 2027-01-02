import { spawnSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { doctor } from "./diagnostics.mjs";

function run(file, args, timeout = 30000) {
  const r = spawnSync(file, args, {
    stdio: "inherit",
    windowsHide: true,
    timeout,
  });
  if (r.status !== 0)
    throw Error(
      r.error?.message || file + " failed with exit code " + r.status,
    );
}
export async function finish() {
  if (process.platform !== "win32")
    throw Error("Use this setup helper on Windows");
  const locations = [
    path.join(process.env.LOCALAPPDATA, "Programs", "DockerDesktop"),
    path.join(process.env.ProgramFiles, "Docker", "Docker"),
  ];
  const base = locations.find((p) =>
    fs.existsSync(path.join(p, "Docker Desktop.exe")),
  );
  if (!base) throw Error("Install Docker Desktop first");
  process.env.PATH =
    path.join(base, "resources", "bin") + ";" + process.env.PATH;
  const ps = path.join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const status = spawnSync(
    ps,
    [
      "-NoProfile",
      "-Command",
      "if((Get-CimInstance Win32_ComputerSystem).HypervisorPresent -or (Get-CimInstance Win32_Processor).VirtualizationFirmwareEnabled){exit 0}else{exit 1}",
    ],
    { windowsHide: true },
  );
  if (status.status !== 0)
    throw Error(
      "Virtualization not active. Restart, then check HP BIOS (F10) > Virtualization Technology (VTx).",
    );
  run("wsl.exe", ["--version"]);
  run("wsl.exe", ["--set-default-version", "2"]);
  console.log(
    "Starting Docker Desktop. Review any first-run terms in Docker Desktop.",
  );
  run("docker", ["desktop", "start", "--timeout", "180"], 210000);
  process.env.DOCKER_CONTEXT = "desktop-linux";
  for (const image of ["node:22-alpine", "python:3.13-alpine"]) {
    run("docker", ["pull", image], 600000);
  }
  const result = doctor(true);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ready) throw Error("The Docker smoke tests did not all pass.");
  run(
    process.execPath,
    [
      path.join(import.meta.dirname, "..", "cli.mjs"),
      "demo",
      "--docker",
      "--project-report",
    ],
    180000,
  );
  console.log("Forkenstein Docker checks completed.");
}
