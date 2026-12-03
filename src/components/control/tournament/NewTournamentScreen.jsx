// A new tournament, with what a competition needs to exist: its name, its dates
// and its format, and where it is played. It starts as a draft (the server's
// default) and is assigned to the Admin who created it; the rest — banner,
// sponsors, prize — is edited on the website.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { organiserApi } from '../../../api/organiser.api.js';
import { SPACING } from '../../../theme/tokens.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import { TOURNAMENT_FORMATS } from '../../../utils/constants.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import DateField from '../../common/DateField.jsx';
import Screen from '../../common/Screen.jsx';
import SegmentedControl from '../../common/SegmentedControl.jsx';
import TextField from '../../common/TextField.jsx';

const MIN_NAME = 3;

export default function NewTournamentScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: '',
    season: '',
    startDate: '',
    endDate: '',
    format: 'league',
    venue: '',
    city: '',
  });
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

  const create = useMutation({
    mutationFn: () =>
      organiserApi.createTournament({
        name: form.name.trim(),
        format: form.format,
        startDate: form.startDate,
        endDate: form.endDate,
        ...(form.season.trim() && { season: form.season.trim() }),
        ...(form.venue.trim() && { venue: form.venue.trim() }),
        ...(form.city.trim() && { city: form.city.trim() }),
      }),
    onSuccess: async (tournament) => {
      await queryClient.invalidateQueries({ queryKey: ['tournaments'] });
      router.replace(`/tournament/${tournament.id}`);
    },
  });

  const ready =
    form.name.trim().length >= MIN_NAME &&
    Boolean(form.startDate) &&
    Boolean(form.endDate) &&
    form.endDate >= form.startDate;

  return (
    <Screen title={t('app.control.newTournament')}>
      <View style={styles.form}>
        <TextField label={t('tournament.name')} value={form.name} onChangeText={set('name')} />
        <TextField
          label={t('tournament.season')}
          value={form.season}
          onChangeText={set('season')}
        />
        <DateField
          label={t('tournament.startDate')}
          value={form.startDate}
          onChange={set('startDate')}
        />
        <DateField
          label={t('tournament.endDate')}
          value={form.endDate}
          onChange={set('endDate')}
          min={form.startDate || undefined}
        />
        <SegmentedControl
          label={t('tournament.formatLabel')}
          value={form.format}
          onChange={set('format')}
          options={TOURNAMENT_FORMATS.map((format) => ({
            value: format,
            label: t(`tournament.format.${format}`),
          }))}
        />
        <TextField label={t('match.venue')} value={form.venue} onChangeText={set('venue')} />
        <TextField label={t('app.control.city')} value={form.city} onChangeText={set('city')} />
        {create.isError ? <AppText tone="danger">{apiErrorText(t, create.error)}</AppText> : null}
        <Button onPress={() => create.mutate()} disabled={!ready} loading={create.isPending}>
          {t('app.control.createTournament')}
        </Button>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.md },
});
