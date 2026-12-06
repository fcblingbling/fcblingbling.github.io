import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";

const owner = "fcblingbling";
const repository = "fcblingbling.github.io";
const branch = "main";
const apiVersion = "2026-03-10";
const finlandHourFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Helsinki",
  hour: "2-digit",
  hourCycle: "h23",
});

const workflowsByCron = {
  "0 5 * * *": {
    file: "deploy.yml",
    inputs: { fetch_facebook: true },
  },
  "0 6 * * *": {
    file: "lottery.yml",
  },
  "0 11-18 * * *": {
    file: "lottery.yml",
    finlandHourWindow: [14, 20],
  },
};

export default {
  async scheduled(controller, env) {
    const workflow = workflowsByCron[controller.cron];
    if (!workflow) {
      throw new Error(`No workflow configured for cron "${controller.cron}"`);
    }

    if (workflow.finlandHourWindow) {
      const localHour = Number(
        finlandHourFormatter.format(new Date(controller.scheduledTime)),
      );
      const [startHour, endHour] = workflow.finlandHourWindow;
      if (localHour < startHour || localHour > endHour) {
        return;
      }
    }

    const requiredBindings = [
      "GITHUB_APP_ID",
      "GITHUB_INSTALLATION_ID",
      "GITHUB_APP_PRIVATE_KEY",
    ];
    const missingBindings = requiredBindings.filter((name) => !env[name]);
    if (missingBindings.length > 0) {
      throw new Error(
        `Missing GitHub App Worker bindings: ${missingBindings.join(", ")}`,
      );
    }

    const installationId = Number(env.GITHUB_INSTALLATION_ID);
    if (!Number.isSafeInteger(installationId) || installationId <= 0) {
      throw new Error("GITHUB_INSTALLATION_ID must be a positive integer");
    }

    const octokit = new Octokit({
      authStrategy: createAppAuth,
      auth: {
        appId: env.GITHUB_APP_ID,
        privateKey: env.GITHUB_APP_PRIVATE_KEY,
        installationId,
      },
    });
    octokit.hook.before("request", (options) => {
      options.headers["X-GitHub-Api-Version"] = apiVersion;
    });

    await octokit.rest.actions.createWorkflowDispatch({
      owner,
      repo: repository,
      workflow_id: workflow.file,
      ref: branch,
      ...(workflow.inputs && { inputs: workflow.inputs }),
    });
  },
};
