import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Banner({ children, tone = 'amber' }: { children: ReactNode; tone?: 'amber' | 'error' }) {
  return (
    <View style={[styles.banner, tone === 'error' ? styles.bannerError : null]}>
      <Text style={[styles.bannerText, tone === 'error' ? styles.bannerErrorText : null]}>{children}</Text>
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'secondary';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        variant === 'outline' ? styles.buttonOutline : null,
        variant === 'ghost' ? styles.buttonGhost : null,
        variant === 'secondary' ? styles.buttonSecondary : null,
        disabled ? styles.buttonDisabled : null,
        pressed ? styles.pressed : null,
        style,
      ]}>
      <Text
        style={[
          styles.buttonText,
          variant === 'outline' || variant === 'ghost' ? styles.buttonTextDark : null,
          variant === 'secondary' ? styles.buttonTextDark : null,
        ]}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={Colors.muted} style={styles.input} {...props} />
    </View>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={Colors.brand} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected ? styles.chipSelected : null]}>
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, bold ? styles.bold : null]}>{label}</Text>
      <Text style={[styles.rowValue, bold ? styles.bold : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  title: { fontSize: 28, fontWeight: '700', color: Colors.text },
  muted: { color: Colors.muted, fontSize: 14 },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: Spacing.sm,
  },
  banner: { backgroundColor: Colors.amberBg, borderRadius: Radius.md, padding: Spacing.md },
  bannerError: { backgroundColor: '#FEF2F2' },
  bannerText: { color: Colors.amberText, fontSize: 13 },
  bannerErrorText: { color: Colors.danger },
  button: {
    backgroundColor: Colors.brand,
    borderRadius: Radius.md,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  buttonOutline: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  buttonGhost: { backgroundColor: 'transparent' },
  buttonSecondary: { backgroundColor: Colors.white },
  buttonDisabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  buttonText: { color: Colors.white, fontWeight: '600', fontSize: 15 },
  buttonTextDark: { color: Colors.text },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: Colors.text },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: Colors.text,
  },
  loading: { padding: Spacing.lg, alignItems: 'center', gap: Spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipSelected: { backgroundColor: Colors.brand, borderColor: Colors.brand },
  chipText: { color: Colors.text, fontSize: 13 },
  chipTextSelected: { color: Colors.white, fontWeight: '600' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowLabel: { color: Colors.muted },
  rowValue: { color: Colors.text },
  bold: { fontWeight: '700', color: Colors.text },
});
