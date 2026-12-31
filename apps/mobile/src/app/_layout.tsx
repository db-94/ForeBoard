import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme, View } from 'react-native';

import { SignIn } from '@/components/sign-in';
import { useTheme } from '@/constants/theme';
import { RoundsProvider } from '@/lib/rounds';
import { SessionProvider, useSession } from '@/lib/session';

// Gives a screen opened from a link a way back to the list of groups.
export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  const theme = useTheme();
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const colors = {
    ...base.colors,
    primary: theme.accent,
    background: theme.background,
    card: theme.background,
    text: theme.text,
    border: theme.border,
  };
  return (
    <ThemeProvider value={{ ...base, colors }}>
      <SessionProvider>
        <StatusBar style="auto" />
        <App />
      </SessionProvider>
    </ThemeProvider>
  );
}

function App() {
  const theme = useTheme();
  const { session } = useSession();
  if (session === undefined) return <View style={{ flex: 1, backgroundColor: theme.background }} />;
  // Shown in place of the screens, so an invite link is still there after signing in.
  if (!session) return <SignIn />;
  return (
    // The key drops one person's screens before the next person sees them.
    <RoundsProvider key={session.token}>
      <Stack screenOptions={{ headerShadowVisible: false }}>
        <Stack.Screen name="index" options={{ title: 'Groups' }} />
        <Stack.Screen name="profile" options={{ title: 'Your profile' }} />
        <Stack.Screen name="join" options={{ title: 'Join a group' }} />
        <Stack.Screen name="invite/[token]" options={{ title: 'Join a group' }} />
        <Stack.Screen name="groups/new" options={{ title: 'New group' }} />
        <Stack.Screen name="groups/[groupId]/index" options={{ title: 'Group' }} />
        <Stack.Screen name="groups/[groupId]/invite" options={{ title: 'Invite people' }} />
        <Stack.Screen name="groups/[groupId]/plans/index" options={{ title: 'Plans' }} />
        <Stack.Screen name="groups/[groupId]/plans/new" options={{ title: 'Suggest a round' }} />
        <Stack.Screen name="groups/[groupId]/rounds/index" options={{ title: 'Rounds' }} />
        <Stack.Screen name="groups/[groupId]/rounds/new" options={{ title: 'New round' }} />
        <Stack.Screen name="groups/[groupId]/rounds/[roundId]/index" options={{ title: 'Round' }} />
        <Stack.Screen name="groups/[groupId]/rounds/[roundId]/score" options={{ title: 'Scores' }} />
        <Stack.Screen name="groups/[groupId]/courses/index" options={{ title: 'Courses' }} />
        <Stack.Screen name="groups/[groupId]/courses/new" options={{ title: 'Add a course' }} />
        <Stack.Screen name="groups/[groupId]/courses/[courseId]/index" options={{ title: 'Course' }} />
        <Stack.Screen name="groups/[groupId]/courses/[courseId]/new-tee" options={{ title: 'Add a tee' }} />
        <Stack.Screen name="groups/[groupId]/players/new" options={{ title: 'Add a guest' }} />
        <Stack.Screen name="groups/[groupId]/players/[playerId]" options={{ title: 'Edit guest' }} />
      </Stack>
    </RoundsProvider>
  );
}
