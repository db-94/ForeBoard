import { useState } from 'react';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorText, Field, Screen, Txt } from '@/components/ui';
import { useTheme } from '@/constants/theme';
import { useAction } from '@/lib/api';
import * as cognito from '@/lib/cognito';
import { stage } from '@/lib/config';
import { useSession } from '@/lib/session';

export function SignIn() {
  const theme = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Screen>
        <Txt type="title">ForeBoard</Txt>
        <Txt color="textSecondary">Plan rounds and keep score with your golf group.</Txt>
        {!stage ? <Txt>Sign-in isn&apos;t available yet.</Txt> : stage.cognito ? <EmailSignIn /> : <LocalSignIn />}
      </Screen>
    </SafeAreaView>
  );
}

function LocalSignIn() {
  const { signInLocally } = useSession();
  const { busy, error, run } = useAction();
  const [name, setName] = useState('');
  const submit = () => name.trim() && run(() => signInLocally(name.trim()));
  return (
    <>
      <Field
        label="Your name"
        help="Test sign-in for local development. Each name is a separate person."
        value={name}
        onChangeText={setName}
        onSubmitEditing={submit}
        maxLength={50}
        autoFocus
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Sign in" onPress={submit} disabled={busy || !name.trim()} />
    </>
  );
}

type Step = 'signIn' | 'signUp' | 'confirm' | 'forgot' | 'reset';

const TITLES: Record<Step, string> = {
  signIn: 'Sign in',
  signUp: 'Create an account',
  confirm: 'Confirm your email',
  forgot: 'Reset your password',
  reset: 'Choose a new password',
};
const SUBMIT: Record<Step, string> = {
  signIn: 'Sign in',
  signUp: 'Create account',
  confirm: 'Confirm',
  forgot: 'Send a code',
  reset: 'Save and sign in',
};
const MIN_PASSWORD = 10; // as in the user pool's password policy
const hasCode = (error: unknown, code: string) => error instanceof cognito.CognitoError && error.code === code;

function EmailSignIn() {
  const session = useSession();
  const { busy, error, run, clear } = useAction();
  const [step, setStep] = useState<Step>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState(session.notice);

  const go = (next: Step, message?: string) => {
    setStep(next);
    setNotice(message);
    setCode('');
    clear();
  };
  const sent = `We sent a code to ${email.trim()}. It can take a minute, and may be in your spam folder.`;

  const actions: Record<Step, () => Promise<void>> = {
    signIn: async () => {
      try {
        await session.signIn(email, password);
      } catch (e) {
        if (!hasCode(e, 'UserNotConfirmedException')) throw e;
        await cognito.resendCode(email);
        go('confirm', sent);
      }
    },
    signUp: async () => {
      await cognito.signUp(email, password);
      go('confirm', sent);
    },
    confirm: async () => {
      await cognito.confirmSignUp(email, code);
      if (password) {
        try {
          return await session.signIn(email, password);
        } catch {
          // The email is confirmed all the same, so carry on from the sign-in form.
        }
      }
      setPassword('');
      go('signIn', 'Your email is confirmed. Sign in, or reset your password if you’ve forgotten it.');
    },
    forgot: async () => {
      setPassword('');
      try {
        await cognito.forgotPassword(email);
        go('reset', `If ${email.trim()} has an account, we sent it a code. It may be in your spam folder.`);
      } catch (e) {
        // Cognito won't reset a password until the email is confirmed.
        if (!hasCode(e, 'InvalidParameterException')) throw e;
        await cognito.resendCode(email);
        go('confirm', `Confirm your email first. ${sent}`);
      }
    },
    reset: async () => {
      await cognito.resetPassword(email, code, password);
      try {
        await session.signIn(email, password);
      } catch {
        go('signIn', 'Your password is changed. Sign in with it.');
      }
    },
  };

  const asksEmail = step === 'signIn' || step === 'signUp' || step === 'forgot';
  const asksCode = step === 'confirm' || step === 'reset';
  const asksPassword = step !== 'confirm' && step !== 'forgot';
  const newPassword = step === 'signUp' || step === 'reset';
  const ready =
    (!asksEmail || /^\S+@\S+\.\S+$/.test(email.trim())) &&
    (!asksCode || /^\d{6}$/.test(code.trim())) &&
    (!asksPassword || password.length >= (newPassword ? MIN_PASSWORD : 1));
  const submit = () => {
    if (ready) void run(actions[step]);
  };
  const resend = () =>
    run(async () => {
      await (step === 'reset' ? cognito.forgotPassword(email) : cognito.resendCode(email));
      setNotice('We sent a new code. Use the latest one.');
    });

  const plain: TextInputProps = { autoCapitalize: 'none', autoCorrect: false, onSubmitEditing: submit };
  return (
    <>
      <Txt type="heading">{TITLES[step]}</Txt>
      {notice && <Txt role="status">{notice}</Txt>}
      {asksEmail && (
        <Field
          {...plain}
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="username"
        />
      )}
      {asksCode && (
        <Field
          {...plain}
          label="6-digit code"
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
        />
      )}
      {asksPassword && (
        <Field
          {...plain}
          key={newPassword ? 'new' : 'current'}
          label={step === 'reset' ? 'New password' : 'Password'}
          help={newPassword ? `At least ${MIN_PASSWORD} characters.` : undefined}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          maxLength={99}
          autoComplete={newPassword ? 'new-password' : 'current-password'}
          textContentType={newPassword ? 'newPassword' : 'password'}
        />
      )}
      <ErrorText>{error}</ErrorText>
      <Button title={SUBMIT[step]} onPress={submit} disabled={busy || !ready} />
      {asksCode && <Button title="Send a new code" kind="secondary" onPress={resend} disabled={busy} />}
      {step === 'signIn' ? (
        <>
          <Button title="Create an account" kind="secondary" onPress={() => go('signUp')} disabled={busy} />
          <Button title="Forgot your password?" kind="secondary" onPress={() => go('forgot')} disabled={busy} />
        </>
      ) : (
        <Button title="Back to sign in" kind="secondary" onPress={() => go('signIn')} disabled={busy} />
      )}
    </>
  );
}
