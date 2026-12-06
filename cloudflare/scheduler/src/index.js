import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";

const owner = "fcblingbling";
const repository = "fcblingbling.github.io";
const branch = "main";

const workflowsByCron = {
  "0 5 * * *": {
    file: "deploy.yml",
    inputs: { fetch_facebook: true },
  },
  "0 */4 * * *": {
    file: "lottery.yml",
  },
};

export default {
  async scheduled(controller, env) {
    const workflow = workflowsByCron[controller.cron];
    if (!workflow) {
      throw new Error(`No workflow configured for cron "${controller.cron}"`);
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

    await octokit.rest.actions.createWorkflowDispatch({
      owner,
      repo: repository,
      workflow_id: workflow.file,
      ref: branch,
      ...(workflow.inputs && { inputs: workflow.inputs }),
    });
  },
};
