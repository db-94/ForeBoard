import { Link, type Href } from 'expo-router';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing, useTheme, type ThemeColor } from '@/constants/theme';

export function Screen({ children }: PropsWithChildren) {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.screen, { paddingBottom: bottom + Spacing.five }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      {children}
    </ScrollView>
  );
}

const textStyles = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
});

export function Txt({
  type = 'body',
  color = 'text',
  style,
  ...props
}: TextProps & { type?: keyof typeof textStyles; color?: ThemeColor }) {
  const theme = useTheme();
  const heading = type === 'title' || type === 'heading';
  return (
    <Text role={heading ? 'heading' : undefined} style={[textStyles[type], { color: theme[color] }, style]} {...props} />
  );
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <Txt role="alert" type="small" color="danger">
      {children}
    </Txt>
  );
}

/** What to show in place of data that isn't there yet. */
export function Loading({ error, retry }: { error?: string; retry: () => void }) {
  const theme = useTheme();
  if (!error) return <ActivityIndicator color={theme.accent} style={styles.loading} />;
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Button title="Try again" kind="secondary" onPress={retry} />
    </>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger';

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
}: {
  title: string;
  onPress?: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      role="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: primary ? theme.accent : 'transparent', borderColor: primary ? theme.accent : theme.border },
        (pressed || disabled) && styles.dimmed,
      ]}>
      <Text
        style={[styles.buttonText, { color: primary ? theme.onAccent : kind === 'danger' ? theme.danger : theme.text }]}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Field({ label, help, ...props }: TextInputProps & { label: string; help?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Txt type="small" color="textSecondary">
        {label}
      </Txt>
      <TextInput
        aria-label={label}
        placeholderTextColor={theme.textSecondary}
        style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]}
        {...props}
      />
      {help && (
        <Txt type="small" color="textSecondary">
          {help}
        </Txt>
      )}
    </View>
  );
}

/** A bordered list. Children are `Row`s. */
export function List({ children }: PropsWithChildren) {
  const theme = useTheme();
  return <View style={[styles.list, { backgroundColor: theme.card, borderColor: theme.border }]}>{children}</View>;
}

export function Row({
  title,
  detail,
  trailing,
  href,
  first,
}: {
  title: string;
  detail?: string;
  trailing?: ReactNode;
  href?: Href;
  first?: boolean;
}) {
  const theme = useTheme();
  const content = (
    <>
      <View style={styles.rowText}>
        <Txt>{title}</Txt>
        {detail && (
          <Txt type="small" color="textSecondary">
            {detail}
          </Txt>
        )}
      </View>
      {trailing}
      {href && (
        <Txt color="textSecondary" aria-hidden>
          ›
        </Txt>
      )}
    </>
  );
  const style = [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border }];
  if (!href) return <View style={style}>{content}</View>;
  return (
    <Link href={href} asChild>
      <Pressable style={StyleSheet.flatten(style)}>{content}</Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  screen: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.three,
    gap: Spacing.three,
  },
  loading: { marginTop: Spacing.five },
  button: {
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
  field: { gap: Spacing.one },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  list: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  rowText: { flex: 1 },
});
