import { useState } from 'react';
import { View, type ViewStyle } from 'react-native';

import { FieldContext, Input } from './field';
import { Select, type Option } from './select';
import countries from '@/lib/country-codes.json';
import { joinPhone, splitPhone } from '@/lib/phone';
import { useTheme } from '@/theme';

const HOME = 'IN';

// Several countries share a dialling code, so options go by country.
const OPTIONS: Option[] = countries
  .map((country) => ({
    value: country.code,
    label: `${country.code} (${country.dial_code})`,
    description: country.name,
  }))
  .sort((a, b) => Number(b.value === HOME) - Number(a.value === HOME));

const dialCodeOf = (country: string) => countries.find((entry) => entry.code === country)?.dial_code ?? '+91';

/** A mobile number with its country code, stored as "+91 9876543210". */
export function PhoneInput({
  value,
  onChange,
  label,
  style,
}: {
  value?: string | null;
  onChange: (value: string) => void;
  /** Names both controls for a screen reader. */
  label: string;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const { code, number } = splitPhone(value);
  // Kept while the number is blank, when nothing is stored to read it back from.
  const [chosen, setChosen] = useState<string | null>(null);
  const country =
    chosen && (!number || dialCodeOf(chosen) === code)
      ? chosen
      : (OPTIONS.find((option) => dialCodeOf(option.value) === code)?.value ?? HOME);

  return (
    // Each control carries its own name here, not the surrounding field's.
    <FieldContext.Provider value={{}}>
      <View style={[{ flexDirection: 'row', gap: theme.spacing.sm }, style]}>
        <View style={{ width: 124 }}>
          <Select
            value={country}
            options={OPTIONS}
            title={`${label} country code`}
            compact
            onChange={(next) => {
              setChosen(next);
              onChange(joinPhone(dialCodeOf(next), number));
            }}
          />
        </View>
        <Input
          accessibilityLabel={label}
          value={number}
          placeholder="Phone number"
          keyboardType="phone-pad"
          autoComplete="tel"
          onChangeText={(text) => onChange(joinPhone(dialCodeOf(country), text))}
          style={{ flex: 1 }}
        />
      </View>
    </FieldContext.Provider>
  );
}
