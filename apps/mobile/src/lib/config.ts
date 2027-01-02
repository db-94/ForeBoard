import { Platform } from 'react-native';

interface Stage {
  apiUrl: string;
  /** Null for the API on this computer, which has a stand-in sign-in. */
  cognito: { region: string; clientId: string } | null;
}

// An Android emulator reaches the computer it runs on at 10.0.2.2.
const LOCAL_URL = `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:8787`;

// None of this is secret: it is in every copy of the app. The values are outputs of the CDK stacks.
const STAGES: Record<string, Stage> = {
  gamma: {
    apiUrl: 'https://91y60fa8ri.execute-api.us-west-2.amazonaws.com',
    cognito: { region: 'us-west-2', clientId: '3kl54pbmars0d55u7o00qidjip' },
  },
  prod: {
    apiUrl: 'https://1jnr24b9yi.execute-api.us-west-2.amazonaws.com',
    cognito: { region: 'us-west-2', clientId: '1g7gl0p1nm3stqs8k014v665g3' },
  },
};
// Never in a release build, where anyone could sign in as anyone.
if (__DEV__) STAGES.local = { apiUrl: process.env.EXPO_PUBLIC_API_URL ?? LOCAL_URL, cognito: null };

export const stageName = process.env.EXPO_PUBLIC_STAGE ?? (__DEV__ ? 'local' : 'prod');
/** Undefined if this build is for a stage that isn't set up yet. */
export const stage: Stage | undefined = STAGES[stageName];
