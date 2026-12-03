// The teams entered in a tournament, each with a way back out — the website's
// Remove on its tournament page, and the same request
// (`DELETE /admin/tournaments/:id/teams/:teamId`). Confirmed first: it undoes
// an entry a captain is counting on, and the captain is told. Nothing is
// deleted — the team's played matches and stats stay, and it can be added
// again. The server refuses while the team still has matches scheduled here,
// and once the tournament is finished; the dialog says which.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { organiserApi } from '../../../api/organiser.api.js';
import { RADII, SPACING } from '../../../theme/tokens.js';
import { useTheme } from '../../../theme/useTheme.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import AppText from '../../common/AppText.jsx';
import ConfirmDialog from '../../common/ConfirmDialog.jsx';

// A finished tournament can no longer change (the website hides Remove too).
const LOCKED_STATUSES = ['completed', 'cancelled'];

function TeamRow({ team, removable, onRemove }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderColor: colors.border }]}>
      <AppText weight="bold" numberOfLines={1} style={styles.flex}>
        {team.name}
      </AppText>
      {removable ? (
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={t('approvals.removeTitle', { team: team.name })}
          hitSlop={8}
          style={[styles.remove, { borderColor: colors.danger }]}
        >
          <AppText variant="small" weight="bold" style={{ color: colors.danger }}>
            {t('approvals.remove')}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function TournamentTeams({ tournamentId, status, registrations }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState(null);
  const removable = !LOCKED_STATUSES.includes(status);

  const remove = useMutation({
    mutationFn: (teamId) => organiserApi.removeTeam(tournamentId, teamId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['tournaments'] });
      setRemoving(null);
    },
  });

  const ask = (team) => {
    remove.reset();
    setRemoving(team);
  };

  return (
    <>
      {registrations.map((registration) =>
        registration.team ? (
          <TeamRow
            key={registration.id}
            team={registration.team}
            removable={removable}
            onRemove={() => ask(registration.team)}
          />
        ) : null,
      )}
      <ConfirmDialog
        open={removing !== null}
        title={t('approvals.removeTitle', { team: removing?.name })}
        message={t('approvals.removeConfirm')}
        confirmLabel={t('approvals.remove')}
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => remove.mutate(removing.id)}
      >
        {remove.isError ? <AppText tone="danger">{apiErrorText(t, remove.error)}</AppText> : null}
      </ConfirmDialog>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  remove: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
});
