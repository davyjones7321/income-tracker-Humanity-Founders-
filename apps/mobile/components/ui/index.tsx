import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {
  KeyboardTypeOptions,
  StyleProp,
  TextInputProps,
  TextStyle,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  colors,
  fontFamily,
  layout,
  radius,
  shadows,
  spacing,
  toneStyles,
  typography,
} from '@/theme/tokens';
import type { Tone } from '@/theme/tokens';

export type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function AmbientBackdrop() {
  const drift1 = useRef(new Animated.Value(0)).current;
  const drift2 = useRef(new Animated.Value(0)).current;
  const drift3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = (val: Animated.Value, duration: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: 1,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
    const a1 = loop(drift1, 6500);
    const a2 = loop(drift2, 8200);
    const a3 = loop(drift3, 7400);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [drift1, drift2, drift3]);

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        Platform.OS === 'web'
          ? ({
              backgroundImage:
                'radial-gradient(circle at 15% 15%, rgba(0, 201, 183, 0.22) 0%, transparent 45%), radial-gradient(circle at 85% 25%, rgba(139, 92, 246, 0.20) 0%, transparent 45%), radial-gradient(circle at 30% 85%, rgba(245, 158, 11, 0.18) 0%, transparent 50%)',
            } as ViewStyle)
          : null,
      ]}
    >
      <Animated.View
        style={[
          styles.blob,
          styles.blobTeal,
          {
            transform: [
              { translateX: drift1.interpolate({ inputRange: [0, 1], outputRange: [-18, 42] }) },
              { translateY: drift1.interpolate({ inputRange: [0, 1], outputRange: [-10, 36] }) },
              { scale: drift1.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.12] }) },
            ],
            opacity: drift1.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }),
          },
        ]}
      />
      <Animated.View
        style={[
          styles.blob,
          styles.blobLavender,
          {
            transform: [
              { translateX: drift2.interpolate({ inputRange: [0, 1], outputRange: [20, -45] }) },
              { translateY: drift2.interpolate({ inputRange: [0, 1], outputRange: [30, -28] }) },
              { scale: drift2.interpolate({ inputRange: [0, 1], outputRange: [1.08, 0.92] }) },
            ],
            opacity: drift2.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
          },
        ]}
      />
      <Animated.View
        style={[
          styles.blob,
          styles.blobAmber,
          {
            transform: [
              { translateX: drift3.interpolate({ inputRange: [0, 1], outputRange: [-12, 48] }) },
              { translateY: drift3.interpolate({ inputRange: [0, 1], outputRange: [18, -32] }) },
              { scale: drift3.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.1] }) },
            ],
            opacity: drift3.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0.95] }),
          },
        ]}
      />
    </View>
  );
}

interface ScreenProps {
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  ambient?: boolean;
  footer?: React.ReactNode;
}

export function Screen({
  children,
  scroll = true,
  contentStyle,
  edges = ['top', 'bottom'],
  ambient = false,
  footer,
}: ScreenProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const isFocused = useIsFocused();

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, []);

  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      style={styles.flex}
      contentContainerStyle={[styles.screenContent, contentStyle]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, styles.screenContent, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView
      style={[styles.screen, !isFocused && styles.hiddenScreen]}
      pointerEvents={isFocused ? 'auto' : 'none'}
      edges={edges}
    >
      {ambient ? <AmbientBackdrop /> : null}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {body}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function ContentWidth({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.contentWidth, style]}>{children}</View>;
}

export function Card({
  children,
  style,
  tone = 'neutral',
  padded = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: Tone;
  padded?: boolean;
}) {
  const palette = toneStyles[tone];
  return (
    <View
      style={[
        styles.card,
        padded && styles.cardPadded,
        tone !== 'neutral' && { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.divider, style]} />;
}

/* ------------------------------------------------------------------ */
/* Type                                                                */
/* ------------------------------------------------------------------ */

export function Title({
  children,
  style,
  variant = 'title',
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  variant?: 'display' | 'hero' | 'title' | 'heading';
}) {
  return <Text style={[typography[variant], style]}>{children}</Text>;
}

export function Body({
  children,
  style,
  muted = false,
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  muted?: boolean;
  numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[muted ? typography.bodyMuted : typography.body, style]}>
      {children}
    </Text>
  );
}

export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[typography.label, styles.labelSpacing, style]}>{children}</Text>;
}

export function Money({
  value,
  size = 'money',
  style,
}: {
  value: string;
  size?: 'money' | 'title' | 'heading' | 'body';
  style?: StyleProp<TextStyle>;
}) {
  return <Text style={[typography[size], styles.tabular, style]}>{value}</Text>;
}

export function SectionHeader({
  title,
  subtitle,
  action,
  style,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={styles.flex}>
        <Text style={typography.heading}>{title}</Text>
        {subtitle ? <Text style={[typography.caption, styles.sectionSubtitle]}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
  icon,
  style,
}: {
  label: string;
  tone?: Tone;
  icon?: IoniconName;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = toneStyles[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg, borderColor: palette.border }, style]}>
      {icon ? <Ionicons name={icon} size={12} color={palette.fg} /> : null}
      <Text style={[styles.badgeText, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <View style={styles.logoRow}>
      <View style={styles.logoMark}>
        <View style={styles.logoEye} />
        <View style={[styles.logoEye, styles.logoEyeRight]} />
      </View>
      {!compact ? <Text style={styles.logoText}>nemo</Text> : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IoniconName;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  fullWidth?: boolean;
  size?: 'md' | 'sm';
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  iconPosition = 'right',
  loading = false,
  disabled = false,
  style,
  fullWidth = true,
  size = 'md',
}: ButtonProps) {
  const inactive = disabled || loading;
  const palette = {
    primary: { background: colors.teal, border: colors.teal, text: colors.white },
    secondary: { background: colors.surface, border: colors.borderStrong, text: colors.ink },
    ghost: { background: 'transparent', border: 'transparent', text: colors.tealDeep },
    danger: { background: colors.coralTint, border: '#FFD5DE', text: '#B91C1C' },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.buttonSmall,
        {
          backgroundColor: palette.background,
          borderColor: palette.border,
          opacity: inactive ? 0.55 : pressed ? 0.86 : 1,
          transform: [{ scale: pressed && !inactive ? 0.985 : 1 }],
        },
        fullWidth && styles.fullWidth,
        variant === 'primary' && !inactive && shadows.glowTeal,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        <>
          {icon && iconPosition === 'left' ? (
            <Ionicons name={icon} size={18} color={palette.text} />
          ) : null}
          <Text style={[styles.buttonText, { color: palette.text }, size === 'sm' && styles.buttonTextSmall]}>
            {label}
          </Text>
          {icon && iconPosition === 'right' ? (
            <Ionicons name={icon} size={18} color={palette.text} />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  tone = 'neutral',
  size = 42,
}: {
  icon: IoniconName;
  onPress: () => void;
  label: string;
  tone?: 'neutral' | 'teal' | 'coral';
  size?: number;
}) {
  const palette = {
    neutral: { background: colors.surface, border: colors.border, color: colors.inkMuted },
    teal: { background: colors.tealTint, border: '#C8F2EC', color: colors.tealDeep },
    coral: { background: colors.coralTint, border: '#FFD5DE', color: colors.coral },
  }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: palette.background,
          borderColor: palette.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.46)} color={palette.color} />
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  helper?: string;
  error?: string | null;
  prefix?: string;
  icon?: IoniconName;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}

export function TextField({
  label,
  helper,
  error,
  prefix,
  icon,
  containerStyle,
  inputStyle,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.fieldWrap, containerStyle]}>
      {label ? <Label>{label}</Label> : null}
      <View
        style={[
          styles.inputShell,
          focused && styles.inputShellFocused,
          Boolean(error) && styles.inputShellError,
        ]}
      >
        {icon ? <Ionicons name={icon} size={18} color={colors.inkFaint} /> : null}
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          {...rest}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          placeholderTextColor={colors.inkFaint}
          style={[styles.input, inputStyle]}
        />
      </View>
      {error ? (
        <Text style={styles.fieldError}>{error}</Text>
      ) : helper ? (
        <Text style={styles.fieldHelper}>{helper}</Text>
      ) : null}
    </View>
  );
}

export function AmountField({
  label,
  value,
  onChangeText,
  placeholder = '0',
  helper,
  error,
  containerStyle,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  helper?: string;
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={(next) => onChangeText(next.replace(/[^0-9.,]/g, ''))}
      placeholder={placeholder}
      prefix="$"
      keyboardType={'decimal-pad' as KeyboardTypeOptions}
      inputMode="decimal"
      helper={helper}
      error={error}
      containerStyle={containerStyle}
    />
  );
}

export function ToggleRow({
  title,
  description,
  value,
  onValueChange,
  icon,
}: {
  title: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  icon?: IoniconName;
}) {
  return (
    <View style={styles.toggleRow}>
      {icon ? (
        <View style={styles.toggleIcon}>
          <Ionicons name={icon} size={18} color={colors.tealDeep} />
        </View>
      ) : null}
      <View style={styles.flex}>
        <Text style={typography.body}>{title}</Text>
        {description ? <Text style={[typography.caption, styles.toggleDescription]}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.surfaceSunken, true: colors.tealSoft }}
        thumbColor={value ? colors.tealDeep : colors.white}
        ios_backgroundColor={colors.surfaceSunken}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Selection                                                           */
/* ------------------------------------------------------------------ */

export interface ChipOption {
  value: string;
  label: string;
  emoji?: string;
}

export function ChoiceGroup({
  options,
  selected,
  onToggle,
  multiple = false,
  columns = 2,
  error,
}: {
  options: ChipOption[];
  selected: string[];
  onToggle: (value: string) => void;
  multiple?: boolean;
  columns?: number;
  error?: string | null;
}) {
  return (
    <View>
      <View style={styles.chipGrid}>
        {options.map((option) => {
          const isSelected = selected.includes(option.value);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => onToggle(option.value)}
              style={({ pressed }) => [
                styles.chip,
                {
                  width: (columns === 1 ? '100%' : columns === 3 ? '31.5%' : '48.5%') as `${number}%`,
                  backgroundColor: isSelected ? colors.tealTint : colors.surface,
                  borderColor: isSelected ? colors.teal : colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              {option.emoji ? <Text style={styles.chipEmoji}>{option.emoji}</Text> : null}
              <Text
                style={[
                  styles.chipLabel,
                  { color: isSelected ? colors.tealDeep : colors.inkMuted },
                ]}
                numberOfLines={2}
              >
                {option.label}
              </Text>
              {isSelected ? (
                <View style={styles.chipCheck}>
                  <Ionicons name="checkmark" size={11} color={colors.white} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
      {multiple ? <Text style={styles.multiHint}>Pick as many as apply.</Text> : null}
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string; icon?: IoniconName }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segmented, style]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.segmentedItem, active && styles.segmentedItemActive]}
          >
            {option.icon ? (
              <Ionicons
                name={option.icon}
                size={15}
                color={active ? colors.tealDeep : colors.inkMuted}
              />
            ) : null}
            <Text style={[styles.segmentedLabel, active && styles.segmentedLabelActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Progress and feedback                                               */
/* ------------------------------------------------------------------ */

export function ProgressBar({
  value,
  color = colors.teal,
  track = colors.surfaceSunken,
  height = 8,
  style,
}: {
  value: number;
  color?: string;
  track?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const percent = Math.min(100, Math.max(0, value * 100));
  return (
    <View style={[styles.progressTrack, { backgroundColor: track, height }, style]}>
      <View
        style={[
          styles.progressFill,
          { width: `${percent}%`, backgroundColor: color, height },
        ]}
      />
    </View>
  );
}

export function StepIndicator({
  total,
  current,
  labels,
}: {
  total: number;
  current: number;
  labels?: string[];
}) {
  return (
    <View>
      <View style={styles.stepRow}>
        {Array.from({ length: total }, (_, index) => {
          const step = index + 1;
          const complete = step < current;
          const active = step === current;
          return (
            <View
              key={step}
              style={[
                styles.stepSegment,
                {
                  backgroundColor: active
                    ? colors.teal
                    : complete
                      ? colors.tealSoft
                      : colors.surfaceSunken,
                  flex: active ? 1.6 : 1,
                },
              ]}
            />
          );
        })}
      </View>
      {labels?.[current - 1] ? (
        <Text style={[typography.caption, styles.stepLabel]}>{labels[current - 1]}</Text>
      ) : null}
    </View>
  );
}

export function Notice({
  message,
  tone = 'info',
  icon,
  action,
  style,
}: {
  message: string;
  tone?: Tone;
  icon?: IoniconName;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = toneStyles[tone];
  const fallbackIcon: IoniconName =
    tone === 'alert' ? 'alert-circle' : tone === 'warning' ? 'warning' : tone === 'positive' ? 'checkmark-circle' : 'information-circle';
  return (
    <View
      style={[
        styles.notice,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      <Ionicons name={icon ?? fallbackIcon} size={18} color={palette.fg} />
      <Text style={[styles.noticeText, { color: palette.fg }]}>{message}</Text>
      {action}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: IoniconName;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={26} color={colors.tealDeep} />
      </View>
      <Text style={[typography.heading, styles.centerText]}>{title}</Text>
      <Text style={[typography.bodyMuted, styles.centerText, styles.emptyBody]}>{body}</Text>
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Text style={[styles.avatarText, { fontSize: size * 0.36 }]}>{letters || 'N'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fullWidth: { width: '100%' },
  screen: { flex: 1, backgroundColor: 'transparent' },
  hiddenScreen: { opacity: 0 },
  screenContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  contentWidth: { width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  footer: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.md,
    paddingTop: spacing.sm,
    backgroundColor: 'rgba(255, 252, 248, 0.25)',
  },
  blob: { position: 'absolute', borderRadius: 999 },
  blobTeal: {
    width: 380,
    height: 380,
    top: -110,
    left: -90,
    backgroundColor: 'rgba(0, 201, 183, 0.28)',
    opacity: 1,
  },
  blobLavender: {
    width: 360,
    height: 360,
    top: 140,
    right: -130,
    backgroundColor: 'rgba(139, 92, 246, 0.24)',
    opacity: 1,
  },
  blobAmber: {
    width: 340,
    height: 340,
    bottom: -80,
    left: -70,
    backgroundColor: 'rgba(245, 158, 11, 0.22)',
    opacity: 1,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' } as ViewStyle) : {}),
    ...shadows.card,
  },
  cardPadded: { padding: spacing.lg },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.lg },
  labelSpacing: { marginBottom: spacing.sm },
  tabular: { fontVariant: ['tabular-nums'] },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  sectionSubtitle: { marginTop: 2 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  badgeText: {
    fontFamily,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logoMark: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.teal,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    ...shadows.glowTeal,
  },
  logoEye: { width: 5, height: 7, borderRadius: 3, backgroundColor: colors.white },
  logoEyeRight: { height: 6 },
  logoText: {
    fontFamily,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: colors.ink,
  },
  button: {
    minHeight: 54,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  buttonSmall: { minHeight: 42, paddingHorizontal: spacing.lg, borderRadius: radius.sm },
  buttonText: { fontFamily, fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  buttonTextSmall: { fontSize: 14 },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  fieldWrap: { marginBottom: spacing.lg },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    minHeight: 54,
    paddingHorizontal: spacing.lg,
  },
  inputShellFocused: { borderColor: colors.teal, backgroundColor: 'rgba(255, 255, 255, 0.18)' },
  inputShellError: { borderColor: colors.coral },
  input: {
    flex: 1,
    fontFamily,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
  },
  prefix: { fontFamily, fontSize: 16, fontWeight: '700', color: colors.inkFaint },
  fieldHelper: { ...typography.caption, marginTop: 6 },
  fieldError: { ...typography.caption, color: colors.coral, marginTop: 6, fontWeight: '700' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  toggleIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleDescription: { marginTop: 2 },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  chip: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  chipEmoji: { fontSize: 15 },
  chipLabel: { fontFamily, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  chipCheck: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiHint: { ...typography.caption, marginTop: spacing.sm },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSunken,
    borderRadius: radius.sm,
    padding: 4,
    gap: 4,
  },
  segmentedItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.xs,
  },
  segmentedItemActive: { backgroundColor: colors.surface, ...shadows.card },
  segmentedLabel: { fontFamily, fontSize: 13, fontWeight: '700', color: colors.inkMuted },
  segmentedLabelActive: { color: colors.tealDeep },
  progressTrack: { width: '100%', borderRadius: radius.pill, overflow: 'hidden' },
  progressFill: { borderRadius: radius.pill },
  stepRow: { flexDirection: 'row', gap: 6 },
  stepSegment: { height: 5, borderRadius: radius.pill },
  stepLabel: { marginTop: spacing.sm, letterSpacing: 0.3 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  noticeText: { flex: 1, fontFamily, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.lg,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyBody: { marginTop: spacing.xs, maxWidth: 320 },
  emptyAction: { marginTop: spacing.lg },
  centerText: { textAlign: 'center' },
  avatar: {
    backgroundColor: colors.tealTint,
    borderWidth: 1,
    borderColor: '#C8F2EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily, fontWeight: '800', color: colors.tealDeep },
});
