import { Ionicons } from '@expo/vector-icons';
import { createContext, forwardRef, useContext, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Text } from './text';
import { cleanNumberText, showNumber } from '@/lib/number-input';
import { useTheme } from '@/theme';

interface FieldInfo {
  label?: string;
  required?: boolean;
  error?: string;
  hint?: string;
}

export const FieldContext = createContext<FieldInfo>({});

/**
 * What a screen reader should say for the control inside a `Field`. React
 * Native has no `<label for>`, so every control reads its name, and its error
 * or hint, from here instead of announcing only a placeholder.
 */
export function useFieldInfo() {
  const { label, required, error, hint } = useContext(FieldContext);
  return {
    label: label ? `${label}${required ? ', required' : ''}` : undefined,
    message: error ?? hint,
    invalid: Boolean(error),
  };
}

/**
 * A labelled form row.
 *
 * Label, hint and error all live here rather than in each input, so every field
 * on every screen has the same vertical rhythm and the same error placement —
 * the error slot is animated in below the control, never pushing the label.
 */
export function Field({
  label,
  required,
  error,
  hint,
  children,
  style,
}: {
  label?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const info = useMemo(() => ({ label, required, error, hint }), [label, required, error, hint]);
  return (
    <View style={[{ gap: theme.spacing.xs }, style]}>
      {!!label && (
        // The control announces the label itself, so this copy stays silent.
        <View
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ flexDirection: 'row', gap: 3 }}
        >
          <Text variant="label" tone="muted">
            {label}
          </Text>
          {required && (
            <Text variant="label" tone="danger">
              *
            </Text>
          )}
        </View>
      )}
      <FieldContext.Provider value={info}>{children}</FieldContext.Provider>
      {!!error && (
        <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)}>
          <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        </Animated.View>
      )}
      {!error && !!hint && (
        <Text variant="caption" tone="faint">
          {hint}
        </Text>
      )}
    </View>
  );
}

export interface InputProps extends Omit<TextInputProps, 'style'> {
  error?: boolean;
  /** Non-editable display value — styled distinctly from a disabled control. */
  readOnly?: boolean;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  rightSlot?: ReactNode;
  style?: ViewStyle;
  /** Unit shown inside the control's trailing edge, e.g. "kg". */
  suffix?: string;
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  { error, readOnly, leftIcon, rightSlot, suffix, style, multiline, ...rest },
  ref
) {
  const theme = useTheme();
  const field = useFieldInfo();
  const [focused, setFocused] = useState(false);
  const invalid = error || field.invalid;

  const borderColor = invalid ? theme.colors.danger : focused ? theme.colors.primary : theme.colors.border;

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: readOnly ? theme.colors.surfaceAlt : theme.colors.surface,
          borderColor,
          borderWidth: focused || invalid ? 1.5 : 1,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.spacing.md,
          minHeight: multiline ? 90 : 48,
          alignItems: multiline ? 'flex-start' : 'center',
          paddingVertical: multiline ? theme.spacing.md : 0,
          gap: theme.spacing.sm,
        },
        style,
      ]}
    >
      {leftIcon && <Ionicons name={leftIcon} size={17} color={theme.colors.faintText} />}
      <TextInput
        ref={ref}
        accessibilityLabel={field.label ?? rest.placeholder}
        accessibilityHint={field.message}
        aria-invalid={invalid || undefined}
        editable={!readOnly}
        multiline={multiline}
        placeholderTextColor={theme.colors.faintText}
        style={[
          theme.typography.body,
          {
            flex: 1,
            // A browser's input is otherwise never narrower than its default size.
            minWidth: 0,
            color: readOnly ? theme.colors.mutedText : theme.colors.text,
            paddingVertical: multiline ? 0 : 12,
            textAlignVertical: multiline ? 'top' : 'center',
          },
          // The wrapper's border already shows focus.
          Platform.OS === 'web' ? { outlineStyle: 'none' as 'solid' } : null,
        ]}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
      />
      {!!suffix && (
        <Text variant="caption" tone="faint">
          {suffix}
        </Text>
      )}
      {rightSlot}
    </View>
  );
});

/**
 * Numeric input that keeps `''` distinct from `0`, as the web forms do.
 *
 * What was typed stays on screen until the box is left. Echoing the parsed
 * number back on every key makes "1." and "1.0" impossible to type, and
 * rewrites a figure the form is calculating while it is being edited.
 */
export function NumberInput({
  value,
  onChangeValue,
  digits,
  integer,
  allowNegative,
  onBlur,
  ...rest
}: Omit<InputProps, 'value' | 'onChangeText'> & {
  value: number | string | undefined | null;
  onChangeValue: (value: number | '') => void;
  /** Decimals shown when the box is not being typed in, for calculated figures. */
  digits?: number;
  /** Whole numbers only — bag counts. */
  integer?: boolean;
  allowNegative?: boolean;
}) {
  const [typed, setTyped] = useState<string | null>(null);

  return (
    <Input
      keyboardType={allowNegative ? 'numbers-and-punctuation' : integer ? 'number-pad' : 'decimal-pad'}
      inputMode={allowNegative ? undefined : integer ? 'numeric' : 'decimal'}
      selectTextOnFocus={false}
      {...rest}
      value={typed ?? showNumber(value, digits)}
      onChangeText={(text) => {
        const cleaned = cleanNumberText(text, { integer, allowNegative });
        setTyped(cleaned);
        const parsed = Number(cleaned);
        onChangeValue(cleaned === '' || !Number.isFinite(parsed) ? '' : parsed);
      }}
      onBlur={(e) => {
        setTyped(null);
        onBlur?.(e);
      }}
    />
  );
}

/** Password input with a reveal toggle. */
export const PasswordInput = forwardRef<TextInput, InputProps>(function PasswordInput(props, ref) {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <Input
      ref={ref}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      rightSlot={
        <Pressable
          hitSlop={10}
          onPress={() => setVisible((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          style={{ minHeight: 44, minWidth: 32, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={19} color={theme.colors.faintText} />
        </Pressable>
      }
      {...props}
    />
  );
});

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row' },
});
