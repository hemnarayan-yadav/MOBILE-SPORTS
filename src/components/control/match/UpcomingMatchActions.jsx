// What an organiser can still change about a match that has not started, from
// its pre-match screen: the two half lengths, or calling it off. The same two
// writes the website's match pages make — `PATCH /admin/matches/:id` with only
// the half lengths, and Cancel match (soft, with an optional reason; nothing is
// deleted). The server refuses both once the match is no longer upcoming.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { organiserApi } from '../../../api/organiser.api.js';
import { qk } from '../../../api/queryKeys.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import ConfirmDialog from '../../common/ConfirmDialog.jsx';
import Sheet from '../../common/Sheet.jsx';
import TextField from '../../common/TextField.jsx';
import { CONSOLE_COLORS, MAX_FONT_SCALE, RIPPLE } from '../console/consoleStyles.js';
import HalfLengthFields from './HalfLengthFields.jsx';
import { halfRuleOverrides, halvesOf } from './halfLengths.js';

// The website's limit on a cancel reason.
const REASON_MAX_LENGTH = 300;

export default function UpcomingMatchActions({ matchId, match, onCancelled }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [halves, setHalves] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');

  const saveHalves = useMutation({
    mutationFn: () =>
      organiserApi.updateMatch(matchId, { ruleOverrides: halfRuleOverrides(halves) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.matches.all });
      setHalves(null);
    },
  });
  const cancel = useMutation({
    mutationFn: () => organiserApi.cancelMatch(matchId, reason.trim() || undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.matches.all });
      setCancelling(false);
      onCancelled();
    },
  });

  const openHalves = () => {
    saveHalves.reset();
    setHalves(halvesOf(match?.rules));
  };
  const openCancel = () => {
    cancel.reset();
    setReason('');
    setCancelling(true);
  };

  return (
    <View style={styles.row}>
      <Pressable
        onPress={openHalves}
        android_ripple={RIPPLE}
        accessibilityRole="button"
        style={styles.action}
      >
        <Text style={styles.actionLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {t('app.control.editHalves')}
        </Text>
      </Pressable>
      <Pressable
        onPress={openCancel}
        android_ripple={RIPPLE}
        accessibilityRole="button"
        style={styles.danger}
      >
        <Text style={styles.dangerLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {t('match.cancel')}
        </Text>
      </Pressable>

      <Sheet open={halves !== null} onClose={() => setHalves(null)} title={t('app.control.halves')}>
        {halves ? (
          <HalfLengthFields value={halves} onChange={setHalves} disabled={saveHalves.isPending} />
        ) : null}
        {saveHalves.isError ? (
          <AppText tone="danger">{apiErrorText(t, saveHalves.error)}</AppText>
        ) : null}
        <Button loading={saveHalves.isPending} onPress={() => saveHalves.mutate()}>
          {t('common.saveChanges')}
        </Button>
      </Sheet>

      <ConfirmDialog
        open={cancelling}
        title={t('match.cancel')}
        message={t('match.cancelConfirm', {
          teamA: match?.teamA?.name,
          teamB: match?.teamB?.name,
        })}
        loading={cancel.isPending}
        onCancel={() => setCancelling(false)}
        onConfirm={() => cancel.mutate()}
      >
        <TextField
          label={t('match.cancelReason')}
          value={reason}
          onChangeText={setReason}
          maxLength={REASON_MAX_LENGTH}
          multiline
          editable={!cancel.isPending}
        />
        {cancel.isError ? <AppText tone="danger">{apiErrorText(t, cancel.error)}</AppText> : null}
      </ConfirmDialog>
    </View>
  );
}

const action = {
  flex: 1,
  minHeight: 48,
  paddingHorizontal: 8,
  borderRadius: 6,
  borderWidth: 2,
  borderStyle: 'solid',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
  backgroundColor: CONSOLE_COLORS.paper,
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, marginTop: 6 },
  action: { ...action, borderColor: CONSOLE_COLORS.ink },
  actionLabel: { fontSize: 15, fontWeight: '800', color: CONSOLE_COLORS.ink, textAlign: 'center' },
  danger: { ...action, borderColor: CONSOLE_COLORS.danger },
  dangerLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: CONSOLE_COLORS.danger,
    textAlign: 'center',
  },
});
