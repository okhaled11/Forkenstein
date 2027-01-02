import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { doctor } from "./diagnostics.mjs";
import { page, metrics, esc } from "./brief.mjs";
import { save, safe } from "./io.mjs";
import { folder } from "./project-report.mjs";

function command(file, args, timeout = 15000) {
  const r = spawnSync(file, args, {
    encoding: "utf8",
    timeout,
    windowsHide: true,
  });
  return {
    ok: r.status === 0,
    text: r.stdout?.replaceAll("\0", "").trim() || "",
  };
}

export function prepare(
  run = command,
  platform = process.platform,
  probe = doctor,
) {
  const steps = [];
  const start = performance.now();
  function record(label, ok, detail) {
    steps.push({ label, ok, detail });
    return ok;
  }
  function finish(ready, action, tests = []) {
    return {
      ready,
      action,
      steps,
      tests,
      elapsedSeconds: +((performance.now() - start) / 1000).toFixed(2),
      hostMemoryPercent: +((1 - os.freemem() / os.totalmem()) * 100).toFixed(1),
    };
  }
  const docker = (...args) => run("docker", args);
  try {
    if (platform === "win32") {
      const root = [
        path.join(process.env.LOCALAPPDATA || "", "Programs", "DockerDesktop"),
        path.join(process.env.ProgramFiles || "", "Docker", "Docker"),
      ].find((p) =>
        fs.existsSync(path.join(p, "resources", "bin", "docker.exe")),
      );
      if (root)
        process.env.PATH =
          path.join(root, "resources", "bin") + ";" + process.env.PATH;
    }
    const cli = docker("--version");
    if (!record("Docker CLI", cli.ok, cli.text))
      return finish(
        false,
        "Install Docker Desktop or Docker Engine and reopen your terminal.",
      );
    const available = () => {
      const r = docker("info", "--format", "{{.OSType}}");
      return r.ok && r.text === "linux";
    };
    if (!available()) {
      if (platform === "win32") {
        const ps = path.join(
          process.env.SystemRoot || "C:/Windows",
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        );
        const v = run(ps, [
          "-NoProfile",
          "-Command",
          "if((Get-CimInstance Win32_ComputerSystem).HypervisorPresent -or (Get-CimInstance Win32_Processor).VirtualizationFirmwareEnabled){'active'}else{'inactive'}",
        ]);
        const w = run("wsl.exe", ["--version"]);
        record("WSL installation", w.ok, w.text.split("\n")[0]);
        if (
          !record(
            "Hardware virtualization",
            v.ok && v.text === "active",
            v.text,
          )
        )
          return finish(
            false,
            "Restart Windows. If virtualization remains inactive, enable Intel VT-x or AMD SVM in firmware and run again.",
          );
        if (!w.ok)
          return finish(
            false,
            "Install or update WSL 2, then restart Windows.",
          );
      }
      if (platform === "linux")
        return finish(
          false,
          "Start your local Docker Engine and check its socket permissions.",
        );
      const boot = run(
        "docker",
        ["desktop", "start", "--timeout", "180"],
        210000,
      );
      if (!record("Start Docker Desktop", boot.ok, "") || !available())
        return finish(
          false,
          "Open Docker Desktop, review any first-run prompts and select Linux containers.",
        );
    }
    record("Linux container engine", true, "Ready");
    for (const image of ["node:22-alpine", "python:3.13-alpine"]) {
      const cached = docker(
        "image",
        "inspect",
        "--format",
        "{{.Id}}",
        image,
      ).ok;
      const ok = cached || run("docker", ["pull", image], 600000).ok;
      record(
        image,
        ok,
        cached ? "Already installed" : ok ? "Downloaded" : "Download failed",
      );
    }
    const result = probe(true);
    return finish(
      result.ready,
      result.ready
        ? "Container checks passed."
        : result.actions?.length
          ? "Check the network and retry missing images."
          : result.action ||
            "Check the failed container runtimes and Docker resource limits.",
      result.tests,
    );
  } catch {
    return finish(
      false,
      "The environment check stopped unexpectedly. Check Docker and project configuration.",
    );
  }
}

export function statusHtml(info) {
  return (
    `<section><div class="tag">VIRTUAL ENVIRONMENT</div><h2>${info.ready ? "Ready for isolated tests" : "Isolated tests unavailable"}</h2><p>${esc(info.action)}</p></section>` +
    metrics([
      ["Setup seconds", info.elapsedSeconds],
      ["Host memory in use", info.hostMemoryPercent + "%"],
      [
        "Runtime checks passed",
        info.tests.filter((t) => t.pass).length + " / " + info.tests.length,
      ],
    ]) +
    "<p>Memory is a system-wide snapshot, including other applications. It does not measure AI tokens.</p><article>" +
    info.steps
      .map(
        (s) =>
          `<p><b class="${s.ok ? "verified" : "failed"}">${s.ok ? "PASS" : "BLOCKED"}</b> · ${esc(s.label)} · ${esc(s.detail)}</p>`,
      )
      .join("") +
    info.tests
      .map((t) => `<p>${t.pass ? "PASS" : "FAIL"} · ${esc(t.name)}</p>`)
      .join("") +
    "</article>"
  );
}
export function environmentReport(info) {
  const id =
    "agent-" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    crypto.randomUUID().slice(0, 6);
  const dest = safe(folder(id), "report.html");
  save(
    dest,
    page(id, "Virtual environment check", "RUNNER", statusHtml(info)),
    true,
  );
  return dest;
}
