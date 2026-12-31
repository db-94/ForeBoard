# Deploying

A push to `main` runs the checks, deploys gamma (stack, database migrations, health check), waits
for approval, then does the same for production. Approve it on the run's page in GitHub Actions.
Pull requests only run the checks. Region: us-west-2.

## One-time setup
Run with admin credentials for the AWS account.

1. `npm ci`
2. `cd apps/api`
3. In GitHub, under Settings > Environments, add `gamma` and `prod`. Limit both to the `main`
   branch, and give `prod` a required reviewer. Do this first: the AWS roles trust these names.
4. `npx cdk bootstrap aws://ACCOUNT_ID/us-west-2`
5. `npx cdk deploy ForeBoard-github`
   - Add `-c githubProviderExists=true` if the account already has a GitHub OIDC provider.
6. In GitHub, under Settings > Secrets and variables > Actions > Variables, add
   `AWS_DEPLOY_ROLE_GAMMA` and `AWS_DEPLOY_ROLE_PROD` with the ARNs that step 5 printed.
7. Protect `main` so that changes arrive by pull request.

## Limits to know
- Whoever can change `main` can change the AWS account: CDK's bootstrap roles have admin rights.
- With both stages in one account, the gamma role can also deploy production. Separate accounts fix
  that: bootstrap each, deploy `ForeBoard-github` with `-c stages=gamma` (or `prod`) in each.
- A newer push replaces a production deploy that is still waiting for approval.
- Migrations run after the new code is live, so code must work with the old schema for a moment.

- Cognito sends its emails itself, which AWS limits to about 50 a day. Set up Amazon SES before launch.
- Don't change how the user pool identifies people (email sign-in, capitals): AWS replaces the pool.

## After production's first deploy
Add its `ApiUrl` and `UserPoolClientId` outputs to `apps/mobile/src/lib/config.ts`.

## Adding a region later
The region is set in `infra/app.ts` and the workflows. A second region also needs decisions about
sign-in and data: a Cognito user pool belongs to one region.
