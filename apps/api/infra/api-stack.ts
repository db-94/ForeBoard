import path from 'node:path';

import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { UserPool } from 'aws-cdk-lib/aws-cognito';
import { CfnCluster } from 'aws-cdk-lib/aws-dsql';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import type { Construct } from 'constructs';

export class ApiStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const database = new CfnCluster(this, 'Database', { deletionProtectionEnabled: true });
    database.applyRemovalPolicy(RemovalPolicy.RETAIN);

    const users = new UserPool(this, 'Users', {
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const client = users.addClient('App', { authFlows: { userSrp: true } });

    const fn = new NodejsFunction(this, 'ApiFunction', {
      entry: path.join(__dirname, '../src/handler.ts'),
      runtime: Runtime.NODEJS_24_X,
      timeout: Duration.seconds(10),
      environment: {
        DSQL_ENDPOINT: `${database.attrIdentifier}.dsql.${this.region}.on.aws`,
        DB_USER: 'foreboard_api', // created by scripts/db-setup.ts
      },
      // Bundle the AWS SDK too, rather than rely on the runtime having the DSQL signer.
      bundling: { externalModules: ['pg-native'] },
    });
    fn.addToRolePolicy(
      new PolicyStatement({ actions: ['dsql:DbConnect'], resources: [database.attrResourceArn] }),
    );
    const integration = new HttpLambdaIntegration('ApiIntegration', fn);

    const api = new HttpApi(this, 'HttpApi', {
      // Local web dev only. Add the hosted web app's address when there is one.
      corsPreflight: {
        allowOrigins: ['http://localhost:8081', 'http://localhost:8090'],
        allowMethods: [CorsHttpMethod.ANY],
        allowHeaders: ['authorization', 'content-type'],
      },
    });
    api.addRoutes({ path: '/health', methods: [HttpMethod.GET], integration });
    const authorizer = new HttpUserPoolAuthorizer('Authorizer', users, { userPoolClients: [client] });
    const signedInRoutes: [HttpMethod, string][] = [
      [HttpMethod.GET, '/me'],
      [HttpMethod.GET, '/groups'],
      [HttpMethod.POST, '/groups'],
      [HttpMethod.GET, '/groups/{groupId}'],
      [HttpMethod.POST, '/groups/{groupId}/invites'],
      [HttpMethod.DELETE, '/groups/{groupId}/invites/{inviteId}'],
      [HttpMethod.POST, '/invites/accept'],
    ];
    for (const [method, routePath] of signedInRoutes) {
      api.addRoutes({ path: routePath, methods: [method], integration, authorizer });
    }

    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint });
    new CfnOutput(this, 'UserPoolId', { value: users.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: client.userPoolClientId });
    new CfnOutput(this, 'DatabaseEndpoint', {
      value: `${database.attrIdentifier}.dsql.${this.region}.on.aws`,
    });
    new CfnOutput(this, 'ApiRoleArn', { value: fn.role!.roleArn });
  }
}
