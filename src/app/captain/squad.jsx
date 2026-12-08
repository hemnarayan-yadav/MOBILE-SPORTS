// The squad desk — adapted from
// frontend/src/pages/dashboard/captain/SquadManagement.jsx: the squad list with
// per-player actions, adding a player (found by name or number, created on the
// spot when nobody is found), the playing seven, and whatever invitations the
// team still has from before inviting was retired.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { qk } from '../../api/queryKeys.js';
import { playersApi, teamsApi } from '../../api/teams.api.js';
import AppText from '../../components/common/AppText.jsx';
import Avatar from '../../components/common/Avatar.jsx';
import Button from '../../components/common/Button.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { Card } from '../../components/common/Layout.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Sheet from '../../components/common/Sheet.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/States.jsx';
import PlayerForm, { toPlayerFormValues } from '../../components/player/PlayerForm.jsx';
import AddByPhone from '../../components/team/AddByPhone.jsx';
import CaptainScreen from '../../components/team/CaptainScreen.jsx';
import { PlayingSevenPicker, SquadReadiness, SquadRow } from '../../components/team/SquadBits.jsx';
import TeamInvitations from '../../components/team/TeamInvitations.jsx';
import TeamJoinRequests from '../../components/team/TeamJoinRequests.jsx';
import { openInvitations, useTeamInvitations } from '../../hooks/useTeamInvitations.js';
import { useTeamJoinRequests } from '../../hooks/useTeamJoinRequests.js';
import { useAuthStore } from '../../store/authStore.js';
import { notify } from '../../store/noticeStore.js';
import { SPACING } from '../../theme/tokens.js';
import { apiErrorText } from '../../utils/apiErrors.js';
import { KABADDI, TEAM_ADMIN_ROLES } from '../../utils/constants.js';
import { blankToNull } from '../../utils/validation.js';

const OPTIONAL_PROFILE_FIELDS = ['photoUrl', 'dob', 'hometown', 'bio'];
const toPayload = (values) => blankToNull(values, OPTIONAL_PROFILE_FIELDS);

// Choosing the seven that start. Saved in one call, so a half-made change is
// never sent.
function PlayingSeven({ team, onSaved }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(() =>
    team.squad.filter((member) => member.isPlayingSeven).map((member) => member.player.id),
  );
  const save = useMutation({
    mutationFn: () => teamsApi.setPlayingSeven(team.id, selected),
    onSuccess: (squad) => {
      onSaved(squad);
      notify.success(t('squad.playingSevenSaved'));
    },
    onError: (error) => notify.error(apiErrorText(t, error)),
  });

  // The full-squad notice is raised here and not inside the updater: an updater
  // runs during render, where telling another store to show something is both a
  // React warning and a way to loop.
  const toggle = (playerId) => {
    const chosen = selected.includes(playerId);
    if (!chosen && selected.length >= KABADDI.playersOnCourt) {
      notify.info(t('squad.playingSevenFull'));
      return;
    }
    setSelected((current) =>
      chosen ? current.filter((id) => id !== playerId) : [...current, playerId],
    );
  };

  if (team.squad.length === 0) {
    return <EmptyState title={t('squad.emptyTitle')} hint={t('squad.emptyCaptain')} />;
  }
  return (
    <View style={styles.stack}>
      <AppText variant="small" tone="muted">
        {t('squad.playingSevenHint')}
      </AppText>
      <PlayingSevenPicker squad={team.squad} selected={selected} onToggle={toggle} />
      <Button loading={save.isPending} onPress={() => save.mutate()}>
        {t('squad.savePlayingSeven', { count: selected.length, max: KABADDI.playersOnCourt })}
      </Button>
    </View>
  );
}

// Editing the person behind the squad slot (name, photo, details), loaded on
// demand because the squad list does not carry the whole profile.
function EditProfileSheet({ playerId, onClose, onSaved }) {
  const { t } = useTranslation();
  // A player with an account sets their own photo; a Manager or Super Admin may
  // still replace it (the API's rule, players.service.updatePlayer).
  const canReplaceOwnPhoto = useAuthStore((s) => TEAM_ADMIN_ROLES.includes(s.user?.role));
  const player = useQuery({
    queryKey: qk.players.detail(playerId),
    queryFn: () => playersApi.get(playerId),
    enabled: Boolean(playerId),
  });
  const save = useMutation({
    mutationFn: (values) => playersApi.update(playerId, toPayload(values)),
    onSuccess: () => {
      notify.success(t('player.saved'));
      onSaved();
      onClose();
    },
    onError: (error) => notify.error(apiErrorText(t, error)),
  });

  return (
    <Sheet open={Boolean(playerId)} onClose={onClose} title={t('player.editProfile')}>
      {player.isPending ? <LoadingState /> : null}
      {player.isError ? <ErrorState error={player.error} onRetry={() => player.refetch()} /> : null}
      {player.data ? (
        <PlayerForm
          mode="profile"
          defaultValues={toPlayerFormValues(player.data)}
          photoLocked={player.data.isClaimed === true && !canReplaceOwnPhoto}
          onSubmit={(values) => save.mutate(values)}
          submitting={save.isPending}
          submitLabel={t('common.saveChanges')}
        />
      ) : null}
    </Sheet>
  );
}

function Squad({ team, view, onView }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const teamKey = qk.teams.detail(team.id);
  const refreshTeam = () => queryClient.invalidateQueries({ queryKey: teamKey });
  const onError = (error) => notify.error(apiErrorText(t, error));

  const [adding, setAdding] = useState(false);
  const [actionsFor, setActionsFor] = useState(null);
  const [editingMembership, setEditingMembership] = useState(null);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [releasing, setReleasing] = useState(null);

  const invitations = useTeamInvitations(team.id, { enabled: view === 'squad' });
  const invitedPlayerIds = new Set(
    openInvitations(invitations.data).map((invitation) => invitation.player?.id),
  );
  // Players this squad has asked for and is waiting on.
  const joinRequests = useTeamJoinRequests(team.id, { enabled: view === 'squad' });

  const updateMember = useMutation({
    mutationFn: ({ playerId, values }) => teamsApi.updateMember(team.id, playerId, values),
    onSuccess: () => {
      notify.success(t('squad.memberSaved'));
      setEditingMembership(null);
      refreshTeam();
    },
    onError,
  });
  const release = useMutation({
    mutationFn: (playerId) => teamsApi.releasePlayer(team.id, playerId),
    onSuccess: () => {
      notify.success(t('squad.playerReleased'));
      setReleasing(null);
      refreshTeam();
    },
    onError,
  });
  // Turning a leave request down. The player stays in the squad and is told.
  const declineLeave = useMutation({
    mutationFn: (playerId) => teamsApi.declineLeave(team.id, playerId),
    onSuccess: () => {
      notify.success(t('squad.leaveDeclined'));
      setActionsFor(null);
      refreshTeam();
    },
    onError,
  });

  const full = team.squad.length >= KABADDI.maxTeamSquadSize;

  return (
    <View style={styles.stack}>
      <SegmentedControl
        label={t('squad.title')}
        value={view}
        onChange={onView}
        options={[
          { value: 'squad', label: t('squad.viewSquad') },
          { value: 'seven', label: t('squad.playingSeven') },
        ]}
      />

      {view === 'seven' ? (
        <PlayingSeven
          key={team.squad.map((member) => member.player.id).join()}
          team={team}
          onSaved={(squad) =>
            queryClient.setQueryData(teamKey, (current) => ({ ...current, squad }))
          }
        />
      ) : (
        <>
          <SquadReadiness team={team} squad={team.squad} />
          <Button disabled={full} onPress={() => setAdding(true)}>
            {full ? t('squad.full') : t('squad.addPlayer')}
          </Button>
          {team.squad.length === 0 ? (
            <EmptyState title={t('squad.emptyTitle')} hint={t('squad.emptyCaptain')} />
          ) : (
            <Card>
              {team.squad.map((member) => (
                <SquadRow
                  key={member.player.id}
                  member={member}
                  invited={invitedPlayerIds.has(member.player.id)}
                  onOpenActions={() => setActionsFor(member)}
                />
              ))}
            </Card>
          )}
          <TeamJoinRequests teamId={team.id} query={joinRequests} />
          <TeamInvitations teamId={team.id} query={invitations} onSquadChanged={refreshTeam} />
        </>
      )}

      {/* Finding the player is the only way in: search by name or number, and
          create them only when the search finds nobody
          (components/team/AddByPhone.jsx). */}
      <Sheet open={adding} onClose={() => setAdding(false)} title={t('squad.addPlayer')}>
        {adding ? (
          <AddByPhone
            teamId={team.id}
            onDone={() => {
              setAdding(false);
              refreshTeam();
              queryClient.invalidateQueries({ queryKey: qk.joinRequests.team(team.id) });
            }}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(actionsFor)}
        onClose={() => setActionsFor(null)}
        title={actionsFor?.player.name}
      >
        {actionsFor ? (
          <View style={styles.stack}>
            <View style={styles.playerHead}>
              <Avatar src={actionsFor.player.photoUrl} name={actionsFor.player.name} />
              <AppText tone="muted">#{actionsFor.jerseyNumber}</AppText>
            </View>
            {/* A player who has asked to leave: the two answers come first,
                because that is what the captain opened this sheet for. */}
            {actionsFor.leaveRequestedAt ? (
              <>
                <AppText variant="small" tone="muted">
                  {t('squad.leaveRequestNote', { name: actionsFor.player.name })}
                </AppText>
                <Button
                  onPress={() => {
                    setReleasing(actionsFor);
                    setActionsFor(null);
                  }}
                >
                  {t('squad.approveLeave')}
                </Button>
                <Button
                  variant="secondary"
                  loading={declineLeave.isPending}
                  onPress={() => declineLeave.mutate(actionsFor.player.id)}
                >
                  {t('squad.keepInSquad')}
                </Button>
              </>
            ) : null}
            <Button
              variant="secondary"
              onPress={() => {
                setEditingProfileId(actionsFor.player.id);
                setActionsFor(null);
              }}
            >
              {t('player.editProfile')}
            </Button>
            <Button
              variant="secondary"
              onPress={() => {
                setEditingMembership(actionsFor);
                setActionsFor(null);
              }}
            >
              {t('squad.editJerseyRole')}
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                setReleasing(actionsFor);
                setActionsFor(null);
              }}
            >
              {t('squad.release')}
            </Button>
          </View>
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(editingMembership)}
        onClose={() => setEditingMembership(null)}
        title={t('squad.editJerseyRole')}
      >
        {editingMembership ? (
          <PlayerForm
            mode="membership"
            defaultValues={{
              jerseyNumber: String(editingMembership.jerseyNumber ?? ''),
              playingRole: editingMembership.playingRole,
            }}
            onSubmit={(values) =>
              updateMember.mutate({ playerId: editingMembership.player.id, values })
            }
            submitting={updateMember.isPending}
            submitLabel={t('common.saveChanges')}
          />
        ) : null}
      </Sheet>

      <EditProfileSheet
        playerId={editingProfileId}
        onClose={() => setEditingProfileId(null)}
        onSaved={refreshTeam}
      />

      <ConfirmDialog
        open={Boolean(releasing)}
        title={releasing?.leaveRequestedAt ? t('squad.approveLeave') : t('squad.release')}
        message={t(releasing?.leaveRequestedAt ? 'squad.approveLeaveConfirm' : 'squad.releaseConfirm', {
          name: releasing?.player.name,
        })}
        confirmLabel={releasing?.leaveRequestedAt ? t('squad.approveLeave') : t('squad.release')}
        loading={release.isPending}
        onCancel={() => setReleasing(null)}
        onConfirm={() => release.mutate(releasing.player.id)}
      />
    </View>
  );
}

export default function SquadManagement() {
  const { t } = useTranslation();
  const params = useLocalSearchParams();
  const [view, setView] = useState(params.view === 'seven' ? 'seven' : 'squad');

  return (
    <CaptainScreen title={t('squad.title')}>
      {(team) => (
        <>
          <AppText tone="muted">
            {t('squad.countLine', {
              count: team.squad.length,
              max: KABADDI.maxTeamSquadSize,
            })}
          </AppText>
          <Squad team={team} view={view} onView={setView} />
        </>
      )}
    </CaptainScreen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  playerHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
});
