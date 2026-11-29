// Announcing a tournament somebody else is running. Open to any signed-in
// account, and public the moment it is sent — there is no approval step; a
// report raises a wrong one to a manager.
//
// The poster is the announcement — village Kabaddi is advertised as a graphic —
// and the organiser types the five things a notice is found by beside it:
// name, date, ground, state and district. Every one is required, and nothing
// is filled in for them (owner, 2026-11-29).
//
// Adapted from frontend/src/pages/dashboard/AnnounceNotice.jsx: the same
// fields and the same repeat checks.
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { noticesApi } from '../../api/notices.api.js';
import { qk } from '../../api/queryKeys.js';
import AppText from '../../components/common/AppText.jsx';
import Button from '../../components/common/Button.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DateField from '../../components/common/DateField.jsx';
import ImageField from '../../components/common/ImageField.jsx';
import Screen from '../../components/common/Screen.jsx';
import StateDistrictFields from '../../components/common/StateDistrictFields.jsx';
import TextField from '../../components/common/TextField.jsx';
import { AUTH_STATUS, useAuthStore } from '../../store/authStore.js';
import { notify } from '../../store/noticeStore.js';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { apiErrorText } from '../../utils/apiErrors.js';
import { formatDate } from '../../utils/format.js';
import { noticeSchema } from '../../utils/validation.js';

const DEFAULTS = Object.freeze({ posterUrl: '', title: '', startDate: '', venue: '', state: '', district: '' });

const toPayload = ({ posterUrl, title, startDate, venue, state, district }) => ({
  posterUrl,
  title,
  startDate,
  venue,
  location: { state, district },
});

function Field({ control, name, label, error }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <TextField
          label={label}
          error={error}
          value={field.value}
          onChangeText={field.onChange}
          onBlur={field.onBlur}
        />
      )}
    />
  );
}

// A tournament KhelScore already has, named and linked, said where the poster
// is rather than in a notice that disappears: the organiser's next step is to
// look at it, not to type the poster in again.
function KnownNotice({ notice }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[styles.known, { borderColor: colors.warning, backgroundColor: colors.surface2 }]}
    >
      <AppText variant="small">
        {t('notices.posterAlreadyAnnounced', { title: notice.title, date: formatDate(notice.startDate) })}
      </AppText>
      <Button variant="ghost" onPress={() => router.push(`/notice/${notice.id}`)}>
        {t('notices.viewExisting')}
      </Button>
    </View>
  );
}

export default function AnnounceTournament() {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useQueryClient();
  const status = useAuthStore((state) => state.status);
  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({ resolver: zodResolver(noticeSchema), defaultValues: DEFAULTS });

  // The notice this exact image is already on, when the server says so.
  const [alreadyAnnounced, setAlreadyAnnounced] = useState(null);
  // The same name on the same day is usually a repeat, but two villages do
  // hold one on the same Sunday — so the API asks rather than refuses, and
  // this holds the submission while the organiser decides.
  const [clash, setClash] = useState(null);

  // The two pickers are driven together: picking a state clears the district.
  const setLocation = ({ state, district }) => {
    setValue('state', state, { shouldDirty: true, shouldValidate: Boolean(errors.state) });
    setValue('district', district, { shouldDirty: true, shouldValidate: Boolean(errors.district) });
  };

  const submit = useMutation({
    mutationFn: ({ values, allowDuplicate }) =>
      noticesApi.submit({ ...toPayload(values), ...(allowDuplicate ? { allowDuplicate } : {}) }),
    onSuccess: () => {
      setClash(null);
      client.invalidateQueries({ queryKey: qk.notices.all });
      notify.success(t('notices.announceSent'));
      router.back();
    },
    onError: (error, variables) => {
      if (error?.code === 'NOTICE_SIMILAR_EXISTS') {
        setClash({ values: variables.values, existing: error.details ?? null });
        return;
      }
      if (error?.code === 'NOTICE_POSTER_ALREADY_ANNOUNCED' && error.details?.id) {
        setAlreadyAnnounced(error.details);
        return;
      }
      notify.error(apiErrorText(t, error));
    },
  });

  if (status === AUTH_STATUS.ANONYMOUS) return <Redirect href="/auth/login" />;

  return (
    <Screen title={t('notices.announce')}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText variant="small" tone="muted">
          {t('notices.announceHint')}
        </AppText>

        <Controller
          control={control}
          name="posterUrl"
          render={({ field }) => (
            <ImageField
              label={t('notices.fieldPoster')}
              kind="tournament_banner"
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                setAlreadyAnnounced(null);
              }}
              error={errors.posterUrl}
            />
          )}
        />
        {alreadyAnnounced ? <KnownNotice notice={alreadyAnnounced} /> : null}

        <Field control={control} name="title" label={t('notices.fieldTitle')} error={errors.title} />
        <Controller
          control={control}
          name="startDate"
          render={({ field }) => (
            <DateField
              label={t('notices.fieldStartDate')}
              error={errors.startDate}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <Field control={control} name="venue" label={t('notices.fieldVenue')} error={errors.venue} />
        <StateDistrictFields
          state={watch('state')}
          district={watch('district')}
          onChange={setLocation}
          errors={{ state: errors.state, district: errors.district }}
        />

        <Button
          onPress={handleSubmit((values) => submit.mutate({ values, allowDuplicate: false }))}
          loading={submit.isPending}
        >
          {t('notices.announce')}
        </Button>
      </ScrollView>

      <ConfirmDialog
        open={Boolean(clash)}
        tone="primary"
        title={t('notices.duplicateTitle')}
        message={
          clash?.existing
            ? t('notices.duplicateMessage', {
                title: clash.existing.title,
                date: formatDate(clash.existing.startDate),
              })
            : t('notices.duplicateMessageShort')
        }
        confirmLabel={t('notices.duplicateConfirm')}
        loading={submit.isPending}
        onConfirm={() => submit.mutate({ values: clash.values, allowDuplicate: true })}
        onCancel={() => setClash(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md },
  known: { gap: SPACING.xs, padding: SPACING.md, borderWidth: 1, borderRadius: RADII.md },
});
