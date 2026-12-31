import { stage } from './config';

/** `code` is Cognito's name for the error, or 'Network'. `message` is fit to show. */
export class CognitoError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const TOO_MANY = 'Too many tries. Wait a while, then try again.';
const MESSAGES: Record<string, string> = {
  UsernameExistsException: 'There’s already an account with that email. Sign in, or reset your password.',
  CodeMismatchException: 'That code isn’t right. Check it and try again.',
  ExpiredCodeException: 'That code has expired. Send a new one.',
  InvalidPasswordException: 'Use a password with at least 10 characters.',
  CodeDeliveryFailureException: 'The email couldn’t be sent. Check the address and try again.',
  LimitExceededException: TOO_MANY,
  TooManyRequestsException: TOO_MANY,
  TooManyFailedAttemptsException: TOO_MANY,
};

async function call<T>(operation: string, body: object): Promise<T> {
  if (!stage?.cognito) throw new Error('This build has no Cognito settings');
  const { region, clientId } = stage.cognito;
  let response: Response;
  let value: { __type?: string; message?: string } | undefined;
  try {
    response = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': `AWSCognitoIdentityProviderService.${operation}`,
      },
      body: JSON.stringify({ ClientId: clientId, ...body }),
    });
    const text = await response.text();
    value = text ? JSON.parse(text) : undefined;
  } catch {
    throw new CognitoError('Network', 'Can’t reach ForeBoard. Check your connection and try again.');
  }
  if (response.ok) return value as T;
  const code = value?.__type?.split('#').pop() ?? 'Unknown';
  // Cognito reports a lockout with the same code as a wrong password.
  const locked = code === 'NotAuthorizedException' && /attempts exceeded/i.test(value?.message ?? '');
  throw new CognitoError(code, locked ? TOO_MANY : (MESSAGES[code] ?? 'Something went wrong. Try again.'));
}

// The user pool treats capitals in an email as different, so they are always sent the same way.
const username = (email: string) => email.trim().toLowerCase();

export interface Tokens {
  accessToken: string;
  /** Milliseconds since 1970, by this device's clock. */
  expiresAt: number;
}
interface AuthResult {
  AuthenticationResult?: { AccessToken: string; ExpiresIn: number; RefreshToken?: string };
}

function readTokens({ AuthenticationResult: result }: AuthResult) {
  // Set when Cognito wants another step, such as MFA, which the user pool doesn't use.
  if (!result) throw new CognitoError('Challenge', 'This account needs a sign-in step the app doesn’t support.');
  return { accessToken: result.AccessToken, expiresAt: Date.now() + result.ExpiresIn * 1000, refresh: result.RefreshToken };
}

export async function signIn(email: string, password: string): Promise<Tokens & { refreshToken: string }> {
  try {
    const { refresh, ...tokens } = readTokens(
      await call<AuthResult>('InitiateAuth', {
        AuthFlow: 'USER_PASSWORD_AUTH',
        AuthParameters: { USERNAME: username(email), PASSWORD: password },
      }),
    );
    return { ...tokens, refreshToken: refresh! };
  } catch (error) {
    if (error instanceof CognitoError && error.code === 'NotAuthorizedException' && error.message !== TOO_MANY) {
      throw new CognitoError(error.code, 'That email and password don’t match an account.');
    }
    throw error;
  }
}

export async function refresh(refreshToken: string): Promise<Tokens> {
  const { accessToken, expiresAt } = readTokens(
    await call<AuthResult>('InitiateAuth', {
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: { REFRESH_TOKEN: refreshToken },
    }),
  );
  return { accessToken, expiresAt };
}

export const revoke = (refreshToken: string) => call('RevokeToken', { Token: refreshToken });

export const signUp = (email: string, password: string) =>
  call('SignUp', {
    Username: username(email),
    Password: password,
    UserAttributes: [{ Name: 'email', Value: username(email) }],
  });

export async function confirmSignUp(email: string, code: string) {
  try {
    await call('ConfirmSignUp', { Username: username(email), ConfirmationCode: code.trim() });
  } catch (error) {
    // Already confirmed, such as when the first answer never arrived.
    if (!(error instanceof CognitoError && error.code === 'NotAuthorizedException')) throw error;
  }
}

export const resendCode = (email: string) => call('ResendConfirmationCode', { Username: username(email) });

export const forgotPassword = (email: string) => call('ForgotPassword', { Username: username(email) });

export const resetPassword = (email: string, code: string, password: string) =>
  call('ConfirmForgotPassword', { Username: username(email), ConfirmationCode: code.trim(), Password: password });

/** The user's permanent ID. The API checks the token; this only reads it. */
export function userId(accessToken: string): string {
  const payload = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='))).sub;
}
