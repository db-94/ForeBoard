# Deploying

A push to `main` runs the checks, deploys gamma (stack, database migrations, health check), then
does the same for production. Pull requests only run the checks. Region: us-west-2.

## One-time setup
Run with admin credentials for the AWS account.

1. `npm ci`
2. `cd apps/api`
3. `npx cdk bootstrap aws://ACCOUNT_ID/us-west-2`
4. `npx cdk deploy ForeBoard-github`
   - Add `-c githubProviderExists=true` if the account already has a GitHub OIDC provider.
5. In GitHub, under Settings > Secrets and variables > Actions > Variables, add
   `AWS_DEPLOY_ROLE_GAMMA` and `AWS_DEPLOY_ROLE_PROD` with the ARNs that step 4 printed.
6. Protect `main` so that changes arrive by pull request.

## Limits to know
- Whoever can change `main` can change the AWS account: CDK's bootstrap roles have admin rights.
- With both stages in one account, the gamma role can also deploy production. Separate accounts fix
  that: bootstrap each, deploy `ForeBoard-github` with `-c stages=gamma` (or `prod`) in each.
- Production follows gamma automatically. Only the health check stands between them.
- Migrations run after the new code is live, so code must work with the old schema for a moment.

## Adding a region later
The region is set in `infra/app.ts` and the workflows. A second region also needs decisions about
sign-in and data: a Cognito user pool belongs to one region.
