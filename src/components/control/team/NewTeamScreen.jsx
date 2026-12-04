// A new team created straight into one tournament: its name, its short name
// and its squad, one player of which is the captain. This is the only way an
// Admin creates a team, and only in a tournament assigned to them (the server
// decides). Once it exists the team is its captain's — and its Managers' — to
// edit; the organiser who created it does not edit it afterwards.
import Ionicons from '@expo/vector-icons/Ionicons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { organiserApi } from '../../../api/organiser.api.js';
import { qk } from '../../../api/queryKeys.js';
import { tournamentsApi } from '../../../api/tournaments.api.js';
import { MIN_TOUCH, RADII, SPACING } from '../../../theme/tokens.js';
import { useTheme } from '../../../theme/useTheme.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import { formatPhone } from '../../../utils/countries.js';
import { JERSEY_MAX_LENGTH, KABADDI, PLAYING_ROLES } from '../../../utils/constants.js';
import { directPlayerSchema } from '../../../utils/validation.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import PhoneField from '../../common/PhoneField.jsx';
import Screen from '../../common/Screen.jsx';
import SegmentedControl from '../../common/SegmentedControl.jsx';
import Sheet from '../../common/Sheet.jsx';
import { EmptyState } from '../../common/States.jsx';
import TextField, { FieldMessages } from '../../common/TextField.jsx';
import {
  addMember,
  newTeamSchema,
  removeMember,
  setCaptain,
  squadProblem,
  toNewTeamPayload,
} from './teamBuilder.js';

const EMPTY_PLAYER = {
  name: '',
  phone: '',
  jerseyNumber: '',
  playingRole: 'raider',
  state: '',
  district: '',
};

// One player of the squad: who they are, and the captain's armband.
function MemberRow({ index, member, onCaptain, onRemove }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.member, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.flex}>
        <AppText weight="semibold" numberOfLines={1}>
          {member.name}
        </AppText>
        <AppText variant="small" tone="muted" numberOfLines={1}>
          {`#${member.jerseyNumber} · ${t(`playingRole.${member.playingRole}`)} · ${formatPhone(member.phone)}`}
        </AppText>
      </View>
      {/* Exactly one captain, so the armband is one radio across the squad. */}
      <Pressable
        onPress={() => onCaptain(index)}
        accessibilityRole="radio"
        accessibilityState={{ checked: member.isCaptain }}
        accessibilityLabel={`${t('team.captain')} ${member.name}`}
        style={[
          styles.captain,
          member.isCaptain
            ? { backgroundColor: colors.brandSoft, borderColor: colors.brand }
            : { borderColor: colors.border },
        ]}
      >
        <AppText variant="small" weight="bold" tone={member.isCaptain ? 'brandStrong' : 'muted'}>
          {t('team.captain')}
        </AppText>
      </Pressable>
      <Pressable
        onPress={() => onRemove(index)}
        accessibilityRole="button"
        accessibilityLabel={t('team.memberRemove', { name: member.name })}
        hitSlop={8}
        style={styles.remove}
      >
        <Ionicons name="trash-outline" size={20} color={colors.danger} />
      </Pressable>
    </View>
  );
}

// Name, mobile number, jersey and role — the player the server finds or creates
// by that number.
function PlayerSheet({ onAdd, onClose }) {
  const { t } = useTranslation();
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(directPlayerSchema), defaultValues: EMPTY_PLAYER });

  return (
    <Sheet open onClose={onClose} title={t('squad.addPlayer')}>
      <View style={styles.form}>
        <Controller
          control={control}
          name="name"
          render={({ field }) => (
            <TextField
              label={t('player.name')}
              autoCapitalize="words"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.name}
            />
          )}
        />
        <Controller
          control={control}
          name="phone"
          render={({ field }) => (
            <PhoneField
              label={t('auth.phone')}
              value={field.value}
              onChange={field.onChange}
              error={errors.phone}
            />
          )}
        />
        <Controller
          control={control}
          name="jerseyNumber"
          render={({ field }) => (
            <TextField
              label={t('player.jerseyNumber')}
              keyboardType="number-pad"
              maxLength={JERSEY_MAX_LENGTH}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.jerseyNumber}
            />
          )}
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
        <Button onPress={handleSubmit(onAdd)}>{t('squad.addPlayer')}</Button>
      </View>
    </Sheet>
  );
}

export default function NewTeamScreen({ tournamentId }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [members, setMembers] = useState([]);
  const [adding, setAdding] = useState(false);
  const [squadError, setSquadError] = useState(null);
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(newTeamSchema), defaultValues: { name: '', shortName: '' } });

  // Already in the cache: this screen is opened from the tournament's page.
  const tournament = useQuery({
    queryKey: qk.tournaments.detail(tournamentId),
    queryFn: () => tournamentsApi.get(tournamentId),
  });

  const create = useMutation({
    mutationFn: (payload) => organiserApi.createTeamInTournament(tournamentId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['tournaments'] });
      router.back();
    },
  });

  const changeSquad = (rows) => {
    setMembers(rows);
    setSquadError(null);
  };
  const add = (values) => {
    const result = addMember(members, values);
    if (result.error) {
      setSquadError(result.error);
    } else {
      changeSquad(result.rows);
    }
    setAdding(false);
  };
  // The squad is checked whether or not the team's own fields pass, so every
  // problem shows on the first press.
  const submit = handleSubmit(
    (team) => {
      const problem = squadProblem(members);
      setSquadError(problem);
      if (!problem) create.mutate(toNewTeamPayload(team, members));
    },
    () => setSquadError(squadProblem(members)),
  );

  return (
    <Screen title={t('team.buildTitle')} subtitle={tournament.data?.name}>
      <View style={styles.form}>
        <AppText variant="small" tone="muted">
          {t('app.control.newTeamHint')}
        </AppText>
        <Controller
          control={control}
          name="name"
          render={({ field }) => (
            <TextField
              label={t('team.name')}
              autoCapitalize="words"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.name}
            />
          )}
        />
        <Controller
          control={control}
          name="shortName"
          render={({ field }) => (
            <TextField
              label={t('team.shortName')}
              hint={t('team.shortNameHint')}
              autoCapitalize="characters"
              maxLength={5}
              value={field.value}
              // Shown as it is stored, whatever the keyboard sends.
              onChangeText={(text) => field.onChange(text.toUpperCase())}
              onBlur={field.onBlur}
              error={errors.shortName}
            />
          )}
        />

        <View style={styles.squadTop}>
          <View style={styles.flex}>
            <AppText variant="title">{t('team.buildSquad')}</AppText>
            <AppText variant="small" tone="muted">
              {t('squad.countLine', { count: members.length, max: KABADDI.maxTeamSquadSize })}
            </AppText>
          </View>
          <Pressable
            onPress={() => setAdding(true)}
            disabled={members.length >= KABADDI.maxTeamSquadSize}
            accessibilityRole="button"
            style={[styles.addButton, { borderColor: colors.brand }]}
          >
            <Ionicons name="person-add-outline" size={18} color={colors.brandStrong} />
            <AppText weight="bold" tone="brandStrong">
              {t('squad.addPlayer')}
            </AppText>
          </Pressable>
        </View>
        {members.length === 0 ? (
          <EmptyState title={t('team.buildEmpty')} hint={t('team.buildEmptyHint')} />
        ) : (
          members.map((member, index) => (
            <MemberRow
              key={member.phone}
              index={index}
              member={member}
              onCaptain={(i) => changeSquad(setCaptain(members, i))}
              onRemove={(i) => changeSquad(removeMember(members, i))}
            />
          ))
        )}
        {squadError ? (
          <AppText tone="danger" accessibilityLiveRegion="polite">
            {t(squadError)}
          </AppText>
        ) : null}
        {create.isError ? <AppText tone="danger">{apiErrorText(t, create.error)}</AppText> : null}
        <Button onPress={submit} loading={create.isPending}>
          {t('team.createSubmit')}
        </Button>
      </View>
      {adding ? <PlayerSheet onAdd={add} onClose={() => setAdding(false)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.md },
  flex: { flex: 1 },
  role: { gap: SPACING.xs },
  squadTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.sm },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: MIN_TOUCH,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: RADII.full,
  },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: RADII.md,
  },
  captain: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: RADII.full,
  },
  remove: { minHeight: MIN_TOUCH, justifyContent: 'center' },
});
