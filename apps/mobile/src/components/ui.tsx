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

/** One choice from a few, side by side. */
export function Segments<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View role="radiogroup" aria-label={label} style={styles.segments}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.accent : 'transparent' },
            ]}>
            <Txt type="small" color={selected ? 'onAccent' : 'text'} style={styles.segmentText}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({ children }: PropsWithChildren) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>{children}</View>;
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

/** A `List` row that is a choice: one of several, or any number with `multiple`. */
export function OptionRow({
  title,
  detail,
  selected,
  onPress,
  first,
  multiple,
}: {
  title: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
  first?: boolean;
  multiple?: boolean;
}) {
  return (
    <Pressable role={multiple ? 'checkbox' : 'radio'} aria-checked={selected} onPress={onPress}>
      <Row title={title} detail={detail} first={first} trailing={selected && <Txt color="accent">✓</Txt>} />
    </Pressable>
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
  segments: { flexDirection: 'row', gap: Spacing.two },
  segment: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontWeight: '600' },
  card: { borderWidth: 1, borderRadius: 12, padding: Spacing.three, gap: 12 },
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
