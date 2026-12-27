/** Duration, distance, incline/elevation, calories and notes: shared by the manual screen and the finish review. */
import React from 'react';
import { View } from 'react-native';
import { activityInfo } from '@shared/utils/cardioMath';
import type { CardioActivity } from '@shared/types/cardio';
import type { DetailValues } from '@shared/utils/cardioForm';
import { fonts } from '@/theme';
import { Field, Text } from '@/components/ui';

const digits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 3);
const dec = (v: string) => v.replace(/[^0-9.,]/g, '').slice(0, 8);

export const SessionForm: React.FC<{
  activity: CardioActivity;
  values: DetailValues;
  onChange: (patch: Partial<DetailValues>) => void;
  distanceHint?: string;
  elevationHint?: string;
}> = ({ activity, values, onChange, distanceHint, elevationHint }) => {
  const info = activityInfo(activity);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Duration (moving time)</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['h', 'Hours'], ['m', 'Minutes'], ['s', 'Seconds']] as const).map(([k, label]) => (
            <View key={k} style={{ flex: 1 }}>
              <Field
                value={values[k]}
                onChangeText={(v) => onChange({ [k]: digits(v) })}
                keyboardType="number-pad"
                placeholder={label}
                maxLength={3}
                accessibilityLabel={label}
                style={{ fontFamily: fonts.mono }}
              />
            </View>
          ))}
        </View>
        <Text v="small" tone="muted">At least 1 minute, at most 24 hours.</Text>
      </View>
      {info.usesDistance ? (
        <Field
          label="Distance (km)"
          value={values.distance}
          onChangeText={(v) => onChange({ distance: dec(v) })}
          keyboardType="decimal-pad"
          hint={distanceHint ?? 'Optional. Used for pace or speed.'}
          style={{ fontFamily: fonts.mono }}
        />
      ) : null}
      {info.usesIncline ? (
        <Field label="Incline (%)" value={values.incline} onChangeText={(v) => onChange({ incline: dec(v) })} keyboardType="decimal-pad" hint="Optional, 0 to 40." style={{ fontFamily: fonts.mono }} />
      ) : null}
      {info.usesElevation ? (
        <Field label="Elevation gain (m)" value={values.elevation} onChangeText={(v) => onChange({ elevation: dec(v) })} keyboardType="decimal-pad" hint={elevationHint ?? 'Optional.'} style={{ fontFamily: fonts.mono }} />
      ) : null}
      <Field
        label="Calories (kcal)"
        value={values.calories}
        onChangeText={(v) => onChange({ calories: digits(v) })}
        keyboardType="number-pad"
        hint="Optional. If blank, REPWISE estimates it from your profile weight and marks it as an estimate."
        style={{ fontFamily: fonts.mono }}
      />
      <Field
        label="Notes"
        value={values.notes}
        onChangeText={(v) => onChange({ notes: v.slice(0, 1000) })}
        multiline
        placeholder="How did it feel? Route, weather, intervals…"
        style={{ minHeight: 80 }}
      />
    </View>
  );
};
