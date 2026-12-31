import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import { CfnOIDCProvider, PolicyStatement, Role, WebIdentityPrincipal } from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

import { STAGES } from './api-stack';

export class GithubDeployStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // An account can hold only one GitHub provider. Pass -c githubProviderExists=true if it has one.
    const host = 'token.actions.githubusercontent.com';
    const providerArn = `arn:${this.partition}:iam::${this.account}:oidc-provider/${host}`;
    const provider = this.node.tryGetContext('githubProviderExists')
      ? undefined
      : new CfnOIDCProvider(this, 'GithubProvider', {
          url: `https://${host}`,
          clientIdList: ['sts.amazonaws.com'],
        });

    // Newer repositories use `repo:owner@id/name@id`. Override with -c githubRepo=... if so.
    const repo = this.node.tryGetContext('githubRepo') ?? 'db-94/ForeBoard';
    // With one AWS account per stage, pass -c stages=gamma (or prod) in each.
    const stages: string[] = this.node.tryGetContext('stages')?.split(',') ?? [...STAGES];

    for (const stage of stages) {
      const role = new Role(this, `Deploy-${stage}`, {
        roleName: `foreboard-deploy-${stage}`,
        assumedBy: new WebIdentityPrincipal(providerArn, {
          StringEquals: {
            [`${host}:aud`]: 'sts.amazonaws.com',
            // The environments only allow main, and prod needs an approval. See docs/deploy.md.
            [`${host}:sub`]: `repo:${repo}:environment:${stage}`,
          },
        }),
      });
      // `cdk deploy` works through the roles that `cdk bootstrap` created.
      role.addToPolicy(
        new PolicyStatement({
          actions: ['sts:AssumeRole'],
          resources: [
            `arn:${this.partition}:iam::${this.account}:role/cdk-hnb659fds-*-${this.account}-${this.region}`,
          ],
        }),
      );
      // For migrations, on this stage's database only.
      role.addToPolicy(
        new PolicyStatement({
          actions: ['dsql:DbConnectAdmin'],
          resources: [`arn:${this.partition}:dsql:${this.region}:${this.account}:cluster/*`],
          conditions: { StringEquals: { 'aws:ResourceTag/foreboard-stage': stage } },
        }),
      );
      if (provider) role.node.addDependency(provider);
      new CfnOutput(this, `DeployRoleArn${stage}`, { value: role.roleArn });
    }
  }
}
