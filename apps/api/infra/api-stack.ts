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

import { routes } from '../src/app';

export const STAGES = ['gamma', 'prod'] as const;

export interface ApiStackProps extends StackProps {
  stage: (typeof STAGES)[number];
}

export class ApiStack extends Stack {
  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);

    const database = new CfnCluster(this, 'Database', {
      deletionProtectionEnabled: true,
      tags: [{ key: 'foreboard-stage', value: props.stage }], // the deploy role is limited by this
    });
    database.applyRemovalPolicy(RemovalPolicy.RETAIN);

    const users = new UserPool(this, 'Users', {
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      passwordPolicy: {
        minLength: 10, // the app says so too, in components/sign-in.tsx
        requireLowercase: false,
        requireUppercase: false,
        requireDigits: false,
        requireSymbols: false,
      },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const client = users.addClient('App', {
      authFlows: { userPassword: true }, // sent over HTTPS, straight from the app to Cognito
      disableOAuth: true, // the app has its own sign-in screens
      preventUserExistenceErrors: true,
      refreshTokenValidity: Duration.days(180), // how long someone can go without opening the app
    });

    const fn = new NodejsFunction(this, 'ApiFunction', {
      entry: path.join(__dirname, '../src/handler.ts'),
      runtime: Runtime.NODEJS_24_X,
      memorySize: 256, // at the default 128 it runs close to full; more also gives it more CPU
      timeout: Duration.seconds(10),
      environment: {
        DSQL_ENDPOINT: `${database.attrIdentifier}.dsql.${this.region}.on.aws`,
        DB_USER: 'foreboard_api', // created by scripts/migrate.ts
      },
      // Bundle the AWS SDK too, rather than rely on the runtime having the DSQL signer.
      bundling: { externalModules: ['pg-native'] },
    });
    fn.addToRolePolicy(
      new PolicyStatement({ actions: ['dsql:DbConnect'], resources: [database.attrResourceArn] }),
    );
    const integration = new HttpLambdaIntegration('ApiIntegration', fn, {
      // One permission for the whole API. One per route would outgrow Lambda's policy limit.
      scopePermissionToRoute: false,
    });

    const api = new HttpApi(this, 'HttpApi', {
      // Local web dev against gamma only. Add each stage's hosted web address when there is one.
      corsPreflight:
        props.stage === 'gamma'
          ? {
              allowOrigins: ['http://localhost:8081', 'http://localhost:8090'],
              allowMethods: [CorsHttpMethod.ANY],
              allowHeaders: ['authorization', 'content-type'],
            }
          : undefined,
    });
    api.addRoutes({ path: '/health', methods: [HttpMethod.GET], integration });
    const authorizer = new HttpUserPoolAuthorizer('Authorizer', users, { userPoolClients: [client] });
    for (const routeKey of Object.keys(routes)) {
      const [method, routePath] = routeKey.split(' ');
      api.addRoutes({ path: routePath, methods: [method as HttpMethod], integration, authorizer });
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
