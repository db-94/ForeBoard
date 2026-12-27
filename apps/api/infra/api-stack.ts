import path from 'node:path';

import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { UserPool } from 'aws-cdk-lib/aws-cognito';
import { CfnCluster } from 'aws-cdk-lib/aws-dsql';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import type { Construct } from 'constructs';

export class ApiStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // The Lambda gets no database access yet; that comes with the schema.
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
    });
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
    api.addRoutes({
      path: '/me',
      methods: [HttpMethod.GET],
      integration,
      authorizer: new HttpUserPoolAuthorizer('Authorizer', users, { userPoolClients: [client] }),
    });

    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint });
    new CfnOutput(this, 'UserPoolId', { value: users.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: client.userPoolClientId });
    new CfnOutput(this, 'DatabaseId', { value: database.attrIdentifier });
  }
}
