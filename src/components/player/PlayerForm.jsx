// Adapted from frontend/src/components/player/PlayerForm.jsx (and its
// playerFormValues.js). One form, three modes:
//   add        profile + squad fields (a player the captain types in)
//   profile    the profile only (editing a squad member's details)
//   membership jersey number and playing role only
// The old `invite` mode went with the WhatsApp invitations; a player who has a
// number but no account is now added by components/team/AddByPhone.jsx.
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SPACING } from '../../theme/tokens.js';
import { JERSEY_MAX_LENGTH, PLAYING_ROLES } from '../../utils/constants.js';
import { isoYearsAgo } from '../../utils/dates.js';
import {
  membershipSchema,
  playerProfileSchemaFor,
  toLocationPayload,
  toLocationValues,
} from '../../utils/validation.js';
import AppText from '../common/AppText.jsx';
import Avatar from '../common/Avatar.jsx';
import Button from '../common/Button.jsx';
import DateField from '../common/DateField.jsx';
import ImageField from '../common/ImageField.jsx';
import SegmentedControl from '../common/SegmentedControl.jsx';
import StateDistrictFields from '../common/StateDistrictFields.jsx';
import TextField, { FieldMessages } from '../common/TextField.jsx';

// The ages the API accepts for a player (backend players.validation.js), which
// are what the date-of-birth calendar is bounded by.
const MIN_PLAYER_AGE = 10;
const MAX_PLAYER_AGE = 60;

export const EMPTY_PLAYER_PROFILE = Object.freeze({
  name: '',
  photoUrl: '',
  state: '',
  district: '',
  dob: '',
  heightCm: '',
  weightKg: '',
  hometown: '',
  bio: '',
});

// Text inputs hold strings, so heights and weights become ones here.
const toFormValue = (value) => (value === null || value === undefined ? '' : String(value));

export function toPlayerFormValues(player, membership) {
  const values = Object.fromEntries(
    Object.keys(EMPTY_PLAYER_PROFILE).map((key) => [key, toFormValue(player?.[key])]),
  );
  Object.assign(values, toLocationValues(player?.location));
  if (player?.dob) values.dob = String(player.dob).slice(0, 10);
  if (membership) {
    values.jerseyNumber = String(membership.jerseyNumber ?? '');
    values.playingRole = membership.playingRole;
  }
  return values;
}

// "profile" shows the name and the profile fields; "membership" the jersey and
// the playing role of a player who already has a profile.
const schemaFor = (mode, currentName) =>
  mode === 'profile' ? playerProfileSchemaFor(currentName) : membershipSchema;

function Field({ control, name, label, hint, error, ...inputProps }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <TextField
          label={label}
          hint={hint}
          error={error}
          value={field.value}
          onChangeText={field.onChange}
          onBlur={field.onBlur}
          {...inputProps}
        />
      )}
    />
  );
}

// A player with an account sets their own photo, so a captain sees it but
// cannot change it.
function LockedPhoto({ src, name }) {
  const { t } = useTranslation();
  return (
    <View style={styles.lockedPhoto}>
      <Avatar src={src || null} name={name} size="lg" />
      <AppText variant="small" tone="muted" style={styles.flex}>
        {t('player.photoOwn')}
      </AppText>
    </View>
  );
}

// photoLocked shows the photo without letting it change, and leaves it out of
// what is sent.
export default function PlayerForm({
  mode = 'profile',
  defaultValues,
  onSubmit,
  submitting,
  submitLabel,
  photoLocked = false,
}) {
  const { t } = useTranslation();
  const initial = defaultValues ?? {
    ...EMPTY_PLAYER_PROFILE,
    jerseyNumber: '',
    playingRole: 'raider',
  };
  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schemaFor(mode, defaultValues?.name)), defaultValues: initial });

  const showName = mode === 'profile';
  const showProfile = mode === 'profile';
  const showMembership = mode === 'membership';

  // The two pickers are driven together: picking a state clears the district.
  const setLocation = ({ state, district }) => {
    setValue('state', state, { shouldDirty: true });
    setValue('district', district, { shouldDirty: true });
  };

  // The form holds the location flat; the API takes it nested. The jersey-only
  // and invite forms never show it, and their endpoints refuse an extra field.
  // A locked photo is the player's own and is never sent.
  const submit = ({ state, district, ...values }) => {
    if (!showProfile) return onSubmit(values);
    const { photoUrl: _lockedPhoto, ...withoutPhoto } = values;
    return onSubmit({
      ...(photoLocked ? withoutPhoto : values),
      location: toLocationPayload({ state, district }),
    });
  };

  return (
    <View style={styles.form}>
      {showName ? (
        <Field
          control={control}
          name="name"
          label={t('player.name')}
          error={errors.name}
          autoCapitalize="words"
        />
      ) : null}
      {showMembership ? (
        <>
          <Field
            control={control}
            name="jerseyNumber"
            label={t('player.jerseyNumber')}
            error={errors.jerseyNumber}
            keyboardType="number-pad"
            maxLength={JERSEY_MAX_LENGTH}
          />
          <View style={styles.role}>
            <AppText variant="label">{t('player.playingRole')}</AppText>
            <Controller
              control={control}
              name="playingRole"
              render={({ field }) => (
                <SegmentedControl
                  label={t('player.playingRole')}
                  value={field.value}
                  onChange={field.onChange}
                  options={PLAYING_ROLES.map((role) => ({
                    value: role,
                    label: t(`playingRole.${role}`),
                  }))}
                />
              )}
            />
            <FieldMessages error={errors.playingRole} />
          </View>
        </>
      ) : null}
      {showProfile ? (
        <>
          {photoLocked ? (
            <LockedPhoto src={initial.photoUrl} name={initial.name} />
          ) : (
            <Controller
              control={control}
              name="photoUrl"
              render={({ field }) => (
                <ImageField
                  label={t('player.photo')}
                  kind="player_photo"
                  round
                  name={watch('name')}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.photoUrl}
                />
              )}
            />
          )}
          {/* The bounds are the API's own rule (players.validation.js accepts
              an age from 10 to 60), so the calendar cannot offer a date the
              server would refuse. */}
          <Controller
            control={control}
            name="dob"
            render={({ field }) => (
              <DateField
                label={t('player.dob')}
                placeholder={t('app.datePicker.pick')}
                error={errors.dob}
                value={field.value}
                onChange={field.onChange}
                min={isoYearsAgo(MAX_PLAYER_AGE)}
                max={isoYearsAgo(MIN_PLAYER_AGE)}
              />
            )}
          />
          <Field
            control={control}
            name="hometown"
            label={t('player.hometown')}
            error={errors.hometown}
          />
          <Field
            control={control}
            name="heightCm"
            label={t('player.heightCm')}
            error={errors.heightCm}
            keyboardType="number-pad"
          />
          <Field
            control={control}
            name="weightKg"
            label={t('player.weightKg')}
            error={errors.weightKg}
            keyboardType="decimal-pad"
          />
          <StateDistrictFields
            state={watch('state')}
            district={watch('district')}
            onChange={setLocation}
            errors={{ state: errors.state, district: errors.district }}
          />
          <Field
            control={control}
            name="bio"
            label={t('player.bio')}
            error={errors.bio}
            multiline
            numberOfLines={3}
            inputStyle={styles.textarea}
          />
        </>
      ) : null}
      {submitLabel ? (
        <Button onPress={handleSubmit(submit)} loading={submitting}>
          {submitLabel}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.md },
  role: { gap: SPACING.xs },
  lockedPhoto: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
  textarea: { minHeight: 80, textAlignVertical: 'top', paddingTop: SPACING.sm },
});
