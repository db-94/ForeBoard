import { App } from 'aws-cdk-lib';

import { ApiStack, STAGES } from './api-stack';
import { GithubDeployStack } from './github-deploy-stack';

const app = new App();
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: app.node.tryGetContext('region') ?? 'us-west-2',
};

for (const stage of STAGES) new ApiStack(app, `ForeBoard-${stage}`, { env, stage });

// Deployed once by hand, so GitHub Actions can deploy the others.
new GithubDeployStack(app, 'ForeBoard-github', { env });
