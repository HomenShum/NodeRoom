import { describe, expect, it } from "vitest";
import { runDockerSandboxProbe } from "../src/eval/dockerSandboxProbe";

describe("Docker sandbox probe", () => {
  it("records Docker/Harbor availability without promoting unavailable environments", () => {
    const report = runDockerSandboxProbe({
      image: "node:22-alpine",
      generatedAt: "2026-06-13T00:00:00.000Z",
    });

    expect(report).toMatchObject({
      schema: 1,
      verifier: "docker_harbor_availability_probe",
      image: "node:22-alpine",
    });
    expect(["container_isolation_proven", "cli_missing", "daemon_unavailable", "image_unavailable", "container_failed"]).toContain(report.status);
    expect(report.pass).toBe(report.status === "container_isolation_proven");
    expect(report.dockerCli.command).toBe("docker --version");
    expect(report.daemon.command).toBe("docker info --format {{json .ServerVersion}}");
    if (!report.pass) {
      expect(report.warnings.join(" ")).toContain("official benchmark readiness must remain red");
    }
    if (report.container) {
      expect(report.container).toMatchObject({
        networkMode: "none",
        mountedAgentWorkspace: true,
        mountedEvaluatorWorkspace: false,
      });
    }
    // The probe runs up to three docker commands and allows each 30,000 ms (dockerSandboxProbe.ts).
    // This test had Vitest's default 5,000 ms and timed out on CI on 2026-12-04 (6,074 ms; other CI
    // runs took 257 ms and 4,433 ms). The log does not say which docker command was slow. The limit
    // now covers the probe's nominal budget (3 x 30,000 ms); nothing about what is asserted changed.
  }, 95_000);
});
